import { supabase } from '@/integrations/supabase/client';

/**
 * Indique si l'utilisateur connecté est l'administrateur des sauvegardes globales.
 * Le compte est défini à un seul endroit : la fonction is_backup_admin de la base,
 * également utilisée par la fonction de sauvegarde et par les règles du stockage.
 * Toute erreur vaut refus.
 */
export async function fetchIsBackupAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_backup_admin');
  return !error && data === true;
}
