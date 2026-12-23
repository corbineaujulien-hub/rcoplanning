// Couleurs de la charte RECTOR utilisées dans les écrans et les exports (PDF et Excel).

export const BRAND_NAVY = '#1e3a5f';
export const BRAND_LIGHT_BLUE = '#dbeafe';
export const STATUS_GREEN = '#16a34a';
export const STATUS_ORANGE = '#f97316';
export const STATUS_RED = '#dc2626';
export const WHITE = '#ffffff';

/** Couleur au format des feuilles Excel : « 1E3A5F ». */
export function excelColor(hex: string): string {
  return hex.replace('#', '').toUpperCase();
}

/** Couleur au format des PDF : [rouge, vert, bleu]. */
export function rgbColor(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length !== 6) return [128, 128, 128];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
