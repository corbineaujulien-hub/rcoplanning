import { formatDateFR, formatDateTimeFR, localDayStartISO } from './dates';
import { formatUserName } from './userName';
import type { ShiftUnit } from './truckShift';

// Historique des modifications du planning d'un chantier.
// Les lignes sont écrites par la base (déclencheurs) ; ce module fixe les types d'action,
// leurs libellés, la mise en forme des lignes et les filtres de lecture.

/** Types d'action enregistrés : mêmes valeurs que la contrainte de la table planning_history. */
export const HISTORY_ACTION = {
  truckCreated: 'truck_created',
  truckDeleted: 'truck_deleted',
  truckDate: 'truck_date',
  truckTime: 'truck_time',
  truckNumber: 'truck_number',
  productAdded: 'product_added',
  productRemoved: 'product_removed',
  productMoved: 'product_moved',
  bulk: 'bulk',
} as const;
export type HistoryAction = typeof HISTORY_ACTION[keyof typeof HISTORY_ACTION];
export const HISTORY_ACTIONS = Object.values(HISTORY_ACTION) as HistoryAction[];

/** Libellés du filtre « Type de modification ». */
export const HISTORY_ACTION_LABELS: Record<HistoryAction, string> = {
  truck_created: 'Création de camion',
  truck_deleted: 'Suppression de camion',
  truck_date: 'Date',
  truck_time: 'Heure',
  truck_number: 'Numéro',
  product_added: 'Ajout de produit',
  product_removed: 'Retrait de produit',
  product_moved: 'Déplacement de produit',
  bulk: 'Opération de masse',
};

/** Nature d'une opération de masse (ligne de synthèse). */
export const BULK_KIND = { shift: 'shift', move: 'move', deleteAll: 'delete_all', reimport: 'reimport' } as const;

/** Nombre de lignes chargées à l'ouverture, puis à chaque « Afficher plus ». */
export const HISTORY_PAGE_SIZE = 50;
export const HISTORY_UNKNOWN_USER = 'Utilisateur inconnu';
export const NO_DATE_LABEL = 'sans date';

export interface HistoryEntry {
  id: string;
  truckNumber: string;
  action: HistoryAction;
  oldValue: Record<string, any> | null;
  newValue: Record<string, any> | null;
  batchId: string | null;
  userEmail: string;
  createdAt: string;
}

export interface BulkSummary { kind: string; unit?: ShiftUnit; value?: number; date?: string }

/** Synthèse enregistrée par « Décaler ». */
export function shiftSummary(unit: ShiftUnit, value: number): BulkSummary {
  return { kind: BULK_KIND.shift, unit, value };
}

/** Synthèse enregistrée quand plusieurs camions sont glissés sur un même jour. */
export function moveSummary(date: string): BulkSummary {
  return { kind: BULK_KIND.move, date };
}

const plural = (n: number, one: string, many: string) => (Math.abs(n) > 1 ? many : one);
const truckLabel = (number: string | undefined | null) => (number ? `camion ${number}` : 'camion sans numéro');
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const dateLabel = (date: unknown) => (typeof date === 'string' && date ? formatDateFR(date) : NO_DATE_LABEL);
const timeLabel = (time: unknown) => (typeof time === 'string' && time ? time : 'sans heure');
const productList = (value: Record<string, any> | null): string[] =>
  Array.isArray(value?.products) ? value!.products.map(String) : [];

function productsSuffix(products: string[]): string {
  if (products.length === 0) return 'aucun produit';
  return `${products.length} ${plural(products.length, 'produit', 'produits')} : ${products.join(', ')}`;
}

function shiftAmount(unit: ShiftUnit | undefined, value: number): string {
  const sign = value < 0 ? '−' : '+';
  const n = Math.abs(value);
  const label = unit === 'weeks' ? plural(n, 'semaine', 'semaines')
    : unit === 'hours' ? plural(n, 'heure', 'heures')
    : plural(n, 'jour ouvré', 'jours ouvrés');
  return `${sign}${n} ${label}`;
}

function formatBulk(value: Record<string, any> | null): string {
  const count = Number(value?.count) || 0;
  const trucks = `${count} ${plural(count, 'camion', 'camions')}`;
  switch (value?.kind) {
    case BULK_KIND.shift: return `Décalage de ${trucks} de ${shiftAmount(value.unit, Number(value.value) || 0)}`;
    case BULK_KIND.move: return `Déplacement de ${trucks} au ${dateLabel(value.date)}`;
    case BULK_KIND.deleteAll: return `Suppression de tous les camions (${count})`;
    case BULK_KIND.reimport: return 'Réimportation du chantier';
    default: return `Opération de masse (${trucks})`;
  }
}

/** Texte d'une ligne d'historique. */
export function formatHistoryLine(entry: HistoryEntry): string {
  const truck = truckLabel(entry.truckNumber);
  const oldV = entry.oldValue;
  const newV = entry.newValue;
  switch (entry.action) {
    case HISTORY_ACTION.truckDate:
      return `${capitalize(truck)} : date ${dateLabel(oldV?.date)} → ${dateLabel(newV?.date)}`;
    case HISTORY_ACTION.truckTime:
      return `${capitalize(truck)} : heure ${timeLabel(oldV?.time)} → ${timeLabel(newV?.time)}`;
    case HISTORY_ACTION.truckNumber:
      return `${capitalize(truck)} : numéro ${oldV?.truck_number || 'vide'} → ${newV?.truck_number || 'vide'}`;
    case HISTORY_ACTION.truckCreated: {
      const products = productList(newV);
      const when = newV?.date ? ` le ${dateLabel(newV.date)}${newV?.time ? ` à ${newV.time}` : ''}` : '';
      return `${capitalize(truck)} créé${when}${products.length > 0 ? ` (${productsSuffix(products)})` : ''}`;
    }
    case HISTORY_ACTION.truckDeleted:
      return `${capitalize(truck)} supprimé (${productsSuffix(productList(oldV))})`;
    case HISTORY_ACTION.productAdded: {
      const products = productList(newV);
      return products.length === 1
        ? `Repère ${products[0]} ajouté au ${truck}`
        : `${products.length} repères ajoutés au ${truck} (${products.join(', ')})`;
    }
    case HISTORY_ACTION.productRemoved: {
      const products = productList(oldV);
      return products.length === 1
        ? `Repère ${products[0]} retiré du ${truck}`
        : `${products.length} repères retirés du ${truck} (${products.join(', ')})`;
    }
    case HISTORY_ACTION.productMoved: {
      const products = productList(newV);
      const what = products.length === 1 ? `Repère ${products[0]} déplacé` : `${products.length} repères déplacés (${products.join(', ')})`;
      return `${what} du ${truckLabel(oldV?.truck_number)} au ${truck}`;
    }
    case HISTORY_ACTION.bulk:
      return formatBulk(newV);
    default:
      return 'Modification du planning';
  }
}

/** Nom affiché de l'auteur d'une modification. */
export function historyUserName(email: string): string {
  return email ? formatUserName(email) : HISTORY_UNKNOWN_USER;
}

/** En-tête d'une ligne : « 23/12/2026 14:32 — Nicolas Gonelle ». */
export function formatHistoryHeader(entry: HistoryEntry): string {
  return `${formatDateTimeFR(entry.createdAt)} — ${historyUserName(entry.userEmail)}`;
}

/** Une synthèse d'opération de masse se déplie si elle a des lignes de détail. */
export function isExpandable(entry: HistoryEntry): boolean {
  return entry.action === HISTORY_ACTION.bulk && !!entry.batchId;
}

// --- Filtres (appliqués par la base) ---

export interface HistoryFilters {
  /** Période, jours AAAA-MM-JJ inclus ; vide = pas de borne. */
  from: string;
  to: string;
  users: string[];
  actions: HistoryAction[];
  truckNumber: string;
  repere: string;
}

export const EMPTY_HISTORY_FILTERS: HistoryFilters = { from: '', to: '', users: [], actions: [], truckNumber: '', repere: '' };

export function hasActiveHistoryFilters(f: HistoryFilters): boolean {
  return !!(f.from || f.to || f.users.length || f.actions.length || f.truckNumber.trim() || f.repere.trim());
}

/**
 * Sans filtre sur le type, le camion ou le repère, les lignes de détail d'une opération de masse
 * restent repliées sous leur synthèse. Dès qu'un de ces filtres est actif, chaque ligne qui
 * correspond est listée, y compris celles d'une opération de masse.
 */
export function isFlatHistoryView(f: HistoryFilters): boolean {
  return f.actions.length > 0 || !!f.truckNumber.trim() || !!f.repere.trim();
}

/** Valeur entre guillemets pour un filtre de la base (les caractères réservés y sont permis). */
const quoted = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
/** Texte recherché tel quel : % et _ ne sont pas des jokers. */
const likeLiteral = (value: string) => value.replace(/[\\%_]/g, c => `\\${c}`);

/** Applique les filtres cumulatifs (ET entre filtres, OU entre les cases d'un même filtre) à une lecture de l'historique. */
export function applyHistoryFilters(query: any, projectId: string, filters: HistoryFilters): any {
  let q = query.eq('project_id', projectId);
  if (filters.from) q = q.gte('created_at', localDayStartISO(filters.from));
  if (filters.to) q = q.lt('created_at', localDayStartISO(filters.to, 1));
  if (filters.users.length > 0) q = q.filter('user_email', 'in', `(${filters.users.map(quoted).join(',')})`);
  if (isFlatHistoryView(filters)) {
    q = filters.actions.length > 0 ? q.in('action', filters.actions) : q.neq('action', HISTORY_ACTION.bulk);
  } else {
    q = q.or(`batch_id.is.null,action.eq.${HISTORY_ACTION.bulk}`);
  }
  const truck = filters.truckNumber.trim();
  if (truck) {
    const value = quoted(likeLiteral(truck));
    q = q.or(`truck_number.ilike.${value},old_value->>truck_number.ilike.${value}`);
  }
  const repere = filters.repere.trim();
  if (repere) {
    const value = quoted(`*${likeLiteral(repere)}*`);
    q = q.or(`old_value->>products.ilike.${value},new_value->>products.ilike.${value}`);
  }
  return q;
}

/** Dernière ligne reçue : la page suivante reprend juste après elle (tri par date puis identifiant, décroissants). */
export interface HistoryCursor { createdAt: string; id: string }

export function applyHistoryCursor(query: any, cursor: HistoryCursor | null): any {
  if (!cursor) return query;
  const at = quoted(cursor.createdAt);
  return query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${cursor.id})`);
}

export function nextHistoryCursor(page: HistoryEntry[]): HistoryCursor | undefined {
  if (page.length < HISTORY_PAGE_SIZE) return undefined;
  const last = page[page.length - 1];
  return { createdAt: last.createdAt, id: last.id };
}

/** Lignes de détail d'une opération de masse, par numéro de camion (ordre naturel : 2 avant 10). */
export function sortHistoryDetails(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) =>
    a.truckNumber.localeCompare(b.truckNumber, 'fr', { numeric: true }) || a.action.localeCompare(b.action));
}
