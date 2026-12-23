/**
 * Source unique pour les noms de fichiers exportés.
 * La même règle de nettoyage est recopiée dans supabase/functions/weekly-backup (sauvegarde automatique).
 */
import { DateInput, formatDateFichier, parseLocalDate, toLocalISODate } from './dates';

/**
 * Nettoyage unique : majuscules, accents convertis (É → E), espaces → « _ »,
 * tout autre caractère supprimé (dont « / »). « École Jean Macé » → ECOLE_JEAN_MACE.
 */
export function cleanFileName(text: string | null | undefined, fallback = ''): string {
  const cleaned = (text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/Œ/g, 'OE').replace(/Æ/g, 'AE')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/** Libellés des suffixes quand plusieurs valeurs (ou aucune) sont exportées. */
export const FILE_SUFFIXES = {
  multiUsines: 'MULTI_USINES',
  multiTransporteurs: 'MULTI_TRANSPORTEURS',
  sansTransporteur: 'SANS_TRANSPORTEUR',
  multiProduits: 'MULTI_PRODUITS',
} as const;

/** Assemble des suffixes (usine, transporteur, produit…) nettoyés : ['Coulounieix', 'TRANS X'] → COULOUNIEIX_TRANS_X. */
export function fileSuffix(parts: (string | null | undefined | false)[]): string {
  return parts.map(p => cleanFileName(p || '')).filter(Boolean).join('_');
}

/** Nom de chantier utilisé dans les fichiers : nom du chantier, à défaut n° OTP. */
export function chantierFileLabel(info: { siteName?: string | null; otpNumber?: string | null }): string {
  return (info.siteName || '').trim() || (info.otpNumber || '').trim();
}

export interface FileNameWeek { weekNumber: number; year: number }

export interface FileNameOptions {
  /** Préfixe du fichier, écrit tel quel : planning, base_donnees, archive, Reimport… */
  type: string;
  /** Nom du chantier (nettoyé ; « CHANTIER » s'il est vide). Absent = fichier multi-chantiers. */
  chantier?: string | null;
  /** Période exportée (dates de jour), écrite en JJ-MM-AAAA_JJ-MM-AAAA. */
  periode?: [DateInput, DateInput];
  /** Semaines exportées : S05_2026 ou S01-S05_2026 (année ISO de la PREMIÈRE semaine). */
  weeks?: FileNameWeek[];
  /** Suffixes : usine, transporteur, produit. */
  suffixes?: (string | null | undefined | false)[];
  equipe?: string | null;
  /** Date du fichier : JJ-MM-AAAA, ou AAAA-MM-JJ pour les sauvegardes (tri chronologique). */
  date?: DateInput;
  dateStyle?: 'fichier' | 'sauvegarde';
  extension: string;
}

export function buildFileName(o: FileNameOptions): string {
  const parts: string[] = [o.type];
  if (o.chantier !== undefined) parts.push(cleanFileName(o.chantier, 'CHANTIER'));
  if (o.periode) parts.push(`${formatDateFichier(o.periode[0])}_${formatDateFichier(o.periode[1])}`);
  if (o.weeks && o.weeks.length > 0) {
    const sorted = [...o.weeks].sort((a, b) => a.year - b.year || a.weekNumber - b.weekNumber);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const s = (w: FileNameWeek) => `S${String(w.weekNumber).padStart(2, '0')}`;
    const single = first.year === last.year && first.weekNumber === last.weekNumber;
    parts.push(single ? s(first) : `${s(first)}-${s(last)}`, String(first.year));
  }
  const suffix = fileSuffix(o.suffixes || []);
  if (suffix) parts.push(suffix);
  const equipe = cleanFileName(o.equipe || '');
  if (equipe) parts.push(equipe);
  if (o.date !== undefined) {
    const d = typeof o.date === 'string' ? parseLocalDate(o.date) : (o.date || new Date());
    parts.push(o.dateStyle === 'sauvegarde' ? toLocalISODate(d) : formatDateFichier(d));
  }
  return `${parts.join('_')}.${o.extension}`;
}

/** Fichier de réimportation d'un chantier : Reimport_NOM_DU_CHANTIER.json */
export function reimportFileName(name: string | null | undefined): string {
  return buildFileName({ type: 'Reimport', chantier: name, extension: 'json' });
}
