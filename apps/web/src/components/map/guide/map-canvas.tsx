'use client';

import { type GeoPoint, SALAMIYAH_BOUNDS, SALAMIYAH_CENTER } from '@dari/contracts';
import maplibregl, { type GeoJSONSource, type Map as MlMap, type MapGeoJSONFeature } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { useEffect, useRef } from 'react';
import type { GuideLayer, GuidePin } from '@/lib/map-pins';
import { dariMapStyle } from '../map-style';
import { glyphPath } from './glyphs';

/*
 * The only module that imports MapLibre and PMTiles. city-guide.tsx loads it with next/dynamic,
 * so no other page downloads the map library.
 */

const [W, S, E, N] = SALAMIYAH_BOUNDS;
const SOURCE = 'pins';
/** Past this, a slow connection gets the list instead of a spinner. */
const LOAD_TIMEOUT_MS = 25_000;
let protocolReady = false;

/** A round pin with the layer's colour and glyph, drawn once per layer. */
function pinImage(layer: GuideLayer): ImageData | null {
  const px = 72;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.beginPath();
  c.arc(px / 2, px / 2, px / 2 - 3, 0, Math.PI * 2);
  c.fillStyle = layer.color;
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = '#fff';
  c.stroke();
  c.translate(px / 2 - 18, px / 2 - 18);
  c.scale(1.5, 1.5);
  c.lineWidth = 2.2;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D(glyphPath(layer.icon)));
  return c.getImageData(0, 0, px, px);
}

const imageId = (layer: string) => `pin-${layer}`;

function addImages(m: MlMap, layers: GuideLayer[]) {
  for (const l of layers) {
    if (m.hasImage(imageId(l.id))) continue;
    const img = pinImage(l);
    if (img) m.addImage(imageId(l.id), img, { pixelRatio: 2 });
  }
}

const ROUTE = 'route';
const stopImage = (p: GuidePin) => `stop-${p.stop}${p.isAd ? '-ad' : ''}`;

/** A numbered disc per stop: one image each, so a covered disc never shows its number through. */
function addStopImages(m: MlMap, stops: GuidePin[]) {
  for (const p of stops) {
    if (m.hasImage(stopImage(p))) continue;
    const px = 68;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const c = canvas.getContext('2d');
    if (!c) return;
    c.beginPath();
    c.arc(px / 2, px / 2, px / 2 - 4, 0, Math.PI * 2);
    c.fillStyle = p.isAd ? '#EBD596' : '#0B1424';
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = p.isAd ? '#0B1424' : '#EBD596';
    c.stroke();
    c.fillStyle = p.isAd ? '#0B1424' : '#EBD596';
    c.font = 'bold 32px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(p.stop), px / 2, px / 2 + 2);
    m.addImage(stopImage(p), c.getImageData(0, 0, px, px), { pixelRatio: 2 });
  }
}

/** The stops and the line that joins them in order. Straight: it shows the order, not the streets. */
const routeGeoJson = (stops: GuidePin[]): Parameters<GeoJSONSource['setData']>[0] => ({
  type: 'FeatureCollection',
  features: [
    ...(stops.length > 1 ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: stops.map((p) => [p.lng, p.lat]) }, properties: {} }] : []),
    ...stops.map((p) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] }, properties: { id: p.id, title: p.isAd ? `${p.title} · إعلان` : p.title, image: stopImage(p), n: p.stop } })),
  ],
});

/** Draws either the pins or, on a route, only its stops. */
function draw(m: MlMap, pins: GuidePin[], isRoute: boolean) {
  if (isRoute) addStopImages(m, pins);
  (m.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(toGeoJson(isRoute ? [] : pins));
  (m.getSource(ROUTE) as GeoJSONSource | undefined)?.setData(routeGeoJson(isRoute ? pins : []));
}

const toGeoJson = (pins: GuidePin[]): Parameters<GeoJSONSource['setData']>[0] => ({
  type: 'FeatureCollection',
  features: pins.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { id: p.id, title: p.title, image: imageId(p.layer) } })),
});

export interface MapCanvasProps {
  layers: GuideLayer[];
  pins: GuidePin[];
  /** `pins` are the ordered stops of a route. */
  isRoute: boolean;
  selected: GuidePin | null;
  me: GeoPoint | null;
  onSelect(id: string | null): void;
  onReady(): void;
  /** No WebGL, or the base map could not be read. */
  onFail(): void;
}

export default function MapCanvas({ layers, pins, isRoute, selected, me, onSelect, onReady, onFail }: MapCanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const loaded = useRef(false);
  const latest = useRef({ layers, pins, isRoute, onSelect, onReady, onFail });
  useEffect(() => {
    latest.current = { layers, pins, isRoute, onSelect, onReady, onFail };
  });

  useEffect(() => {
    if (!box.current) return;
    if (!protocolReady) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile);
      protocolReady = true;
    }
    // Joins and orders Arabic letters; loaded only when the first Arabic label needs it.
    if (maplibregl.getRTLTextPluginStatus() === 'unavailable') void maplibregl.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', true);

    let m: MlMap;
    try {
      m = new maplibregl.Map({
        container: box.current,
        style: dariMapStyle(window.location.origin, 'pmtiles'),
        center: [SALAMIYAH_CENTER.lng, SALAMIYAH_CENTER.lat],
        zoom: 13.2,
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
    } catch {
      latest.current.onFail();
      return;
    }
    map.current = m;
    m.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: '© OpenStreetMap contributors · © OpenMapTiles' }), 'top-left');
    // MapLibre reports «load» even when the base map file could not be read, so track that apart.
    let baseReady = false;
    const giveUp = () => {
      if (!baseReady || !loaded.current) latest.current.onFail();
    };
    m.on('sourcedata', (e) => {
      if (e.sourceId === 'omt' && (e.sourceDataType === 'metadata' || e.tile)) baseReady = true;
    });
    const timer = setTimeout(giveUp, LOAD_TIMEOUT_MS);
    m.on('error', (e) => {
      // One missing tile or glyph is cosmetic; failing to open the base map file is not.
      if ((e as unknown as { sourceId?: string }).sourceId === 'omt' && !baseReady) giveUp();
    });
    m.on('load', () => {
      clearTimeout(timer);
      if (!baseReady) return giveUp();
      loaded.current = true;
      const now = latest.current;
      addImages(m, now.layers);
      m.addSource(SOURCE, { type: 'geojson', data: toGeoJson([]), cluster: true, clusterRadius: 46, clusterMaxZoom: 15 });
      m.addLayer({
        id: 'clusters',
        type: 'circle',
        source: SOURCE,
        filter: ['has', 'point_count'],
        paint: { 'circle-color': '#0B1424', 'circle-stroke-color': '#EBD596', 'circle-stroke-width': 3, 'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 50, 28] },
      });
      m.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: SOURCE,
        filter: ['has', 'point_count'],
        layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true },
        paint: { 'text-color': '#EBD596' },
      });
      m.addLayer({
        id: 'pins',
        type: 'symbol',
        source: SOURCE,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['get', 'image'],
          'icon-allow-overlap': true,
          'text-field': ['step', ['zoom'], '', 15, ['get', 'title']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1.7],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
        },
        paint: { 'text-color': '#0B1424', 'text-halo-color': '#F6F0E0', 'text-halo-width': 2 },
      });
      m.addSource(ROUTE, { type: 'geojson', data: routeGeoJson([]) });
      m.addLayer({
        id: 'route-line',
        type: 'line',
        source: ROUTE,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#8A6A24', 'line-width': 4, 'line-dasharray': [1, 2] },
      });
      m.addLayer({
        id: 'route-stops',
        type: 'symbol',
        source: ROUTE,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'icon-image': ['get', 'image'],
          'icon-allow-overlap': true,
          // The first stop on top where discs meet.
          'symbol-sort-key': ['-', 0, ['get', 'n']],
        },
      });
      // Names apart from the discs: where there is room for one name only, it is the top disc's.
      m.addLayer({
        id: 'route-names',
        type: 'symbol',
        source: ROUTE,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'symbol-sort-key': ['get', 'n'],
          'text-field': ['get', 'title'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1.6],
          'text-anchor': 'top',
          'text-max-width': 9,
        },
        paint: { 'text-color': '#0B1424', 'text-halo-color': '#F6F0E0', 'text-halo-width': 2 },
      });
      draw(m, now.pins, now.isRoute);
      latest.current.onReady();
    });
    m.on('click', (e) => {
      if (!loaded.current) return;
      // Finger-sized target around the tap.
      const area: [[number, number], [number, number]] = [
        [e.point.x - 8, e.point.y - 8],
        [e.point.x + 8, e.point.y + 8],
      ];
      const hit: MapGeoJSONFeature | undefined = m.queryRenderedFeatures(area, { layers: ['route-stops', 'pins', 'clusters'] })[0];
      if (!hit) return latest.current.onSelect(null);
      if (hit.layer.id !== 'clusters') return latest.current.onSelect(String(hit.properties.id));
      const center = (hit.geometry as unknown as { coordinates: [number, number] }).coordinates;
      void (m.getSource(SOURCE) as GeoJSONSource).getClusterExpansionZoom(Number(hit.properties.cluster_id)).then((zoom) => m.easeTo({ center, zoom: zoom + 0.2 }));
    });
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(box.current);
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      loaded.current = false;
      map.current = null;
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (!map.current || !loaded.current) return;
    addImages(map.current, layers);
    draw(map.current, pins, isRoute);
  }, [layers, pins, isRoute]);

  // A route opens with all its stops in view.
  useEffect(() => {
    const stops = latest.current.pins;
    if (!map.current || !isRoute || !stops.length) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const p of stops) bounds.extend([p.lng, p.lat]);
    map.current.fitBounds(bounds, { padding: { top: 110, bottom: 90, left: 45, right: 45 }, maxZoom: 16, duration: 0 });
  }, [isRoute]);

  const selectedId = selected?.id;
  useEffect(() => {
    if (!map.current || !selected) return;
    // The card covers the bottom, so keep the pin in the upper part.
    map.current.easeTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.current.getZoom(), 16), offset: [0, -70], duration: 600 });
    // Move only when another pin is chosen, not on every data refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (!map.current || !me) return;
    const dot = document.createElement('div');
    dot.setAttribute('aria-label', 'موقعك');
    dot.style.cssText = 'width:18px;height:18px;border-radius:50%;background:#2F6BFF;border:3px solid #fff;box-shadow:0 0 0 8px rgba(47,107,255,.2)';
    const marker = new maplibregl.Marker({ element: dot }).setLngLat([me.lng, me.lat]).addTo(map.current);
    const inside = me.lng > W && me.lng < E && me.lat > S && me.lat < N;
    if (inside) map.current.easeTo({ center: [me.lng, me.lat], zoom: Math.max(map.current.getZoom(), 14.5), offset: [0, -60], duration: 600 });
    return () => void marker.remove();
  }, [me]);

  // Inline position: maplibre-gl.css sets `.maplibregl-map { position: relative }`.
  return <div ref={box} dir="ltr" style={{ position: 'absolute', inset: 0 }} role="region" aria-label="خريطة سلمية التفاعلية" />;
}
