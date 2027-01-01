import { type GeoPoint, SALAMIYAH_BOUNDS, SALAMIYAH_CENTER } from '@dari/contracts';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { dariMapStyle } from '../map-style';

/*
 * The city's base map, shared by the guide map and the pin picker. Import it only from modules
 * loaded with next/dynamic: it brings MapLibre and PMTiles, which no other page may download.
 */

const [W, S, E, N] = SALAMIYAH_BOUNDS;
let protocolReady = false;

/** Throws when the device has no WebGL. */
export function createCityMap(container: HTMLElement, at?: { center: GeoPoint; zoom: number }, flat = false): MlMap {
  if (!protocolReady) {
    maplibregl.addProtocol('pmtiles', new Protocol().tile);
    protocolReady = true;
  }
  // Joins and orders Arabic letters; loaded only when the first Arabic label needs it.
  if (maplibregl.getRTLTextPluginStatus() === 'unavailable') void maplibregl.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', true);
  const center = at?.center ?? SALAMIYAH_CENTER;
  const m = new maplibregl.Map({
    container,
    style: dariMapStyle(window.location.origin, 'pmtiles', flat),
    center: [center.lng, center.lat],
    zoom: at?.zoom ?? 13.2,
    minZoom: 10,
    maxZoom: 18.5,
    // A little air around the area the file covers.
    maxBounds: [
      [W - 0.05, S - 0.05],
      [E + 0.05, N + 0.05],
    ],
    maxPitch: 60,
    // Mid-range phones: fewer pixels, no fade work.
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    fadeDuration: 0,
    attributionControl: false,
  });
  m.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: '© OpenStreetMap contributors · © OpenMapTiles' }), 'top-left');
  return m;
}
