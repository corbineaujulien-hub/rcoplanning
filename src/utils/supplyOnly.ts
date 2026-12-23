import { BRAND_NAVY } from './colors';
export const SUPPLY_ONLY_LABEL = 'Fourniture seule';
export const SUPPLY_ONLY_COLOR = BRAND_NAVY;
/** Seul libellé pour l'absence de conducteur de travaux. */
export const UNASSIGNED_CONDUCTOR = 'Conducteur à désigner';
export const UNASSIGNED_POSEUR = 'Poseur à désigner';

export interface SupplyOnlyProject {
  supply_only?: boolean | null;
  client_name?: string | null;
  conductor?: string | null;
  design_manager?: string | null;
  subcontractor?: string | null;
}

export function stripPhone(s: string): string {
  return (s || '').split(' – ')[0].split(' - ')[0].trim();
}

export function formatCDTLabel(cdt: string | null | undefined): string {
  return stripPhone(cdt || '');
}

export function getDisplayCDT(p: SupplyOnlyProject): string {
  if (p.supply_only) return p.design_manager?.trim() || p.client_name?.trim() || 'Client non renseigné';
  return stripPhone(p.conductor || '') || UNASSIGNED_CONDUCTOR;
}

export function getDisplayPoseur(p: SupplyOnlyProject): string {
  if (p.supply_only) return SUPPLY_ONLY_LABEL;
  return p.subcontractor || UNASSIGNED_POSEUR;
}

export function getFilterCDT(p: SupplyOnlyProject): string {
  if (p.supply_only) return SUPPLY_ONLY_LABEL;
  return stripPhone(p.conductor || '') || UNASSIGNED_CONDUCTOR;
}

export const UNASSIGNED_CDE = 'CDE à désigner';

export function getDesignManagerFilterKey(p: SupplyOnlyProject): string {
  return p.design_manager?.trim() || UNASSIGNED_CDE;
}

export function matchesDesignManagerFilter(p: SupplyOnlyProject, selected: Set<string>): boolean {
  return selected.size === 0 || selected.has(getDesignManagerFilterKey(p));
}

export function retainAvailableDesignManagers(selected: Set<string>, available: readonly string[]): Set<string> {
  const options = new Set(available);
  const next = new Set([...selected].filter(value => options.has(value)));
  return next.size === selected.size ? selected : next;
}

export function getProjectInfoDisplayCDT(p: { supplyOnly?: boolean; designManager?: string | null; clientName: string; conductor: string }): string {
  return getDisplayCDT({ supply_only: p.supplyOnly, design_manager: p.designManager, client_name: p.clientName, conductor: p.conductor });
}

export interface HeaderProjectInfo {
  supplyOnly?: boolean;
  designManager?: string | null;
  clientName: string;
  conductor: string;
  subcontractor?: string | null;
  contactPhone?: string | null;
}

/**
 * Lignes « Conducteur » et « Poseur » d'un en-tête (écran, PDF, Excel) — fonction unique.
 * Une ligne vaut null quand elle n'est pas affichée. L'Excel hebdomadaire ajoute le téléphone
 * du contact (withContactPhone), conformément au modèle validé.
 */
export function getHeaderLines(
  p: HeaderProjectInfo,
  options: { withContactPhone?: boolean } = {},
): { conducteur: string | null; poseur: string | null } {
  if (p.supplyOnly) return { conducteur: getProjectInfoDisplayCDT(p), poseur: SUPPLY_ONLY_LABEL };
  const phone = options.withContactPhone && p.contactPhone ? ` – ${p.contactPhone}` : '';
  return {
    conducteur: p.conductor ? `${p.conductor}${phone}` : null,
    poseur: p.subcontractor || null,
  };
}
