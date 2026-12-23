/**
 * Indicateurs d'un chantier — source unique pour le % de planification et la date de démarrage.
 * La fonction de base project_progress_summary applique la même règle de % (poids des produits
 * affectés à au moins un camion / poids total) pour les vignettes de l'accueil.
 */
import { startOfISOWeek } from 'date-fns';
import { parseLocalDate } from './dates';
import { isoWeekMonday } from './isoWeek';
import { firstWorkingDayFrom } from './workingDays';

export interface PlanningElement { id: string; weight: number | null }
export interface PlanningTruck { elementIds: string[] | null }

/** % arrondi à partir de poids déjà agrégés (ex. renvoyés par la base). */
export function planningPctFromWeights(totalWeight: number, loadedWeight: number): number {
  return totalWeight > 0 ? Math.round((loadedWeight / totalWeight) * 100) : 0;
}

/** % de planification = poids des produits affectés à au moins un camion / poids total du chantier. */
export function getPlanningProgress(
  elements: PlanningElement[],
  trucks: PlanningTruck[],
): { totalWeight: number; loadedWeight: number; pct: number; planningPct: number } {
  const totalWeight = elements.reduce((s, e) => s + (Number(e.weight) || 0), 0);
  if (totalWeight === 0) return { totalWeight: 0, loadedWeight: 0, pct: 0, planningPct: 0 };
  const assigned = new Set<string>();
  trucks.forEach(t => (t.elementIds || []).forEach(id => assigned.add(id)));
  let loadedWeight = 0;
  elements.forEach(e => { if (assigned.has(e.id)) loadedWeight += Number(e.weight) || 0; });
  return {
    totalWeight, loadedWeight,
    pct: (loadedWeight / totalWeight) * 100,
    planningPct: planningPctFromWeights(totalWeight, loadedWeight),
  };
}

/**
 * Statut de planification d'un chantier. À calculer sur TOUS les camions du chantier,
 * jamais sur les camions restreints par un filtre d'affichage (produit, usine…).
 * « 100 % + BDD complète » = chantier entièrement planifié, sans prévisionnel.
 */
export function computePlanningStatus(
  elements: PlanningElement[],
  allProjectTrucks: PlanningTruck[],
  databaseComplete: boolean,
): { planningPct: number; isFullyComplete: boolean; totalWeight: number; loadedWeight: number } {
  const { planningPct, totalWeight, loadedWeight } = getPlanningProgress(elements, allProjectTrucks);
  return { planningPct, isFullyComplete: databaseComplete && planningPct === 100, totalWeight, loadedWeight };
}

/** Semaine ISO passée = son lundi est strictement antérieur au lundi de la semaine courante. */
export function isPastWeek(year: number, week: number, today: Date): boolean {
  return isoWeekMonday(year, week).getTime() < startOfISOWeek(today).getTime();
}

/** Semaine à venir : la semaine en cours ou une semaine future (seule règle de sélection par défaut des exports). */
export function isUpcomingWeek(week: { year: number; weekNumber: number }, today: Date): boolean {
  return !isPastWeek(week.year, week.weekNumber, today);
}

export interface ProjectStart { date: Date | null; source: 'truck' | 'forecast' | null }

/**
 * Date de démarrage d'un chantier :
 *  1. au moins un camion planifié → date du premier camion ;
 *  2. sinon → 1er jour ouvré de la première semaine prévisionnelle à venir (semaine courante incluse),
 *     les semaines prévisionnelles passées étant ignorées ;
 *  3. sinon → aucune date.
 */
export function getProjectStartInfo(
  trucks: { date?: string | null }[],
  forecastWeeks: { year: number; weekNumber: number }[],
  today: Date,
): ProjectStart {
  const firstTruck = trucks.map(t => (t.date || '').slice(0, 10)).filter(Boolean).sort()[0];
  if (firstTruck) {
    const date = parseLocalDate(firstTruck);
    if (!isNaN(date.getTime())) return { date, source: 'truck' };
  }
  const mondays = forecastWeeks
    .filter(w => !isPastWeek(w.year, w.weekNumber, today))
    .map(w => isoWeekMonday(w.year, w.weekNumber))
    .sort((a, b) => a.getTime() - b.getTime());
  if (mondays.length > 0) return { date: firstWorkingDayFrom(mondays[0]), source: 'forecast' };
  return { date: null, source: null };
}

export function getProjectStartDate(
  trucks: { date?: string | null }[],
  forecastWeeks: { year: number; weekNumber: number }[],
  today: Date,
): Date | null {
  return getProjectStartInfo(trucks, forecastWeeks, today).date;
}
