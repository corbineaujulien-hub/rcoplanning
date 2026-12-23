import { TransportCategory, TRANSPORT_CATEGORIES, getForecastType } from '@/types/delivery';
import { calculatePlanningProgress } from './progressUtils';
import { getISOWeekAndYear } from './isoWeek';

export interface ISOWeek {
  year: number;
  week: number;
  key: string; // "2026-W18"
  start: Date; // Monday
  end: Date;   // Sunday
  label: string; // "S18"
}

function parseLocalDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function startOfISOWeek(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getISOWeekInfo(date: Date): { year: number; week: number } {
  return getISOWeekAndYear(date);
}

export function getWeeksBetween(startDate: Date, endDate: Date): ISOWeek[] {
  const weeks: ISOWeek[] = [];
  const cursor = startOfISOWeek(startDate);
  const end = startOfISOWeek(endDate);
  while (cursor.getTime() <= end.getTime()) {
    const info = getISOWeekInfo(cursor);
    const weekEnd = new Date(cursor);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weeks.push({
      year: info.year,
      week: info.week,
      key: `${info.year}-W${String(info.week).padStart(2, '0')}`,
      start: new Date(cursor),
      end: weekEnd,
      label: `S${String(info.week).padStart(2, '0')}`,
    });
    cursor.setDate(cursor.getDate() + 7);
  }
  return weeks;
}

export function getWeekKeyForDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const info = getISOWeekInfo(d);
  return `${info.year}-W${String(info.week).padStart(2, '0')}`;
}

// Stable hash for poseur color
function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const POSEUR_PALETTE = [
  'hsl(210 90% 50%)', 'hsl(150 65% 42%)', 'hsl(28 90% 52%)', 'hsl(340 75% 52%)',
  'hsl(265 70% 55%)', 'hsl(190 80% 42%)', 'hsl(48 90% 50%)', 'hsl(0 75% 55%)',
  'hsl(120 50% 40%)', 'hsl(290 65% 55%)', 'hsl(15 75% 50%)', 'hsl(220 60% 35%)',
];

export const UNASSIGNED_POSEUR = 'Poseur à désigner';
export const UNASSIGNED_COLOR = 'hsl(220 9% 64%)';

// Explicit color overrides to ensure high visual contrast between similar poseurs.
const POSEUR_COLOR_OVERRIDES: Record<string, string> = {
  'MCB BATIMENT': '#a16207', // jaune foncé (ocre/or)
  'MD': '#2563eb',           // bleu vif
  'SG POSE': '#dc2626',      // rouge vif
};

export function getPoseurColor(poseur: string | null | undefined): string {
  if (!poseur || poseur === UNASSIGNED_POSEUR) return UNASSIGNED_COLOR;
  if (POSEUR_COLOR_OVERRIDES[poseur]) return POSEUR_COLOR_OVERRIDES[poseur];
  return POSEUR_PALETTE[hashStr(poseur) % POSEUR_PALETTE.length];
}

export const CATEGORY_LABELS: Record<TransportCategory, string> = {
  standard: TRANSPORT_CATEGORIES.standard.label,
  cat1: TRANSPORT_CATEGORIES.cat1.label,
  cat2: TRANSPORT_CATEGORIES.cat2.label,
  cat3: TRANSPORT_CATEGORIES.cat3.label,
};

export function dateInRange(dateStr: string, startStr: string, endStr: string): boolean {
  return dateStr >= startStr && dateStr <= endStr;
}

export function weekOverlapsRange(week: ISOWeek, startStr: string, endStr: string): boolean {
  const start = parseLocalDate(startStr);
  const end = parseLocalDate(endStr);
  return week.end.getTime() >= start.getTime() && week.start.getTime() <= end.getTime();
}

export interface CellData {
  count: number;
  isReal: boolean; // true = at least 1 real truck this week, false = forecast only
  hasForecast: boolean;
  hasReal: boolean;
}

export const PARSE_LOCAL = parseLocalDate;
/** Un camion correspond au filtre produit si au moins un de ses produits est d'un type sélectionné (filtre vide = tout). */
export function truckMatchesProductFilter(
  productTypes: (string | null | undefined)[],
  filterProduct: Set<string>,
): boolean {
  if (filterProduct.size === 0) return true;
  return productTypes.some(pt => {
    if (pt == null) return false;
    const ft = getForecastType(pt);
    return ft != null && filterProduct.has(ft);
  });
}

/**
 * % de planification d'un chantier. À calculer sur TOUS les camions du chantier,
 * jamais sur les camions restreints par un filtre d'affichage (produit, usine…).
 * « 100 % + BDD complète » = chantier entièrement planifié, sans prévisionnel.
 */
export function computePlanningStatus(
  elements: { id: string; weight: number | null }[],
  allProjectTrucks: { element_ids: string[] | null }[],
  databaseComplete: boolean,
): { planningPct: number; isFullyComplete: boolean; totalWeight: number; loadedWeight: number } {
  const { pct, totalWeight, loadedWeight } = calculatePlanningProgress(
    elements.map(e => ({ id: e.id, weight: Number(e.weight) || 0 })),
    allProjectTrucks.map(t => ({ elementIds: t.element_ids || [] })),
  );
  const planningPct = Math.round(pct);
  return { planningPct, isFullyComplete: databaseComplete && planningPct === 100, totalWeight, loadedWeight };
}
