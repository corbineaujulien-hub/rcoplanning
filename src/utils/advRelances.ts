import { supabase } from '@/integrations/supabase/client';
import { AdvDemarcheKey, buildRelances, RELANCE_STATUS } from '@/utils/adv';

const sb = supabase as any;

/**
 * Création des relances — fonction unique (onglet ADV et suivi des cautions) :
 * clôture les relances ouvertes de la démarche, puis crée celles du nouveau statut.
 */
export async function replaceRelances(p: {
  projectId: string;
  demarche: AdvDemarcheKey | 'caution_custom';
  sourceId: string | null;
  label: string;
  newStatus: string;
  startDate: Date | null;
}): Promise<void> {
  const filter = sb.from('adv_relances').update({ statut: RELANCE_STATUS.TRAITEE })
    .eq('project_id', p.projectId)
    .eq('demarche', p.demarche)
    .neq('statut', RELANCE_STATUS.TRAITEE);
  if (p.sourceId) await filter.eq('source_id', p.sourceId);
  else await filter.is('source_id', null);

  for (const relance of buildRelances(p.demarche, p.newStatus, p.label, new Date(), p.startDate)) {
    await sb.from('adv_relances').insert({
      project_id: p.projectId,
      demarche: p.demarche,
      source_id: p.sourceId,
      type: relance.type,
      echeance: relance.echeance,
      statut: RELANCE_STATUS.EN_ATTENTE,
    });
  }
}
