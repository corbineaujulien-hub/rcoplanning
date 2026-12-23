import { replaceRelances } from '@/utils/advRelances';
import { toLocalISODate } from './dates';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { AdvDemarcheKey, findRelanceRules } from '@/utils/adv';
import { CautionTracking, emptyTracking, TRACKING_COLUMNS } from '@/utils/cautionTracking';
import { notifyAdvChanged } from '@/utils/advSync';

const sb = supabase as any;

export interface CautionStatusChange {
  projectId: string;
  /** 'caution_rg' | 'garantie_paiement_st' | 'custom:<uuid>' */
  cautionKey: string;
  /** Libellé d'historique exact : 'Caution RG', 'Garantie de paiement sous-traitant', 'Caution "nom"' */
  label: string;
  oldStatus: string;
  newStatus: string;
  userEmail: string;
  startDate?: Date | null;
  /** Undo restores the snapshot after the status trigger has run. */
  restoreTracking?: CautionTracking;
}

/**
 * Point d'entrée unique pour tout changement de statut d'une caution
 * (onglet ADV du chantier et focus « Suivi des cautions »).
 * Les dates de suivi sont gérées par le trigger adv_sync_caution_transition ;
 * cette fonction met à jour le statut, l'historique et les relances.
 */
export async function updateCautionStatus(change: CautionStatusChange): Promise<{ error?: unknown; committed?: boolean; data?: { status: string; tracking: CautionTracking } }> {
  const { projectId, cautionKey, label, oldStatus, newStatus, userEmail, startDate = null } = change;
  if (oldStatus === newStatus) return {};
  const isCustom = cautionKey.startsWith('custom:');
  const demarche: AdvDemarcheKey | 'caution_custom' = isCustom ? 'caution_custom' : (cautionKey as AdvDemarcheKey);
  const sourceId = isCustom ? cautionKey.slice(7) : null;

  const { data: updated, error } = isCustom
    ? await sb.from('adv_cautions_custom').update({ statut: newStatus }).eq('id', sourceId).eq('project_id', projectId).select('statut').single()
    : await sb.from('adv_status').update({ [cautionKey]: newStatus }).eq('project_id', projectId).select(cautionKey).single();
  if (error) return { error };

  try {
  if (change.restoreTracking) {
    const { id: _id, ...snapshot } = change.restoreTracking;
    const { error: restoreError } = await sb.from('adv_caution_tracking').upsert({ ...snapshot, project_id: projectId, caution_key: cautionKey }, { onConflict: 'project_id,caution_key' });
    if (restoreError) throw restoreError;
  }

  await sb.from('adv_historique').insert({
    project_id: projectId,
    description: `${label} : ${oldStatus} → ${newStatus}`,
    user_email: userEmail,
  });

  // Relances : fonction unique (clôture des relances ouvertes, puis création des nouvelles)
  await replaceRelances({ projectId, demarche, sourceId, label, newStatus, startDate });
  const { data: tracking, error: readError } = await sb.from('adv_caution_tracking').select(TRACKING_COLUMNS)
    .eq('project_id', projectId).eq('caution_key', cautionKey).maybeSingle();
  if (readError) throw readError;
  return { committed: true, data: { status: isCustom ? updated.statut : updated[cautionKey], tracking: tracking || emptyTracking(projectId, cautionKey) } };
  } catch (error) {
    return { error, committed: true };
  } finally {
    notifyAdvChanged(projectId);
  }
}
