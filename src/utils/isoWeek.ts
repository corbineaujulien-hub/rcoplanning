import { addDays, getISOWeek, getISOWeekYear, startOfISOWeek } from 'date-fns';

export interface ISOWeekAndYear { week: number; year: number }

/**
 * Semaine ISO et ANNÉE ISO d'une date locale (source unique).
 * L'année ISO peut différer de l'année civile autour du 1er janvier
 * (ex. 29/12/2025 → S01 2026, 01/01/2027 → S53 2026).
 */
export function getISOWeekAndYear(date: Date): ISOWeekAndYear {
  return { week: getISOWeek(date), year: getISOWeekYear(date) };
}

/** Lundi (minuit, heure locale) de la semaine ISO donnée. Le 4 janvier est toujours en S01. */
export function isoWeekMonday(year: number, week: number): Date {
  return addDays(startOfISOWeek(new Date(year, 0, 4)), (week - 1) * 7);
}

/** Semaine ISO et année ISO d'aujourd'hui. */
export function currentISOWeek(): ISOWeekAndYear {
  return getISOWeekAndYear(new Date());
}
