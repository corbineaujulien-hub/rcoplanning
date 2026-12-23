/**
 * Département d'une adresse : dernier groupe de 5 chiffres (code postal).
 * DOM : 3 premiers chiffres (974…). Corse : 200xx et 201xx → « 2A », 202xx à 206xx → « 2B ».
 */
export function extractDepartement(address: string | null | undefined): string {
  const groups = (address || '').match(/\b\d{5}\b/g);
  if (!groups) return '';
  const postalCode = groups[groups.length - 1];
  if (postalCode.startsWith('97')) return postalCode.substring(0, 3);
  if (postalCode.startsWith('20')) {
    const prefix = Number(postalCode.substring(0, 3));
    if (prefix <= 201) return '2A';
    if (prefix <= 206) return '2B';
  }
  return postalCode.substring(0, 2);
}
