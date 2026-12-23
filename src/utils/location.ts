// Règles de la localisation des chantiers : usines qui livrent, tri du tableau des distances,
// formats des distances et des temps, taille des points de la carte du planning de charge.
// Fonctions pures : aucune ne calcule de position ni de distance (elles sont lues en base).
import { FACTORIES, Factory } from './factories';
import { extractDepartement } from './departement';
import { ceilStable } from './loadPlanningUtils';

export type GeocodeSource = 'auto' | 'manuel';
export const GEOCODE_SOURCE: Record<'AUTO' | 'MANUAL', GeocodeSource> = { AUTO: 'auto', MANUAL: 'manuel' };

/** Libellés du bloc « Localisation » et de la carte du planning de charge. */
export const LOCATION_LABELS = {
  title: 'Localisation',
  notLocated: 'Adresse non localisée',
  placeManually: 'Placer le chantier sur la carte',
  adjust: 'Ajuster la position',
  savePosition: 'Enregistrer la position',
  cancel: 'Annuler',
  recalculate: 'Recalculer',
  adjustHint: 'Déplacez le repère du chantier, ou cliquez sur la carte, puis enregistrez.',
  sourceAuto: "Position calculée d'après l'adresse",
  sourceManual: 'Position ajustée à la main',
  approximate: 'Adresse localisée au centre de la commune : ajustez la position si besoin.',
  durationNote: 'Temps de trajet indicatifs : profil poids lourd, sans trafic.',
  distancesMissing: 'Distances non calculées.',
  distancesOutdated: "Le calcul des distances n'a pas abouti : les valeurs affichées sont les précédentes.",
  serviceUnavailable: 'Service de localisation indisponible : la position est inchangée.',
  showMap: 'Afficher la carte',
  hideMap: 'Masquer la carte',
  franceView: 'France entière',
  mapLoading: 'Chargement de la carte…',
} as const;

/** Vue « France entière » : [sud-ouest, nord-est] en [latitude, longitude]. */
export const FRANCE_BOUNDS: [[number, number], [number, number]] = [[42.3, -4.9], [51.1, 8.4]];

/** Une nouvelle localisation n'est demandée que si l'adresse a réellement changé (espaces en bord ignorés). */
export function hasAddressChanged(previous: string | null | undefined, next: string | null | undefined): boolean {
  return (previous ?? '').trim() !== (next ?? '').trim();
}

export interface FactoryDistance { factoryCode: string; distanceKm: number; durationMin: number; computedAt: string }

export interface FactoryDistanceRow {
  factory: Factory;
  /** null : distance non calculée pour cette usine. */
  distanceKm: number | null;
  durationMin: number | null;
}

/** « 128 km » (arrondi au kilomètre) ; « — » sans valeur. */
export function formatDistanceKm(km: number | null | undefined): string {
  if (km == null || !Number.isFinite(km)) return '—';
  return `${Math.round(km)} km`;
}

/** « 1 h 52 », « 2 h 00 », « 45 min » ; « — » sans valeur. */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')}`;
}

/** Code de l'usine correspondant à un texte saisi (code ou nom, sans tenir compte de la casse) ; null si ce n'est pas une des usines. */
export function factoryCodeOf(value: string | null | undefined): string | null {
  const key = (value || '').trim().toUpperCase();
  if (!key) return null;
  const found = FACTORIES.find(f => f.code === key || f.name.toUpperCase() === key);
  return found ? found.code : null;
}

/** Usines qui livrent un chantier : présentes dans sa base de données ou dans ses transports prévisionnels. */
export function getDeliveringFactoryCodes(
  elementFactories: (string | null | undefined)[],
  forecastUsines: (string | null | undefined)[],
): Set<string> {
  const codes = new Set<string>();
  [...elementFactories, ...forecastUsines].forEach(v => {
    const code = factoryCodeOf(v);
    if (code) codes.add(code);
  });
  return codes;
}

/**
 * Tableau des distances : usines qui livrent d'abord, puis les autres, chaque groupe de la plus proche
 * à la plus éloignée (usines sans distance en dernier, par code). Si aucune usine ne livre encore,
 * toutes les usines sont dans « others ».
 */
export function sortFactoryDistances(
  distances: FactoryDistance[],
  deliveringCodes: Set<string>,
): { delivering: FactoryDistanceRow[]; others: FactoryDistanceRow[] } {
  const byCode = new Map(distances.map(d => [d.factoryCode, d]));
  const rows: FactoryDistanceRow[] = FACTORIES.map(factory => {
    const d = byCode.get(factory.code);
    return { factory, distanceKm: d ? d.distanceKm : null, durationMin: d ? d.durationMin : null };
  });
  const byDistance = (a: FactoryDistanceRow, b: FactoryDistanceRow) => {
    if (a.distanceKm == null && b.distanceKm == null) return a.factory.code.localeCompare(b.factory.code);
    if (a.distanceKm == null) return 1;
    if (b.distanceKm == null) return -1;
    return a.distanceKm - b.distanceKm || a.factory.code.localeCompare(b.factory.code);
  };
  return {
    delivering: rows.filter(r => deliveringCodes.has(r.factory.code)).sort(byDistance),
    others: rows.filter(r => !deliveringCodes.has(r.factory.code)).sort(byDistance),
  };
}

/**
 * Faut-il proposer « Recalculer » ? Oui si une usine n'a pas de distance, ou si les distances
 * sont antérieures à la dernière position du chantier (le calcul a échoué depuis).
 */
export function distancesNeedRefresh(distances: FactoryDistance[], geocodedAt: string | null | undefined): boolean {
  if (distances.length < FACTORIES.length) return true;
  if (!geocodedAt) return false;
  const positionTime = Date.parse(geocodedAt);
  return distances.some(d => Date.parse(d.computedAt) < positionTime);
}

// ---------- Carte du planning de charge ----------

/** Rayon (pixels) du plus petit et du plus gros point. */
export const MIN_POINT_RADIUS = 5;
export const MAX_POINT_RADIUS = 22;
/** Nombre de camions à partir duquel la taille maximale peut être atteinte (évite qu'une carte de petits chantiers n'affiche que de gros points). */
export const POINT_SCALE_FLOOR = 40;

/**
 * Taille d'un point : échelle en racine carrée du nombre de camions (la surface du point suit le nombre
 * de camions), bornée entre la taille minimale et la taille maximale.
 */
export function pointRadius(trucks: number, maxTrucks: number): number {
  const scaleMax = Math.max(maxTrucks, POINT_SCALE_FLOOR);
  const ratio = Math.sqrt(Math.max(0, trucks) / scaleMax);
  const radius = MIN_POINT_RADIUS + (MAX_POINT_RADIUS - MIN_POINT_RADIUS) * ratio;
  return Math.round(Math.min(MAX_POINT_RADIUS, Math.max(MIN_POINT_RADIUS, radius)) * 10) / 10;
}

/**
 * Camions d'un chantier sur la période affichée, réels et prévisionnels : somme des cellules
 * calculées par computeForecast pour les semaines affichées, arrondie comme le total du Gantt.
 */
export function periodTruckCount(cells: Record<string, { count: number } | undefined>, weeks: { key: string }[]): number {
  return ceilStable(weeks.reduce((sum, w) => sum + (cells[w.key]?.count || 0), 0));
}

/** Une ligne du Gantt (déjà filtrée), telle que la carte la reçoit. */
export interface MapSite {
  id: string;
  name: string;
  client: string;
  address: string | null;
  cdt: string;
  poseur: string;
  color: string;
  trucks: number;
  latitude: number | null;
  longitude: number | null;
}

export interface MapPoint extends MapSite { latitude: number; longitude: number; radius: number; departement: string }

/**
 * Points de la carte : exactement les chantiers reçus (ceux du Gantt, tous filtres appliqués).
 * Les chantiers sans position ne sont pas des points : ils sont listés à part.
 */
export function buildMapPoints(sites: MapSite[]): { points: MapPoint[]; unlocated: MapSite[] } {
  const located = sites.filter(s => s.latitude != null && s.longitude != null);
  const maxTrucks = located.reduce((m, s) => Math.max(m, s.trucks), 0);
  return {
    points: located
      .map(s => ({ ...s, latitude: s.latitude as number, longitude: s.longitude as number, radius: pointRadius(s.trucks, maxTrucks), departement: extractDepartement(s.address) }))
      // Les plus gros points sont tracés en premier : un petit chantier reste cliquable au-dessus d'un gros.
      .sort((a, b) => b.radius - a.radius),
    unlocated: sites.filter(s => s.latitude == null || s.longitude == null),
  };
}

/** « 3 chantiers non localisés ». */
export function unlocatedLabel(count: number): string {
  return `${count} chantier${count > 1 ? 's' : ''} non localisé${count > 1 ? 's' : ''}`;
}

/** « 12 camions sur la période ». */
export function trucksLabel(count: number): string {
  return `${count} camion${count > 1 ? 's' : ''} sur la période`;
}
