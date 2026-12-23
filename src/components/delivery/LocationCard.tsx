import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, Move, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useDelivery } from '@/context/DeliveryContext';
import {
  FactoryDistance, FactoryDistanceRow, GEOCODE_SOURCE, LOCATION_LABELS,
  distancesNeedRefresh, formatDistanceKm, formatDuration, getDeliveringFactoryCodes, sortFactoryDistances,
} from '@/utils/location';
import { fetchProjectDistances, LocationRequest } from '@/utils/projectLocation';
import { getFactoryColor } from '@/utils/transportUtils';
import type { LatLng } from '@/components/map/ProjectLocationMap';

// La carte (et sa bibliothèque) n'est chargée qu'à l'affichage de ce bloc.
const ProjectLocationMap = lazy(() => import('@/components/map/ProjectLocationMap'));

/** Centre de la France : point de départ du repère d'un chantier non localisé que l'on place à la main. */
const DEFAULT_DRAFT: LatLng = { latitude: 46.6, longitude: 2.4 };

/** Bloc « Localisation » : carte du chantier et des usines, tableau des distances. */
export default function LocationCard() {
  const { projectId, projectInfo, elements, locate, locating } = useDelivery();
  const [distances, setDistances] = useState<FactoryDistance[]>([]);
  const [distancesLoaded, setDistancesLoaded] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [draft, setDraft] = useState<LatLng | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  const { latitude, longitude, geocodeSource, geocodedAt } = projectInfo;
  const position = useMemo<LatLng | null>(
    () => (latitude != null && longitude != null ? { latitude, longitude } : null),
    [latitude, longitude],
  );

  const loadDistances = useCallback(async () => {
    try {
      setDistances(await fetchProjectDistances(projectId));
    } catch { /* les valeurs affichées sont gardées */ }
    setDistancesLoaded(true);
  }, [projectId]);

  // Relues à l'ouverture et à chaque nouvelle position (la fonction serveur écrit les distances avant la position).
  useEffect(() => { void loadDistances(); }, [loadDistances, latitude, longitude, geocodedAt]);

  const delivering = useMemo(
    () => getDeliveringFactoryCodes(elements.map(e => e.factory), (projectInfo.forecastedTransports || []).map(t => t.usine)),
    [elements, projectInfo.forecastedTransports],
  );
  const table = useMemo(() => sortFactoryDistances(distances, delivering), [distances, delivering]);
  const needsRefresh = !!position && distancesLoaded && distancesNeedRefresh(distances, geocodedAt);
  const working = locating;

  const run = async (request: LocationRequest) => {
    const res = await locate(request);
    await loadDistances();
    return res;
  };

  const startAdjust = () => { setDraft(position ?? DEFAULT_DRAFT); setAdjusting(true); };
  const cancelAdjust = () => { setAdjusting(false); setDraft(null); };
  const saveAdjust = async () => {
    if (!draft) return;
    const res = await run({ action: 'manual', projectId, latitude: draft.latitude, longitude: draft.longitude });
    if (res?.status === 'located') cancelAdjust();
  };

  const renderRow = (row: FactoryDistanceRow, bold: boolean) => (
    <tr
      key={row.factory.code}
      className={`border-b last:border-0 cursor-default ${hovered === row.factory.code ? 'bg-accent/10' : ''} ${bold ? 'font-semibold' : ''}`}
      onMouseEnter={() => setHovered(row.factory.code)}
      onMouseLeave={() => setHovered(null)}
      title={row.factory.name}
    >
      <td className="p-1.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[2px]" style={{ background: getFactoryColor(row.factory.code) }} />
          {row.factory.code}
        </span>
      </td>
      <td className="p-1.5 text-right tabular-nums">{formatDistanceKm(row.distanceKm)}</td>
      <td className="p-1.5 text-right tabular-nums">{formatDuration(row.durationMin)}</td>
    </tr>
  );

  return (
    <Card data-testid="location-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-accent" />
          {LOCATION_LABELS.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="h-80 w-full overflow-hidden rounded-md border bg-muted/30">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-muted-foreground">{LOCATION_LABELS.mapLoading}</div>}>
            <ProjectLocationMap
              position={position}
              draft={draft}
              adjusting={adjusting}
              onDraftChange={setDraft}
              highlightedFactory={hovered}
            />
          </Suspense>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground mr-auto" data-testid="location-status">
            {adjusting ? LOCATION_LABELS.adjustHint
              : working ? 'Localisation en cours…'
              : !position ? LOCATION_LABELS.notLocated
              : geocodeSource === GEOCODE_SOURCE.MANUAL ? LOCATION_LABELS.sourceManual : LOCATION_LABELS.sourceAuto}
          </p>
          {adjusting ? (
            <>
              <Button size="sm" onClick={saveAdjust} disabled={working}>{LOCATION_LABELS.savePosition}</Button>
              <Button size="sm" variant="outline" onClick={cancelAdjust} disabled={working}>{LOCATION_LABELS.cancel}</Button>
            </>
          ) : (
            <>
              {needsRefresh && (
                <Button size="sm" variant="outline" onClick={() => run({ action: 'ensure', projectId })} disabled={working}>
                  <RefreshCw className="h-4 w-4 mr-1" /> {LOCATION_LABELS.recalculate}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={startAdjust} disabled={working}>
                <Move className="h-4 w-4 mr-1" /> {position ? LOCATION_LABELS.adjust : LOCATION_LABELS.placeManually}
              </Button>
            </>
          )}
        </div>

        {position && (
          <>
            {needsRefresh && distances.length === 0 && (
              <p className="text-xs text-muted-foreground italic">{LOCATION_LABELS.distancesMissing}</p>
            )}
            <table className="w-full text-xs border-collapse" data-testid="distances-table">
              <thead>
                <tr className="border-b">
                  <th className="p-1.5 text-left font-medium">Usine</th>
                  <th className="p-1.5 text-right font-medium">Distance</th>
                  <th className="p-1.5 text-right font-medium">Temps de trajet</th>
                </tr>
              </thead>
              <tbody data-testid="delivering-factories">
                {table.delivering.map(r => renderRow(r, true))}
              </tbody>
              <tbody data-testid="other-factories" className={table.delivering.length > 0 ? 'border-t-2 border-foreground/40' : ''}>
                {table.others.map(r => renderRow(r, false))}
              </tbody>
            </table>
            <p className="text-[11px] text-muted-foreground italic">{LOCATION_LABELS.durationNote}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
