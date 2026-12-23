// Localisation d'un chantier et distances routières vers les usines.
//  - « address » : localise l'adresse fournie (API Adresse de l'État), puis calcule les distances ;
//  - « manual »  : enregistre la position placée à la main, puis calcule les distances ;
//  - « ensure »  : garde la position existante (ou localise l'adresse enregistrée si le chantier n'en a pas),
//                  puis calcule les distances (rattrapage, réimportation, bouton « Recalculer »).
// Distances : OpenRouteService, profil poids lourd, un seul appel « matrix » pour toutes les usines.
// La clé OpenRouteService reste côté serveur. En cas d'échec du service, les anciennes distances sont gardées.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { FACTORIES } from './factories.ts';
import { acceptCommune, acceptPrecise, cleanAddressQuery, communeQueries, firstFeature, GeocodeResult } from './geocode.ts';

const GEOCODE_URL = 'https://data.geopf.fr/geocodage/search';
// Adresse du service depuis novembre 2026 (api.openrouteservice.org a été retiré au profit de api.heigit.org).
const MATRIX_URL = 'https://api.heigit.org/openrouteservice/v2/matrix/driving-hgv';
/** Distances (mètres) des points voisins essayés quand aucun itinéraire n'atteint le chantier. */
const NEARBY_RINGS_M = [400, 1000, 2500];
const TIMEOUT_MS = 20_000;

const BodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('address'), project_id: z.string().uuid(), address: z.string().max(1000) }),
  z.object({ action: z.literal('manual'), project_id: z.string().uuid(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  z.object({ action: z.literal('ensure'), project_id: z.string().uuid() }),
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

async function searchAddress(params: Record<string, string>) {
  const url = `${GEOCODE_URL}?${new URLSearchParams({ ...params, limit: '1' })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  // 400 : recherche refusée par le service (texte inexploitable) = aucun résultat.
  if (res.status === 400) { await res.text(); return null; }
  if (!res.ok) throw new Error(`API Adresse [${res.status}]: ${(await res.text()).slice(0, 500)}`);
  return firstFeature(await res.json());
}

/** Localise une adresse ; null si elle n'est pas trouvée ou trop imprécise. Lève une erreur si le service ne répond pas. */
async function geocode(address: string): Promise<GeocodeResult | null> {
  const query = cleanAddressQuery(address);
  if (!query) return null;
  const precise = acceptPrecise(address, await searchAddress({ q: query }));
  if (precise) return precise;
  for (const q of communeQueries(address)) {
    const commune = acceptCommune(address, await searchAddress({ q, type: 'municipality' }));
    if (commune) return commune;
  }
  return null;
}

interface DistanceRow { project_id: string; factory_code: string; distance_km: number; duration_min: number; computed_at: string }

/** Appel « matrix » : distances (km) et durées (secondes) de chaque usine (ligne) vers chaque point donné (colonne). */
async function fetchMatrix(key: string, points: { latitude: number; longitude: number }[]) {
  const res = await fetch(MATRIX_URL, {
    method: 'POST',
    headers: { Authorization: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locations: [...points.map(p => [p.longitude, p.latitude]), ...FACTORIES.map(f => [f.longitude, f.latitude])],
      sources: FACTORIES.map((_, i) => points.length + i),
      destinations: points.map((_, i) => i),
      metrics: ['distance', 'duration'],
      units: 'km',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenRouteService [${res.status}]: ${(await res.text()).slice(0, 500)}`);
  return await res.json();
}

/** Points voisins du chantier (nord, est, sud, ouest), du plus proche au plus éloigné. */
function nearbyPoints(latitude: number, longitude: number): { latitude: number; longitude: number }[] {
  const points: { latitude: number; longitude: number }[] = [];
  for (const meters of NEARBY_RINGS_M) {
    const dLat = meters / 111_320;
    const dLon = meters / (111_320 * Math.cos(latitude * Math.PI / 180));
    points.push(
      { latitude: latitude + dLat, longitude }, { latitude, longitude: longitude + dLon },
      { latitude: latitude - dLat, longitude }, { latitude, longitude: longitude - dLon },
    );
  }
  return points;
}

/**
 * Distances usine → chantier (km) et temps de trajet (minutes) : un seul appel pour toutes les usines.
 * Si aucun itinéraire poids lourd n'atteint le chantier (site fermé, voie privée, terrain nu), un second
 * appel cherche l'itinéraire vers le point voisin le plus proche qui en a un (2,5 km au plus) ;
 * la position enregistrée du chantier ne change pas.
 */
async function computeDistances(projectId: string, latitude: number, longitude: number, computedAt: string): Promise<{ rows: DistanceRow[]; missing: string[] }> {
  const key = Deno.env.get('OPENROUTESERVICE_API_KEY');
  if (!key) throw new Error('OPENROUTESERVICE_API_KEY is not configured');
  const hasRoute = (d: any, col: number) => FACTORIES.some((_, i) => typeof d?.distances?.[i]?.[col] === 'number');
  let data = await fetchMatrix(key, [{ latitude, longitude }]);
  let column = 0;
  if (!hasRoute(data, 0)) {
    const candidates = nearbyPoints(latitude, longitude);
    data = await fetchMatrix(key, candidates);
    column = candidates.findIndex((_, j) => hasRoute(data, j));
    if (column < 0) throw new Error('OpenRouteService: aucun itinéraire trouvé');
  }
  const rows: DistanceRow[] = [];
  const missing: string[] = [];
  FACTORIES.forEach((f, i) => {
    const km = data?.distances?.[i]?.[column];
    const seconds = data?.durations?.[i]?.[column];
    if (typeof km !== 'number' || typeof seconds !== 'number') { missing.push(f.code); return; }
    rows.push({ project_id: projectId, factory_code: f.code, distance_km: Math.round(km * 10) / 10, duration_min: Math.round(seconds / 60), computed_at: computedAt });
  });
  return { rows, missing };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    // Réservé aux utilisateurs connectés de l'application.
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: claims, error: claimsError } = await admin.auth.getClaims(authHeader.slice(7));
    if (claimsError || !claims?.claims?.sub || claims.claims.role !== 'authenticated') return json({ error: 'Unauthorized' }, 401);

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    const { data: project, error: projectError } = await admin.from('projects')
      .select('id, site_address, latitude, longitude, geocode_source').eq('id', body.project_id).maybeSingle();
    if (projectError) throw projectError;
    if (!project) return json({ error: 'Chantier introuvable' }, 404);

    const now = new Date().toISOString();
    let position: { latitude: number; longitude: number; source: 'auto' | 'manuel' } | null = null;
    let precision: string | null = null;
    let positionChanged = false;

    if (body.action === 'manual') {
      position = { latitude: body.latitude, longitude: body.longitude, source: 'manuel' };
      positionChanged = true;
    } else if (body.action === 'ensure' && project.latitude != null && project.longitude != null) {
      position = { latitude: project.latitude, longitude: project.longitude, source: project.geocode_source === 'manuel' ? 'manuel' : 'auto' };
    } else {
      const address = body.action === 'address' ? body.address : (project.site_address || '');
      let found: GeocodeResult | null;
      try {
        found = await geocode(address);
      } catch (err) {
        // Service de localisation indisponible : rien n'est modifié.
        console.error('geocode failed:', err);
        return json({ status: 'geocode_unavailable' });
      }
      positionChanged = true;
      if (found) {
        position = { latitude: found.latitude, longitude: found.longitude, source: 'auto' };
        precision = found.precision;
      }
    }

    if (!position) {
      // Adresse non localisée : l'ancienne position ne correspond plus à l'adresse, elle est effacée avec ses distances.
      const { error: delError } = await admin.from('project_factory_distances').delete().eq('project_id', project.id);
      if (delError) throw delError;
      const { error: upError } = await admin.from('projects')
        .update({ latitude: null, longitude: null, geocode_source: null, geocoded_at: now }).eq('id', project.id);
      if (upError) throw upError;
      return json({ status: 'not_located' });
    }

    // Distances d'abord, position ensuite : quand la nouvelle position est diffusée, ses distances existent déjà.
    let distancesUpdated = false;
    try {
      const { rows, missing } = await computeDistances(project.id, position.latitude, position.longitude, now);
      const { error: upsertError } = await admin.from('project_factory_distances').upsert(rows, { onConflict: 'project_id,factory_code' });
      if (upsertError) throw upsertError;
      if (missing.length > 0) {
        const { error: missError } = await admin.from('project_factory_distances').delete().eq('project_id', project.id).in('factory_code', missing);
        if (missError) throw missError;
      }
      distancesUpdated = true;
    } catch (err) {
      // Échec du calcul : les anciennes distances sont gardées, l'application propose « Recalculer ».
      console.error('distances failed:', err);
    }

    if (positionChanged) {
      const { error: upError } = await admin.from('projects')
        .update({ latitude: position.latitude, longitude: position.longitude, geocode_source: position.source, geocoded_at: now }).eq('id', project.id);
      if (upError) throw upError;
    }

    return json({
      status: 'located', latitude: position.latitude, longitude: position.longitude, source: position.source,
      geocoded_at: positionChanged ? now : null, precision, distances_updated: distancesUpdated,
    });
  } catch (err) {
    console.error('project-location error:', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inconnue' }, 500);
  }
});
