/** Compte autorisé à consulter et déclencher les sauvegardes globales. */
export const BACKUP_OWNER_EMAIL = 'julien.corbineau@rector.fr';

/** Seul le compte propriétaire peut gérer les sauvegardes globales. */
export function isBackupOwner(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === BACKUP_OWNER_EMAIL;
}
