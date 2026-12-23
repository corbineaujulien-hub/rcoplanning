import { useMemo } from 'react';
import { Marker, Tooltip } from 'react-leaflet';
import { FACTORIES } from '@/utils/factories';
import { factoryIcon } from './leafletSetup';

/** Les usines, toujours affichées ; l'usine survolée dans le tableau est mise en évidence. */
export default function FactoryMarkers({ highlightedCode = null }: { highlightedCode?: string | null }) {
  const icons = useMemo(() => new Map(FACTORIES.map(f => [f.code, { normal: factoryIcon(f.code), highlighted: factoryIcon(f.code, true) }])), []);
  return (
    <>
      {FACTORIES.map(f => {
        const highlighted = highlightedCode === f.code;
        return (
          <Marker
            key={f.code}
            position={[f.latitude, f.longitude]}
            icon={highlighted ? icons.get(f.code)!.highlighted : icons.get(f.code)!.normal}
            zIndexOffset={highlighted ? 1000 : 0}
            title={f.code}
          >
            <Tooltip direction="top" offset={[0, -12]}>
              <div className="text-xs"><span className="font-semibold">{f.code}</span> — {f.name}</div>
            </Tooltip>
          </Marker>
        );
      })}
    </>
  );
}
