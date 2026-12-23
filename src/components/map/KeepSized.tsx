import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

/** Signale à la carte les changements de taille de son cadre (sinon elle garde sa taille de départ). */
export default function KeepSized() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}
