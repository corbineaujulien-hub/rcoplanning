import { toLocalISODate, today as getToday } from './dates';
import { countWorkingDays } from './workingDays';
import { addDays, subMonths } from 'date-fns';
import { STATUS_GREEN, STATUS_ORANGE, STATUS_RED } from './colors';

export type AdvDemarcheKey =
  | 'compte_client'
  | 'garantie_sfac'
  | 'contrat_client'
  | 'caution_rg'
  | 'contrat_st'
  | 'garantie_paiement_st'
  | 'dast';

export interface AdvStatus {
  id: string;
  project_id: string;
  compte_client: string;
  garantie_sfac: string;
  contrat_client: string;
  caution_rg: string;
  contrat_st: string;
  garantie_paiement_st: string;
  dast: string;
  commentaire: string;
}

export interface AdvCautionCustom {
  id: string;
  project_id: string;
  nom: string;
  statut: string;
}

export interface AdvRelance {
  id: string;
  project_id: string;
  demarche: string;
  source_id: string | null;
  type: string;
  echeance: string; // YYYY-MM-DD
  statut: RelanceStatus;
}

export interface AdvHistorique {
  id: string;
  project_id: string;
  date: string;
  description: string;
  user_email: string;
}

export const DEMARCHE_LABELS: Record<AdvDemarcheKey, string> = {
  compte_client: 'Compte client',
  garantie_sfac: 'Garantie SFAC',
  contrat_client: 'Contrat client',
  caution_rg: 'Caution RG',
  contrat_st: 'Contrat sous-traitant',
  garantie_paiement_st: 'Garantie de paiement sous-traitant',
  dast: 'DAST',
};

/**
 * Statuts ADV — seule liste. Ces textes sont enregistrés tels quels dans la base et lus par ses
 * déclencheurs (dates des cautions) : ils doivent rester identiques au caractère près.
 */
export const ADV_STATUS = {
  NON_NECESSAIRE: 'Non nécessaire',
  A_OUVRIR: 'À ouvrir',
  DEMANDE_EFFECTUEE: 'Demande effectuée',
  OUVERT: 'Ouvert',
  A_DEMANDER: 'À demander',
  DEMANDEE: 'Demandée',
  ACCORD_OBTENU: 'Accord obtenu',
  REFUSEE: 'Refusée',
  NON_RECU: 'Non reçu',
  ENVOYE: 'Envoyé',
  SIGNE: 'Signé',
  OBTENUE: 'Obtenue',
  LEVEE: 'Levée',
  EN_ATTENTE_DEVIS_POSEUR: 'En attente devis poseur',
  CONTRAT_ENVOYE: 'Contrat envoyé',
  CONTRAT_SIGNE: 'Contrat signé',
  A_PREPARER: 'À préparer',
  ENVOYEE: 'Envoyée',
  ACCEPTEE: 'Acceptée',
} as const;

/** Statuts d'une relance. « Échue » est calculé à l'affichage, jamais enregistré. */
export const RELANCE_STATUS = { EN_ATTENTE: 'En attente', ECHUE: 'Échue', TRAITEE: 'Traitée' } as const;
export type RelanceStatus = typeof RELANCE_STATUS[keyof typeof RELANCE_STATUS];

const S = ADV_STATUS;

export const DEMARCHE_OPTIONS: Record<AdvDemarcheKey, string[]> = {
  compte_client: [S.A_OUVRIR, S.DEMANDE_EFFECTUEE, S.OUVERT],
  garantie_sfac: [S.A_DEMANDER, S.DEMANDEE, S.ACCORD_OBTENU, S.REFUSEE],
  contrat_client: [S.NON_RECU, S.ENVOYE, S.SIGNE],
  caution_rg: [S.NON_NECESSAIRE, S.A_DEMANDER, S.DEMANDEE, S.OBTENUE, S.LEVEE],
  garantie_paiement_st: [S.NON_NECESSAIRE, S.A_DEMANDER, S.DEMANDEE, S.OBTENUE, S.LEVEE],
  contrat_st: [S.NON_NECESSAIRE, S.EN_ATTENTE_DEVIS_POSEUR, S.CONTRAT_ENVOYE, S.CONTRAT_SIGNE],
  dast: [S.NON_NECESSAIRE, S.A_PREPARER, S.ENVOYEE, S.ACCEPTEE, S.REFUSEE],
};

export const CAUTION_STATUSES = DEMARCHE_OPTIONS.caution_rg;

/**
 * Statuts de caution qui déclenchent une mise à jour des dates dans la base
 * (déclencheur adv_sync_caution_transition) ; un test compare cette liste au déclencheur.
 */
export const CAUTION_DATE_STATUSES = {
  /** Efface les dates de demande, d'obtention et d'échéance. */
  reset: [S.A_DEMANDER, S.NON_NECESSAIRE],
  /** Renseigne la date de demande. */
  requested: S.DEMANDEE,
  /** Renseigne la date d'obtention. */
  obtained: S.OBTENUE,
} as const;

export const FINAL_STATUSES = new Set<string>([
  S.OUVERT, S.ACCORD_OBTENU, S.SIGNE, S.OBTENUE, S.CONTRAT_SIGNE, S.ACCEPTEE, S.LEVEE,
]);
export const INTERMEDIATE_STATUSES = new Set<string>([
  S.DEMANDE_EFFECTUEE, S.DEMANDEE, S.ENVOYE, S.CONTRAT_ENVOYE, S.A_PREPARER, S.ENVOYEE,
]);

export type StatusColor = 'green' | 'orange' | 'red' | 'gray';

export function getStatusColor(status: string): StatusColor {
  if (status === S.NON_NECESSAIRE) return 'gray';
  if (FINAL_STATUSES.has(status)) return 'green';
  if (INTERMEDIATE_STATUSES.has(status)) return 'orange';
  return 'red';
}

export function getStatusDotClass(status: string): string {
  const c = getStatusColor(status);
  return `adv-dot-${c}`;
}

export function getDefaultAdv(supplyOnly: boolean): Omit<AdvStatus, 'id' | 'project_id'> {
  return {
    compte_client: S.A_OUVRIR,
    garantie_sfac: S.A_DEMANDER,
    contrat_client: S.NON_RECU,
    caution_rg: S.A_DEMANDER,
    contrat_st: supplyOnly ? S.NON_NECESSAIRE : S.EN_ATTENTE_DEVIS_POSEUR,
    garantie_paiement_st: supplyOnly ? S.NON_NECESSAIRE : S.A_DEMANDER,
    dast: supplyOnly ? S.NON_NECESSAIRE : S.A_PREPARER,
    commentaire: '',
  };
}

export function calculateAdvScore(
  adv: Pick<AdvStatus, AdvDemarcheKey> | null | undefined,
  customCautions: Pick<AdvCautionCustom, 'statut'>[] = []
): number {
  if (!adv) return 0;
  const all = [
    adv.compte_client, adv.garantie_sfac, adv.contrat_client,
    adv.caution_rg, adv.contrat_st, adv.garantie_paiement_st, adv.dast,
    ...customCautions.map(c => c.statut),
  ];
  const applicable = all.filter(d => d && d !== S.NON_NECESSAIRE);
  if (applicable.length === 0) return 100;
  const completed = applicable.filter(d => FINAL_STATUSES.has(d)).length;
  return Math.round((completed / applicable.length) * 100);
}

/** Seuil du score ADV à partir duquel un dossier est « conforme ». */
export const ADV_CONFORME_THRESHOLD = 99;
/** Niveau d'alerte : nombre de jours ouvrés avant démarrage. */
export const ADV_CRITICAL_WORKING_DAYS = 5;
export const ADV_IMPORTANT_WORKING_DAYS = 10;

export type AdvAlertLevel = 'Critique' | 'Important' | 'À compléter' | 'Conforme';

export function isAdvConforme(score: number): boolean {
  return score >= ADV_CONFORME_THRESHOLD;
}

/** Le chantier a démarré si sa date de démarrage est aujourd'hui ou passée. */
export function hasProjectStarted(startDate: Date, today: Date = getToday()): boolean {
  const start = new Date(startDate); start.setHours(0, 0, 0, 0);
  const now = new Date(today); now.setHours(0, 0, 0, 0);
  return start.getTime() <= now.getTime();
}

/**
 * Niveau d'alerte ADV d'un chantier :
 *  dossier complet → Conforme ; pas de date de démarrage → À compléter ;
 *  chantier démarré et dossier incomplet → Critique ;
 *  ≤ 5 jours ouvrés avant démarrage → Critique ; ≤ 10 → Important ; au-delà → À compléter.
 * Jours ouvrés standard (hors week-ends et jours fériés), indépendants des options du chantier.
 */
export function getAdvAlertLevel(score: number, startDate: Date | null, today: Date = getToday()): AdvAlertLevel {
  if (isAdvConforme(score)) return 'Conforme';
  if (!startDate) return 'À compléter';
  if (hasProjectStarted(startDate, today)) return 'Critique';
  const workingDays = countWorkingDays(today, startDate);
  if (workingDays <= ADV_CRITICAL_WORKING_DAYS) return 'Critique';
  if (workingDays <= ADV_IMPORTANT_WORKING_DAYS) return 'Important';
  return 'À compléter';
}

export function getScoreHexColor(score: number): string {
  if (isAdvConforme(score)) return STATUS_GREEN;
  if (score >= 51) return STATUS_ORANGE;
  return STATUS_RED;
}

export function getScoreColorClass(score: number): string {
  if (isAdvConforme(score)) return 'text-green-600';
  if (score >= 51) return 'text-orange-500';
  return 'text-red-600';
}

export interface RelanceRule {
  demarche: AdvDemarcheKey | 'caution_custom';
  status: string;
  label: string;
  computeEcheance: (changeDate: Date, startDate: Date | null) => Date | null;
}

export const RELANCE_RULES: RelanceRule[] = [
  { demarche: 'garantie_paiement_st', status: S.DEMANDEE, label: 'Garantie de paiement ST', computeEcheance: change => addDays(change, 7) },
  {
    demarche: 'contrat_client', status: S.NON_RECU,
    label: "Relance chargé d'affaires",
    computeEcheance: (_change, start) => start ? subMonths(start, 2) : null,
  },
  {
    demarche: 'contrat_client', status: S.ENVOYE,
    label: 'Relance contrat client',
    computeEcheance: (change) => addDays(change, 15),
  },
  {
    demarche: 'garantie_sfac', status: S.DEMANDEE,
    label: 'Relance garantie SFAC',
    computeEcheance: (change) => addDays(change, 7),
  },
  {
    demarche: 'caution_rg', status: S.DEMANDEE,
    label: 'Relance caution',
    computeEcheance: (change) => addDays(change, 7),
  },
  {
    demarche: 'caution_custom', status: S.DEMANDEE,
    label: 'Relance caution',
    computeEcheance: (change) => addDays(change, 7),
  },
  {
    demarche: 'contrat_st', status: S.EN_ATTENTE_DEVIS_POSEUR,
    label: 'Relance conducteur de travaux',
    computeEcheance: (_change, start) => start ? subMonths(start, 1) : null,
  },
  {
    demarche: 'contrat_st', status: S.CONTRAT_ENVOYE,
    label: 'Relance contrat sous-traitant',
    computeEcheance: (change) => addDays(change, 7),
  },
];

export function findRelanceRules(
  demarche: AdvDemarcheKey | 'caution_custom',
  status: string
): RelanceRule[] {
  return RELANCE_RULES.filter(r => r.demarche === demarche && r.status === status);
}

/** Relances à créer quand une démarche passe à un statut (échéances en AAAA-MM-JJ). */
export function buildRelances(
  demarche: AdvDemarcheKey | 'caution_custom',
  newStatus: string,
  label: string,
  changeDate: Date,
  startDate: Date | null,
): { type: string; echeance: string }[] {
  const out: { type: string; echeance: string }[] = [];
  findRelanceRules(demarche, newStatus).forEach(rule => {
    const echeance = rule.computeEcheance(changeDate, startDate);
    if (echeance) out.push({ type: `${label} — ${rule.label}`, echeance: toLocalISODate(echeance) });
  });
  return out;
}

export function isRelanceEchue(echeance: string, today = new Date()): boolean {
  return echeance <= toLocalISODate(today);
}

export function effectiveRelanceStatus(r: Pick<AdvRelance, 'statut' | 'echeance'>): RelanceStatus {
  if (r.statut === RELANCE_STATUS.TRAITEE) return RELANCE_STATUS.TRAITEE;
  return isRelanceEchue(r.echeance) ? RELANCE_STATUS.ECHUE : RELANCE_STATUS.EN_ATTENTE;
}

export function getApplicableDemarches(adv: Pick<AdvStatus, AdvDemarcheKey>): { key: AdvDemarcheKey; status: string }[] {
  const out: { key: AdvDemarcheKey; status: string }[] = [];
  (Object.keys(DEMARCHE_LABELS) as AdvDemarcheKey[]).forEach(k => {
    const s = adv[k];
    if (s && s !== S.NON_NECESSAIRE) out.push({ key: k, status: s });
  });
  return out;
}

export function isDemarcheFinal(status: string): boolean {
  return FINAL_STATUSES.has(status);
}

/** Colonnes lues pour un dossier ADV (jamais select('*')). */
export const ADV_STATUS_COLUMNS = 'id, project_id, compte_client, garantie_sfac, contrat_client, caution_rg, contrat_st, garantie_paiement_st, dast, commentaire';
export const ADV_CAUTION_COLUMNS = 'id, project_id, nom, statut';
export const ADV_RELANCE_COLUMNS = 'id, project_id, demarche, source_id, type, echeance, statut';
