/**
 * Source unique pour les jours ouvrés et l'affichage des week-ends.
 * Par défaut (sans option) : jours ouvrés standard = hors samedis, dimanches et jours fériés.
 * Les options d'un chantier (samedis / dimanches affichés) rendent ces jours travaillés.
 */
import { isHoliday } from './frenchHolidays';
import { toLocalISODate } from './dates';

export interface WeekendOptions { showSaturdays?: boolean; showSundays?: boolean }

export function isNonWorkingDay(date: Date, options: WeekendOptions = {}): boolean {
  const dow = date.getDay();
  if (dow === 0 && !options.showSundays) return true;
  if (dow === 6 && !options.showSaturdays) return true;
  return isHoliday(toLocalISODate(date));
}

/** Décale une date de n jours ouvrés (n négatif = vers le passé). */
export function addWorkingDays(date: Date, days: number, options: WeekendOptions = {}): Date {
  const result = new Date(date);
  let remaining = Math.abs(days);
  const direction = days >= 0 ? 1 : -1;
  while (remaining > 0) {
    result.setDate(result.getDate() + direction);
    if (!isNonWorkingDay(result, options)) remaining--;
  }
  return result;
}

/** Nombre de jours ouvrés entre deux dates (début exclu, fin incluse ; négatif si la fin précède le début). */
export function countWorkingDays(start: Date, end: Date, options: WeekendOptions = {}): number {
  const current = new Date(start); current.setHours(0, 0, 0, 0);
  const target = new Date(end); target.setHours(0, 0, 0, 0);
  const sign = current <= target ? 1 : -1;
  let count = 0;
  while (current.getTime() !== target.getTime()) {
    current.setDate(current.getDate() + sign);
    if (!isNonWorkingDay(current, options)) count += sign;
  }
  return count;
}

/** Premier jour ouvré à partir de la date donnée (elle-même incluse). */
export function firstWorkingDayFrom(date: Date, options: WeekendOptions = {}): Date {
  const d = new Date(date);
  while (isNonWorkingDay(d, options)) d.setDate(d.getDate() + 1);
  return d;
}

export interface VisibleWeekDays {
  /** En-têtes de colonnes : Lun…Ven, + Sam / Dim selon les options. */
  labels: string[];
  /** Nombre de colonnes de jours. */
  count: number;
  /** Le jour est-il affiché dans les calendriers ? (les jours fériés restent affichés) */
  isVisible: (date: Date) => boolean;
  /** Retire les samedis / dimanches masqués. */
  filter: (days: Date[]) => Date[];
}

export function visibleWeekDays(options: WeekendOptions = {}): VisibleWeekDays {
  const labels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'];
  if (options.showSaturdays) labels.push('Sam');
  if (options.showSundays) labels.push('Dim');
  const isVisible = (date: Date) => {
    const dow = date.getDay();
    if (dow === 0) return !!options.showSundays;
    if (dow === 6) return !!options.showSaturdays;
    return true;
  };
  return { labels, count: labels.length, isVisible, filter: days => days.filter(isVisible) };
}
