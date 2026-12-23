import { BeamElement, TransportCategory, TRANSPORT_CATEGORIES, Truck } from '@/types/delivery';

/** Produits dont la longueur admise en plateau standard est étendue (seule liste). */
export const EXTENDED_LENGTH_TYPES: readonly string[] = ['Poteau BA', 'Potelet BA'];
/** Longueur supplémentaire admise en plateau standard pour ces produits (13,5 m → 14,5 m). */
export const EXTENDED_LENGTH_BONUS = 1;

/** Structure minimale d'un produit pour calculer une catégorie de transport. */
export interface TransportLoad { weight: number | null; length: number | null; productType: string | null }

/** Catégorie calculée d'un chargement ; les seuils sont lus dans TRANSPORT_CATEGORIES. */
export function getTransportCategory(elements: TransportLoad[]): TransportCategory {
  if (elements.length === 0) return 'standard';
  const totalWeight = elements.reduce((sum, el) => sum + (Number(el.weight) || 0), 0);
  const maxLength = Math.max(...elements.map(el => Number(el.length) || 0));
  const hasExtendedType = elements.some(el => EXTENDED_LENGTH_TYPES.includes(el.productType || ''));
  const { standard, cat1, cat2 } = TRANSPORT_CATEGORIES;
  const standardMaxLength = standard.maxLength + (hasExtendedType ? EXTENDED_LENGTH_BONUS : 0);
  if (maxLength <= standardMaxLength && totalWeight <= standard.maxWeight) return 'standard';
  if (maxLength <= cat1.maxLength && totalWeight <= cat1.maxWeight) return 'cat1';
  if (maxLength <= cat2.maxLength && totalWeight <= cat2.maxWeight) return 'cat2';
  return 'cat3';
}

/** Catégorie d'un camion — fonction unique : la catégorie forcée est prioritaire sur la catégorie calculée. */
export function getEffectiveCategory(
  truck: { forcedCategory?: TransportCategory | null } | null | undefined,
  elements: TransportLoad[],
): TransportCategory {
  return truck?.forcedCategory || getTransportCategory(elements);
}

/** Libellé de la catégorie d'un camion : la catégorie forcée est prioritaire sur la catégorie calculée. */
export function getTruckCategoryLabel(truck: Truck | null | undefined, elements: BeamElement[]): string {
  return TRANSPORT_CATEGORIES[getEffectiveCategory(truck, elements)].label;
}

export function getTruckWeight(elements: BeamElement[]): number {
  return elements.reduce((sum, el) => sum + el.weight, 0);
}

export function getTruckMaxLength(elements: BeamElement[]): number {
  if (elements.length === 0) return 0;
  return Math.max(...elements.map(el => el.length));
}

export function getTruckFactories(elements: BeamElement[]): string[] {
  return [...new Set(elements.map(el => el.factory).filter(Boolean))];
}

export function getTruckZones(elements: BeamElement[]): string[] {
  return [...new Set(elements.map(el => el.zone).filter(Boolean))];
}

export function getProductCountsByType(elements: BeamElement[]): Record<string, number> {
  const counts: Record<string, number> = {};
  elements.forEach(el => {
    counts[el.productType] = (counts[el.productType] || 0) + 1;
  });
  return counts;
}

export function getCategoryColorClass(category: TransportCategory): string {
  switch (category) {
    case 'standard': return 'bg-transport-standard text-transport-standard-foreground';
    case 'cat1': return 'bg-transport-cat1 text-transport-cat1-foreground';
    case 'cat2': return 'bg-transport-cat2 text-transport-cat2-foreground';
    case 'cat3': return 'bg-transport-cat3 text-transport-cat3-foreground';
  }
}

export function getCategoryBorderClass(category: TransportCategory): string {
  switch (category) {
    case 'standard': return 'border-transport-standard';
    case 'cat1': return 'border-transport-cat1';
    case 'cat2': return 'border-transport-cat2';
    case 'cat3': return 'border-transport-cat3';
  }
}

export function isNonStandard(elements: BeamElement[]): boolean {
  return getTransportCategory(elements) !== 'standard';
}

export function isMultiSite(elements: BeamElement[]): boolean {
  return getTruckFactories(elements).length > 1;
}

const FACTORY_COLORS: Record<string, string> = {
  'BRIVE': '#2563eb',
  'BRIVE LA GAILLARDE': '#2563eb',
  'COULOUNIEIX': '#059669',
  'COULOUNIEIX CHAMIERS': '#059669',
  'COULOUNIEIX-CHAMIERS': '#059669',
  'PERIGUEUX': '#d97706',
  'LIMOGES': '#7c3aed',
  'BORDEAUX': '#dc2626',
  'TOULOUSE': '#0891b2',
  'AGEN': '#c026d3',
  'MONTAUBAN': '#ea580c',
  'PAU': '#0d9488',
  'CAHORS': '#b91c1c',
  'BERGERAC': '#4f46e5',
  'DSR': '#0284c7',
  'CSB': '#9333ea',
  'THO': '#15803d',
  'VOR': '#a21caf',
  'TOU': '#0e7490',
  'COU': '#059669',
  'BER': '#4f46e5',
  'VER': '#ca8a04',
  'NER': '#be123c',
  'EDP': '#6d28d9',
  'VGB': '#0f766e',
  'KP1': '#c2410c',
  'A2C': '#1d4ed8',
  'GUIMARD': '#7e22ce',
  'IB': '#b45309',
  'CGM': '#166534',
};

export function getFactoryColor(factory: string): string {
  const key = factory.toUpperCase().trim();
  return FACTORY_COLORS[key] || '#6b7280';
}
