import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { Button } from '@/components/ui/button';
import { FRANCE_BOUNDS, LOCATION_LABELS, MapPoint, trucksLabel } from '@/utils/location';
import { WHITE } from '@/utils/colors';
import FactoryMarkers from './FactoryMarkers';
import KeepSized from './KeepSized';
import { MAX_ZOOM, TILE_ATTRIBUTION, TILE_URL } from './leafletSetup';

interface Props {
  points: MapPoint[];
  onSelect: (projectId: string) => void;
}

function fitTo(map: ReturnType<typeof useMap>, points: MapPoint[]) {
  if (points.length === 0) { map.fitBounds(FRANCE_BOUNDS); return; }
  map.fitBounds(points.map(p => [p.latitude, p.longitude] as [number, number]), { padding: [40, 40], maxZoom: 10 });
}

/** Cadrage automatique sur les points visibles, à chaque changement de l'ensemble des points. */
function AutoFit({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const signature = useMemo(() => points.map(p => p.id).sort().join(','), [points]);
  useEffect(() => { fitTo(map, points); }, [map, signature]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function FranceButton() {
  const map = useMap();
  return (
    <div className="absolute top-2 right-2 z-[1000]">
      <Button size="sm" variant="secondary" className="h-8 shadow" onClick={() => map.fitBounds(FRANCE_BOUNDS)}>
        {LOCATION_LABELS.franceView}
      </Button>
    </div>
  );
}

/** Carte de tous les chantiers du Gantt : un point par chantier localisé, et les usines. */
export default function SitesMap({ points, onSelect }: Props) {
  return (
    <MapContainer bounds={FRANCE_BOUNDS} maxZoom={MAX_ZOOM} scrollWheelZoom className="h-full w-full" style={{ isolation: 'isolate' }}>
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={MAX_ZOOM} />
      <KeepSized />
      <AutoFit points={points} />
      <FranceButton />
      <FactoryMarkers />
      {points.map(p => (
        <CircleMarker
          key={p.id}
          center={[p.latitude, p.longitude]}
          radius={p.radius}
          className="site-point"
          pathOptions={{ color: WHITE, weight: 1.5, fillColor: p.color, fillOpacity: 0.85 }}
          eventHandlers={{ click: () => onSelect(p.id) }}
        >
          <Tooltip direction="top" offset={[0, -p.radius]}>
            <div className="text-xs leading-snug">
              <div className="font-semibold">{p.name}</div>
              {p.client && <div>{p.client}</div>}
              {p.departement && <div>dépt. {p.departement}</div>}
              <div>CDT/CDE : {p.cdt}</div>
              <div>Poseur : {p.poseur}</div>
              <div className="font-medium">{trucksLabel(p.trucks)}</div>
            </div>
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
