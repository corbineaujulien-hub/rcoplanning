// Règles de localisation d'une adresse française (fonctions pures, testées par Vitest).
//
// 1. Recherche de l'adresse complète : retenue si le résultat est fiable (score ≥ 0,6) et situé dans le
//    département du code postal saisi.
// 2. Sinon, repli sur le centre de la commune du code postal (position approximative).
// 3. Sinon, l'adresse n'est pas localisée : le chantier se place à la main.

/** Score minimal (0 à 1) de l'API Adresse pour retenir un résultat à l'adresse. */
export const MIN_PRECISE_SCORE = 0.6;
/** Longueur maximale d'une recherche acceptée par l'API Adresse. */
export const MAX_QUERY_LENGTH = 200;

export type GeocodePrecision = 'adresse' | 'commune';

export interface AddressFeature {
  score: number;
  type: string;
  postcode: string;
  label: string;
  latitude: number;
  longitude: number;
}

export interface GeocodeResult { latitude: number; longitude: number; precision: GeocodePrecision; label: string }

/** Texte envoyé à l'API : espaces regroupés, début alphanumérique, 200 caractères au plus ; '' si trop court. */
export function cleanAddressQuery(address: string | null | undefined): string {
  const cleaned = (address || '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim().slice(0, MAX_QUERY_LENGTH).trim();
  return cleaned.length >= 3 ? cleaned : '';
}

/** Dernier groupe de 5 chiffres de l'adresse (code postal), ou null. */
export function lastPostcode(address: string | null | undefined): string | null {
  const groups = (address || '').match(/\b\d{5}\b/g);
  return groups ? groups[groups.length - 1] : null;
}

/** Deux codes postaux du même département (3 chiffres pour l'outre-mer, 2 sinon). */
export function sameDepartment(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const size = a.startsWith('97') || b.startsWith('97') ? 3 : 2;
  return a.slice(0, size) === b.slice(0, size);
}

/** Premier résultat d'une réponse de l'API Adresse, ou null. */
export function firstFeature(json: any): AddressFeature | null {
  const f = json?.features?.[0];
  const coords = f?.geometry?.coordinates;
  if (!f || !Array.isArray(coords) || typeof coords[0] !== 'number' || typeof coords[1] !== 'number') return null;
  return {
    score: Number(f.properties?.score) || 0,
    type: String(f.properties?.type || ''),
    postcode: String(f.properties?.postcode || ''),
    label: String(f.properties?.label || ''),
    longitude: coords[0],
    latitude: coords[1],
  };
}

function toResult(f: AddressFeature, precision: GeocodePrecision): GeocodeResult {
  return { latitude: f.latitude, longitude: f.longitude, precision, label: f.label };
}

/** Étape 1 : le résultat de l'adresse complète est-il retenu ? */
export function acceptPrecise(address: string, feature: AddressFeature | null): GeocodeResult | null {
  if (!feature || feature.score < MIN_PRECISE_SCORE) return null;
  const postcode = lastPostcode(address);
  if (postcode && !sameDepartment(postcode, feature.postcode)) return null;
  return toResult(feature, feature.type === 'municipality' ? 'commune' : 'adresse');
}

/** Étape 2 : recherches de la commune, de la plus précise (code postal + texte qui le suit) au code postal seul. */
export function communeQueries(address: string): string[] {
  const postcode = lastPostcode(address);
  if (!postcode) return [];
  const after = address.slice(address.lastIndexOf(postcode) + postcode.length).replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const queries = after ? [`${postcode} ${after}`.slice(0, 60).trim(), postcode] : [postcode];
  return [...new Set(queries)];
}

/** Étape 2 : une commune n'est retenue que si elle porte exactement le code postal saisi. */
export function acceptCommune(address: string, feature: AddressFeature | null): GeocodeResult | null {
  const postcode = lastPostcode(address);
  if (!feature || !postcode || feature.postcode !== postcode) return null;
  return toResult(feature, 'commune');
}
