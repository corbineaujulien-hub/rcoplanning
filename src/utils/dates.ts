/**
 * Source unique pour lire, écrire et afficher les dates.
 * Une date « de jour » est un texte AAAA-MM-JJ, toujours interprété en heure locale
 * (jamais en UTC) : seules parseLocalDate / toLocalISODate / today la lisent et l'écrivent.
 */
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';

export type DateInput = string | Date | null | undefined;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const DAY_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Lit un texte AAAA-MM-JJ (ou un horodatage commençant ainsi) comme une date locale à minuit. */
export function parseLocalDate(text: string | null | undefined): Date {
  const m = DAY_RE.exec((text || '').trim());
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Écrit une date en AAAA-MM-JJ, en heure locale. Date invalide → ''. */
export function toLocalISODate(date: Date): string {
  if (!(date instanceof Date) || isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Aujourd'hui à minuit, heure locale. */
export function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Date de jour (AAAA-MM-JJ) → date locale ; horodatage complet → instant ; Date → elle-même. */
function toDate(value: DateInput): Date | null {
  if (value == null || value === '') return null;
  const d = value instanceof Date
    ? value
    : DAY_ONLY_RE.test(value.trim()) ? parseLocalDate(value) : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function fmt(value: DateInput, pattern: string): string {
  const d = toDate(value);
  if (!d) return typeof value === 'string' ? value : '';
  return format(d, pattern, { locale: fr });
}

/** JJ/MM/AAAA — seul format de date à l'écran. */
export function formatDateFR(value: DateInput): string { return fmt(value, 'dd/MM/yyyy'); }

/** JJ/MM/AAAA HH:mm */
export function formatDateTimeFR(value: DateInput): string { return fmt(value, 'dd/MM/yyyy HH:mm'); }

/** JJ/MM (plages de semaine). */
export function formatDayMonthFR(value: DateInput): string { return fmt(value, 'dd/MM'); }

/** « Lundi 05 janvier 2026 » — majuscule partout (écran, PDF, Excel). */
export function formatDateLongFR(value: DateInput): string {
  const s = fmt(value, 'EEEE dd MMMM yyyy');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « janvier 2026 » (ou « janv. 2026 » en version courte). */
export function formatMonthFR(value: DateInput, options: { short?: boolean; capitalize?: boolean } = {}): string {
  const s = fmt(value, options.short ? 'MMM yyyy' : 'MMMM yyyy');
  return options.capitalize ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** JJ-MM-AAAA — dates dans les noms de fichiers (hors sauvegardes, qui restent en AAAA-MM-JJ). */
export function formatDateFichier(value: DateInput = new Date()): string { return fmt(value, 'dd-MM-yyyy'); }

export const EXCEL_DATE_FORMAT = 'DD/MM/YYYY';

/** Numéro de série Excel d'une date de jour (calcul à midi, heure locale, sans effet du changement d'heure). */
export function excelDateSerial(value: string | Date): number {
  const d = typeof value === 'string' ? parseLocalDate(value) : value;
  const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  const epoch = new Date(1899, 11, 30, 12);
  return Math.round((noon.getTime() - epoch.getTime()) / 86400000);
}

/**
 * Écrit une vraie date Excel (numéro de série + format JJ/MM/AAAA) dans une cellule, ex. 'I2'.
 * Sans date valide, la cellule est laissée telle quelle.
 */
export function writeExcelDateCell(sheet: Record<string, any>, address: string, value: DateInput): void {
  const d = typeof value === 'string' ? parseLocalDate(value) : value;
  if (!d || isNaN(d.getTime())) return;
  const previous = sheet[address] || {};
  sheet[address] = {
    ...previous,
    t: 'n',
    v: excelDateSerial(d),
    z: EXCEL_DATE_FORMAT,
    s: { ...(previous.s || {}), numFmt: EXCEL_DATE_FORMAT },
  };
  delete sheet[address].w;
}

export const EXCEL_DATE_TIME_FORMAT = 'DD/MM/YYYY HH:MM';

/** Numéro de série Excel d'un instant, avec ses heures et minutes en heure locale. */
export function excelDateTimeSerial(value: DateInput): number | null {
  const d = toDate(value);
  if (!d) return null;
  const localAsUtc = Date.UTC(
    d.getFullYear(), d.getMonth(), d.getDate(),
    d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds(),
  );
  return (localAsUtc - Date.UTC(1899, 11, 30)) / 86400000;
}

/** Écrit une vraie date Excel JJ/MM/AAAA HH:MM ; une valeur absente laisse la cellule vide. */
export function writeExcelDateTimeCell(sheet: Record<string, any>, address: string, value: DateInput): void {
  const serial = excelDateTimeSerial(value);
  if (serial === null) return;
  const previous = sheet[address] || {};
  sheet[address] = {
    ...previous,
    t: 'n',
    v: serial,
    z: EXCEL_DATE_TIME_FORMAT,
    s: { ...(previous.s || {}), numFmt: EXCEL_DATE_TIME_FORMAT },
  };
  delete sheet[address].w;
}

/** Instant (UTC) du début d'un jour local AAAA-MM-JJ, décalé de n jours : bornes d'un filtre de période sur un horodatage. */
export function localDayStartISO(day: string, offsetDays = 0): string {
  const d = parseLocalDate(day);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString();
}
