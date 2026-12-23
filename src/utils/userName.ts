/** Nom affiché d'un utilisateur à partir de son e-mail : « prenom.nom@… » → « Prenom Nom ». */
export function formatUserName(email: string): string {
  const localPart = email.split('@')[0];
  const parts = localPart.split('.');
  return parts
    .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}
