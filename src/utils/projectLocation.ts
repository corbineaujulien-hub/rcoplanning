// Appels au service de localisation (position du chantier et distances vers les usines) et lecture des distances.
// Aucun calcul n'est fait dans le navigateur : la fonction serveur « project-location » écrit en base.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from './fetchAll';
import { DISTANCE_COLUMNS, distanceFromRow } from './rowMappers';
import type { FactoryDistance, GeocodeSource } from './location';

export type LocationRequest =
  | { action: 'address'; projectId: string; address: string }
  | { action: 'manual'; projectId: string; latitude: number; longitude: number }
  | { action: 'ensure'; projectId: string };

export interface LocationResponse {
  status: 'located' | 'not_located' | 'geocode_unavailable';
  latitude?: number;
  longitude?: number;
  source?: GeocodeSource;
  /** Date de la nouvelle position ; null si la position n'a pas changé. */
  geocoded_at?: string | null;
  precision?: 'adresse' | 'commune' | null;
  distances_updated?: boolean;
}

/** Délai minimal entre deux appels (le service de distances limite le nombre d'appels par minute). */
const MIN_SPACING_MS = 1600;
let queue: Promise<unknown> = Promise.resolve();

async function invoke(request: LocationRequest): Promise<LocationResponse> {
  const { projectId, ...rest } = request;
  const { data, error } = await supabase.functions.invoke('project-location', { body: { ...rest, project_id: projectId } });
  if (error) {
    const details = error instanceof FunctionsHttpError ? await error.context.text() : error.message;
    throw new Error(details);
  }
  return data as LocationResponse;
}

/** Demande la localisation d'un chantier ; les appels partent un par un, espacés. */
export function requestProjectLocation(request: LocationRequest): Promise<LocationResponse> {
  const run = queue.then(() => invoke(request));
  queue = run.then(() => new Promise(resolve => setTimeout(resolve, MIN_SPACING_MS)), () => undefined);
  return run;
}

/** Distances enregistrées d'un chantier vers les usines. */
export async function fetchProjectDistances(projectId: string): Promise<FactoryDistance[]> {
  const rows = await fetchAllRows('project_factory_distances', DISTANCE_COLUMNS, {
    filter: q => q.eq('project_id', projectId), uniqueColumn: 'factory_code',
  });
  return rows.map(distanceFromRow);
}
