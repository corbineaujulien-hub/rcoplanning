import { PRODUCT_TYPES } from '@/types/delivery';

const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const CANONICAL = new Map<string, string>(PRODUCT_TYPES.map(t => [key(t), t]));

/**
 * Nettoie un type de produit importé (espaces, casse, accents) pour le rattacher au type officiel
 * et donc à PRODUCT_TYPE_MAPPING. Un type inconnu est conservé tel quel, espaces nettoyés.
 */
export function normalizeProductType(raw: unknown): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return CANONICAL.get(key(cleaned)) ?? cleaned;
}
