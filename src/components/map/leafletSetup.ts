// Réglages communs des cartes (Leaflet). Ce module n'est importé que par les cartes, elles-mêmes
// chargées à la demande : la bibliothèque n'est jamais chargée au démarrage de l'application.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BRAND_NAVY, WHITE } from '@/utils/colors';
import { getFactoryColor } from '@/utils/transportUtils';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
export const MAX_ZOOM = 18;
/** Zoom d'une carte centrée sur un chantier. */
export const SITE_ZOOM = 6;

/** Repère d'une usine : losange à la couleur de l'usine, avec son code. */
export function factoryIcon(code: string, highlighted = false): L.DivIcon {
  const size = highlighted ? 34 : 24;
  const color = getFactoryColor(code);
  return L.divIcon({
    className: 'factory-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;transform:rotate(45deg);background:${color};border:2px solid ${WHITE};border-radius:4px;`
      + `box-shadow:0 0 0 ${highlighted ? 3 : 1}px ${highlighted ? color : 'rgba(0,0,0,.35)'};display:flex;align-items:center;justify-content:center;">`
      + `<span style="transform:rotate(-45deg);color:${WHITE};font:700 ${highlighted ? 11 : 8}px/1 system-ui,sans-serif;letter-spacing:.2px;">${code}</span></div>`,
  });
}

/** Repère du chantier : épingle bleu marine. */
export function siteIcon(): L.DivIcon {
  return L.divIcon({
    className: 'site-marker',
    iconSize: [28, 38],
    iconAnchor: [14, 38],
    html: `<svg width="28" height="38" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg">`
      + `<path d="M14 1C6.8 1 1 6.8 1 14c0 9.5 13 23 13 23s13-13.5 13-23C27 6.8 21.200 1 14 1z" fill="${BRAND_NAVY}" stroke="${WHITE}" stroke-width="2"/>`
      + `<circle cx="14" cy="14" r="5" fill="${WHITE}"/></svg>`,
  });
}
