import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { FRANCE_BOUNDS } from '@/utils/location';
import FactoryMarkers from './FactoryMarkers';
import KeepSized from './KeepSized';
import { MAX_ZOOM, SITE_ZOOM, TILE_ATTRIBUTION, TILE_URL, siteIcon } from './leafletSetup';

export interface LatLng { latitude: number; longitude: number }

interface Props {
  /** Position enregistrée du chantier (null : non localisé). */
  position: LatLng | null;
  /** Position en cours d'ajustement (mode « Ajuster la position ») ; null hors ajustement. */
  draft: LatLng | null;
  adjusting: boolean;
  onDraftChange: (p: LatLng) => void;
  highlightedFactory: string | null;
}

/** Recentre la carte quand la position enregistrée change. */
function Recenter({ position }: { position: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.setView([position.latitude, position.longitude], Math.max(map.getZoom(), SITE_ZOOM));
    else map.fitBounds(FRANCE_BOUNDS);
  }, [map, position?.latitude, position?.longitude]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** En ajustement, un clic sur la carte déplace le repère du chantier. */
function ClickToPlace({ enabled, onPlace }: { enabled: boolean; onPlace: (p: LatLng) => void }) {
  useMapEvents({ click: e => { if (enabled) onPlace({ latitude: e.latlng.lat, longitude: e.latlng.lng }); } });
  return null;
}

/** Carte d'un chantier : son repère (déplaçable en ajustement) et les usines. */
export default function ProjectLocationMap({ position, draft, adjusting, onDraftChange, highlightedFactory }: Props) {
  const icon = useMemo(() => siteIcon(), []);
  const shown = adjusting ? draft : position;
  return (
    <MapContainer
      bounds={FRANCE_BOUNDS}
      maxZoom={MAX_ZOOM}
      scrollWheelZoom
      className={`h-full w-full ${adjusting ? 'cursor-crosshair' : ''}`}
      style={{ isolation: 'isolate' }}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={MAX_ZOOM} />
      <KeepSized />
      <Recenter position={position} />
      <ClickToPlace enabled={adjusting} onPlace={onDraftChange} />
      <FactoryMarkers highlightedCode={highlightedFactory} />
      {shown && (
        <Marker
          position={[shown.latitude, shown.longitude]}
          icon={icon}
          draggable={adjusting}
          zIndexOffset={2000}
          title="Chantier"
          eventHandlers={{
            dragend: e => {
              const p = e.target.getLatLng();
              onDraftChange({ latitude: p.lat, longitude: p.lng });
            },
          }}
        />
      )}
    </MapContainer>
  );
}
