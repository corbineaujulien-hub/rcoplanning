import { fetchAllRows } from './fetchAll';

export interface AccessLinkRow { project_id: string; token: string }

/** Un seul lien d'accès par chantier (garanti par la base) : chantier → lien. */
export function linkTokensByProject(rows: AccessLinkRow[]): Map<string, string> {
  const map = new Map<string, string>();
  rows.forEach(l => { if (l.project_id && l.token && !map.has(l.project_id)) map.set(l.project_id, l.token); });
  return map;
}

/** Seule lecture des liens d'accès : utilisée par l'accueil, le planning de charge et les écrans ADV. */
export async function fetchProjectTokens(): Promise<Map<string, string>> {
  return linkTokensByProject(await fetchAllRows<AccessLinkRow>('project_access_links', 'project_id, token'));
}
