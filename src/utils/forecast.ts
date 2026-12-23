import { NO_VALUE } from '@/utils/constants';
/**
 * Prévisionnel d'un chantier — fonction pure, source unique pour le planning de charge
 * et le récapitulatif de la Compo camion.
 *
 * Règles :
 *  - Reliquat = transports prévus − camions déjà planifiés (par usine), réparti uniformément
 *    sur les semaines prévisionnelles sans camion réel.
 *  - Aucune semaine passée ne reçoit de prévisionnel (ni ne compte dans la répartition).
 *  - Plusieurs lignes d'une même usine ou d'un même type de produit sont additionnées.
 *  - Un camion multi-usines est compté dans chaque usine concernée et déduit du prévisionnel
 *    de chacune ; il ne compte qu'une fois dans le total du chantier.
 *  - Filtre produit : un camion contenant au moins un produit sélectionné est compté en entier,
 *    une seule fois ; les lignes prévisionnelles sans type de produit sont toujours incluses.
 *  - « 100 % + BDD complète » (calculé sur TOUS les camions) = aucun prévisionnel.
 */
import { ForecastedTransport, TransportCategory, getForecastType } from '@/types/delivery';
import { getEffectiveCategory } from './transportUtils';
import { computePlanningStatus, isPastWeek } from './projectMetrics';
import { getISOWeekAndYear } from './isoWeek';
import { parseLocalDate } from './dates';

export const UNASSIGNED_USINE = 'Usine non précisée';
export const NO_PRODUCT_TYPE = '—';

const CATEGORIES: TransportCategory[] = ['standard', 'cat1', 'cat2', 'cat3'];
export type CategoryCounts = Record<TransportCategory, number>;
export type CategoryCountsWithTotal = Record<TransportCategory | 'total', number>;
const emptyCounts = (): CategoryCounts => ({ standard: 0, cat1: 0, cat2: 0, cat3: 0 });

export interface ForecastElement { id: string; weight: number | null; length: number | null; productType: string; factory: string }
export interface ForecastProject { databaseComplete: boolean; elements: ForecastElement[] }
export interface ForecastTruck { date: string; elementIds: string[] | null; forcedCategory?: TransportCategory | null; teamId?: string | null }
export interface ForecastWeekRef { year: number; weekNumber: number }
export interface VisibleWeek { key: string }

export interface ForecastWeekCell {
  /** Camions de la semaine : réels (chaque camion compté une fois) ou part prévisionnelle. */
  count: number;
  /** Équipes distinctes (réel) ; 1 pour une semaine prévisionnelle. */
  teams: number;
  source: 'real' | 'forecast' | 'none';
  /** Par usine et catégorie ; un camion multi-usines figure dans chacune de ses usines. */
  byUsineCat: Record<string, CategoryCounts>;
  teamsByUsine: Record<string, string[]>;
  /** Camions réels de la semaine avec leurs usines (pour recompter sous un filtre usine). */
  realTrucks: { usines: string[] }[];
}

export interface ForecastResult {
  planningPct: number;
  isFullyComplete: boolean;
  totalWeight: number;
  loadedWeight: number;
  /** Cellules des semaines affichées (options.visibleWeeks). */
  weeks: Record<string, ForecastWeekCell>;
  usines: Set<string>;
  /** Nombre de semaines prévisionnelles qui se partagent le reliquat. */
  forecastWeekCount: number;
  /** Totaux prévu / réel du chantier (récapitulatif de la Compo camion). */
  recap: {
    realByUsine: Record<string, CategoryCountsWithTotal>;
    realByProduct: Record<string, CategoryCountsWithTotal>;
    forecastByUsine: Record<string, CategoryCounts>;
    forecastByProduct: Record<string, CategoryCounts>;
  };
}

export interface ForecastOptions {
  /** Semaines affichées (clé « AAAA-Wss ») ; sans elles, seuls les totaux sont calculés. */
  visibleWeeks?: VisibleWeek[];
  /** Libellé des camions sans usine. */
  unassignedUsine?: string;
}

export function weekKey(year: number, week: number): string {
  return `${year}-W${String(week).padStart(2, '0')}`;
}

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

export function computeForecast(
  project: ForecastProject,
  trucks: ForecastTruck[],
  forecastWeeks: ForecastWeekRef[],
  transports: ForecastedTransport[],
  today: Date,
  productFilter: Set<string> = new Set(),
  options: ForecastOptions = {},
): ForecastResult {
  const unassigned = options.unassignedUsine ?? UNASSIGNED_USINE;
  const visibleWeeks = options.visibleWeeks ?? [];
  const filterActive = productFilter.size > 0;

  // % de planification : toujours sur tous les camions, indépendamment du filtre produit.
  const status = computePlanningStatus(project.elements, trucks, project.databaseComplete);

  const elementsById = new Map<string, ForecastElement>();
  project.elements.forEach(e => elementsById.set(e.id, e));

  // Camions retenus : un camion contenant au moins un produit sélectionné compte en entier, une fois.
  const kept = trucks.map(truck => {
    const els = (truck.elementIds || []).map(id => elementsById.get(id)).filter(Boolean) as ForecastElement[];
    const factories = Array.from(new Set(els.map(e => e.factory).filter(Boolean)));
    const types = new Set<string>();
    els.forEach(e => { const ft = getForecastType(e.productType); if (ft) types.add(ft); });
    let week: string | null = null;
    if (truck.date) {
      const d = parseLocalDate(truck.date);
      if (!isNaN(d.getTime())) { const w = getISOWeekAndYear(d); week = weekKey(w.year, w.week); }
    }
    return {
      truck, week, types,
      cat: getEffectiveCategory(truck, els),
      usines: factories.length > 0 ? factories : [unassigned],
      matches: truckMatchesProductFilter(els.map(e => e.productType), productFilter),
    };
  }).filter(t => t.matches);

  // ---- Réel
  const addCount = (target: Record<string, CategoryCountsWithTotal>, key: string, cat: TransportCategory) => {
    if (!target[key]) target[key] = { ...emptyCounts(), total: 0 };
    target[key][cat] += 1;
    target[key].total += 1;
  };
  const realByUsine: Record<string, CategoryCountsWithTotal> = {};
  const realByProduct: Record<string, CategoryCountsWithTotal> = {};
  const plannedByUsine: Record<string, number> = {};
  const usines = new Set<string>();
  const realWeeks = new Map<string, {
    byUsineCat: Record<string, CategoryCounts>;
    teams: Set<string>;
    teamsByUsine: Map<string, Set<string>>;
    trucks: { usines: string[] }[];
  }>();
  kept.forEach(t => {
    t.usines.forEach(u => {
      plannedByUsine[u] = (plannedByUsine[u] || 0) + 1;
      addCount(realByUsine, u, t.cat);
    });
    (t.types.size > 0 ? Array.from(t.types) : [NO_PRODUCT_TYPE]).forEach(pt => addCount(realByProduct, pt, t.cat));
    if (!t.week) return;
    if (!realWeeks.has(t.week)) realWeeks.set(t.week, { byUsineCat: {}, teams: new Set(), teamsByUsine: new Map(), trucks: [] });
    const rw = realWeeks.get(t.week)!;
    const team = t.truck.teamId || NO_VALUE;
    rw.teams.add(team);
    rw.trucks.push({ usines: t.usines });
    t.usines.forEach(u => {
      usines.add(u);
      if (!rw.byUsineCat[u]) rw.byUsineCat[u] = emptyCounts();
      rw.byUsineCat[u][t.cat] += 1;
      if (!rw.teamsByUsine.has(u)) rw.teamsByUsine.set(u, new Set());
      rw.teamsByUsine.get(u)!.add(team);
    });
  });

  // ---- Prévu : lignes sans type de produit toujours incluses ; lignes d'une même usine / d'un même produit additionnées
  const keptTransports = transports.filter(ft => !filterActive || !ft.productType || productFilter.has(ft.productType));
  const addTransport = (target: Record<string, CategoryCounts>, key: string, t: ForecastedTransport) => {
    if (!target[key]) target[key] = emptyCounts();
    CATEGORIES.forEach(c => { target[key][c] += Number(t[c]) || 0; });
  };
  const forecastByUsine: Record<string, CategoryCounts> = {};
  const forecastByProduct: Record<string, CategoryCounts> = {};
  keptTransports.forEach(t => {
    const usine = (t.usine || '').trim();
    if (usine) addTransport(forecastByUsine, usine, t);
    const pt = (t.productType || '').trim();
    if (pt) addTransport(forecastByProduct, pt, t);
  });

  // ---- Reliquat par usine, réparti sur les semaines prévisionnelles à venir sans camion réel
  const forecastKeys = new Set<string>();
  forecastWeeks.forEach(w => {
    if (!isPastWeek(w.year, w.weekNumber, today)) forecastKeys.add(weekKey(w.year, w.weekNumber));
  });
  const n = Array.from(forecastKeys).filter(k => !realWeeks.has(k)).length;
  const remainingByUsine: Record<string, CategoryCounts> = {};
  let totalRemaining = 0;
  Object.entries(forecastByUsine).forEach(([usine, t]) => {
    const total = CATEGORIES.reduce((s, c) => s + t[c], 0);
    const remaining = Math.max(0, total - (plannedByUsine[usine] || 0));
    const ratio = total > 0 ? remaining / total : 0;
    remainingByUsine[usine] = { standard: t.standard * ratio, cat1: t.cat1 * ratio, cat2: t.cat2 * ratio, cat3: t.cat3 * ratio };
    totalRemaining += remaining;
  });

  // ---- Cellules des semaines affichées
  const weeks: Record<string, ForecastWeekCell> = {};
  visibleWeeks.forEach(w => {
    const rw = realWeeks.get(w.key);
    if (rw) {
      const teamsByUsine: Record<string, string[]> = {};
      rw.teamsByUsine.forEach((set, u) => { teamsByUsine[u] = Array.from(set); });
      weeks[w.key] = {
        count: rw.trucks.length, teams: rw.teams.size || 1, source: 'real',
        byUsineCat: rw.byUsineCat, teamsByUsine, realTrucks: rw.trucks,
      };
      return;
    }
    if (!status.isFullyComplete && forecastKeys.has(w.key)) {
      const byUsineCat: Record<string, CategoryCounts> = {};
      let count = 0;
      if (totalRemaining > 0 && n > 0) {
        Object.entries(remainingByUsine).forEach(([usine, r]) => {
          usines.add(usine);
          byUsineCat[usine] = { standard: r.standard / n, cat1: r.cat1 / n, cat2: r.cat2 / n, cat3: r.cat3 / n };
          CATEGORIES.forEach(c => { count += byUsineCat[usine][c]; });
        });
      } else {
        // Semaine cochée mais plus rien à prévoir : la semaine reste comptée pour les équipes
        byUsineCat[unassigned] = emptyCounts();
      }
      weeks[w.key] = { count: Math.round(count * 10) / 10, teams: 1, source: 'forecast', byUsineCat, teamsByUsine: {}, realTrucks: [] };
      return;
    }
    weeks[w.key] = { count: 0, teams: 0, source: 'none', byUsineCat: {}, teamsByUsine: {}, realTrucks: [] };
  });

  return {
    ...status, weeks, usines, forecastWeekCount: n,
    recap: { realByUsine, realByProduct, forecastByUsine, forecastByProduct },
  };
}
