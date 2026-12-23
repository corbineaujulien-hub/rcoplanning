import { supabase } from '@/integrations/supabase/client';
import { fetchAllRpcRows } from '@/utils/fetchAll';
import { userAccountFromRow } from '@/utils/rowMappers';

/** Compte utilisateur tel que le voit l'administrateur. */
export interface UserAccount {
  userId: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  lastSeenAt: string | null;
}

/** La dernière activité est enregistrée au plus une fois par heure et par utilisateur (même règle en base). */
export const LAST_SEEN_INTERVAL_MS = 60 * 60 * 1000;

export const ACCOUNTS_LABELS = {
  button: 'Comptes',
  title: 'Comptes utilisateurs',
  description: "Dernière activité : dernière ouverture de l'application, enregistrée au plus une fois par heure.",
  email: 'Compte',
  createdAt: 'Création',
  lastSignIn: 'Dernière connexion',
  lastSeen: 'Dernière activité',
  never: 'Jamais',
  notRecorded: 'Pas encore relevée',
  loading: 'Chargement...',
  error: 'Impossible de lire la liste des comptes',
  exportButton: 'Exporter Excel',
  exportSuccess: 'Export Excel téléchargé',
  exportError: "Impossible d'exporter les comptes",
  sortBy: 'Trier par',
} as const;

export type AccountSortKey = 'email' | 'createdAt' | 'lastSignInAt' | 'lastSeenAt';
export type AccountSortDirection = 'asc' | 'desc';
export interface AccountSort { key: AccountSortKey; direction: AccountSortDirection }

/** Tri initial : activité la plus ancienne en premier, en reprenant la dernière connexion si besoin. */
export const DEFAULT_ACCOUNT_SORT: AccountSort = { key: 'lastSeenAt', direction: 'asc' };
export const ACCOUNT_COLUMNS: readonly { key: AccountSortKey; label: string }[] = [
  { key: 'email', label: ACCOUNTS_LABELS.email },
  { key: 'createdAt', label: ACCOUNTS_LABELS.createdAt },
  { key: 'lastSignInAt', label: ACCOUNTS_LABELS.lastSignIn },
  { key: 'lastSeenAt', label: ACCOUNTS_LABELS.lastSeen },
];

/** Faut-il signaler l'activité ? Oui la première fois, puis seulement après une heure pleine. */
export function shouldTouchLastSeen(lastTouchedAt: number | null, now: number): boolean {
  return lastTouchedAt === null || now - lastTouchedAt >= LAST_SEEN_INTERVAL_MS;
}

function accountSortValue(account: UserAccount, key: AccountSortKey): string {
  if (key === 'lastSeenAt') return account.lastSeenAt ?? account.lastSignInAt ?? '';
  return account[key] ?? '';
}

/** Tri unique du tableau et de son export ; les égalités sont départagées par le compte. */
export function sortUserAccounts(accounts: UserAccount[], sort: AccountSort = DEFAULT_ACCOUNT_SORT): UserAccount[] {
  const direction = sort.direction === 'asc' ? 1 : -1;
  return [...accounts].sort((a, b) => {
    const compared = accountSortValue(a, sort.key).localeCompare(accountSortValue(b, sort.key));
    return compared !== 0 ? compared * direction : a.email.localeCompare(b.email);
  });
}

/** Première sélection d'une colonne : croissant ; nouvelle sélection : décroissant. */
export function nextAccountSort(current: AccountSort, key: AccountSortKey): AccountSort {
  return { key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' };
}

/** Comptes triés de la dernière activité la plus ancienne à la plus récente ; sans activité relevée en premier. */
export function sortAccountsByLastSeen(accounts: UserAccount[]): UserAccount[] {
  return sortUserAccounts(accounts, DEFAULT_ACCOUNT_SORT);
}

const lastTouchedByUser = new Map<string, number>();

/** Signale l'activité de l'utilisateur connecté, sans jamais bloquer ni faire échouer l'application. */
export async function touchLastSeen(userId: string, now: number = Date.now()): Promise<boolean> {
  if (!shouldTouchLastSeen(lastTouchedByUser.get(userId) ?? null, now)) return false;
  lastTouchedByUser.set(userId, now);
  try {
    const { error } = await supabase.rpc('touch_last_seen');
    if (error) lastTouchedByUser.delete(userId);
    return !error;
  } catch {
    lastTouchedByUser.delete(userId);
    return false;
  }
}

/** Oublie les signalements mémorisés (tests). */
export function resetLastSeenMemory(): void {
  lastTouchedByUser.clear();
}

/**
 * Suit l'activité d'un utilisateur : à l'ouverture de l'application puis à chaque retour sur l'onglet,
 * en arrière-plan (quand le navigateur est inactif). Renvoie la fonction d'arrêt.
 */
export function startLastSeenTracking(userId: string): () => void {
  let cancelled = false;
  const run = () => { if (!cancelled && document.visibilityState === 'visible') void touchLastSeen(userId); };
  const idle = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined;
  const schedule = () => (idle ? idle(run, { timeout: 5000 }) : window.setTimeout(run, 2000));
  schedule();
  const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    cancelled = true;
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Liste des comptes : la base ne la fournit qu'à l'administrateur des sauvegardes. */
export async function fetchUserAccounts(): Promise<UserAccount[]> {
  const rows = await fetchAllRpcRows('list_user_accounts', 'user_id');
  return sortAccountsByLastSeen(rows.map(userAccountFromRow));
}
