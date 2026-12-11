#!/usr/bin/env python3
"""
Downloads the offline base map for a city once, so the map never depends on an external
tile server at runtime (some hosts are unreachable or slow from Syria).

  python3 scripts/fetch-map-assets.py            # Salamiyah (default)

Writes apps/web/public/map/tiles/{z}/{x}/{y}.pbf (OpenMapTiles schema, OpenFreeMap / OSM data)
and the Noto Sans glyph ranges the Dari style uses (Latin + Arabic) to apps/web/public/map/fonts.
Data © OpenStreetMap contributors (ODbL) — keep the attribution in the map.
"""
import gzip, math, os, sys, urllib.parse, urllib.request, json, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'apps', 'web', 'public', 'map')
TILEJSON = 'https://tiles.openfreemap.org/planet'
FONTS = 'https://tiles.openfreemap.org/fonts/{stack}/{range}.pbf'
# (min_lon, min_lat, max_lon, max_lat, min_zoom, max_zoom)
AREAS = [
    (35.4, 33.9, 38.6, 36.2, 0, 10),     # Hama/Homs region overview
    (36.85, 34.88, 37.25, 35.16, 11, 13), # Salamiyah and nearby villages
    (36.98, 34.97, 37.13, 35.06, 14, 14), # Salamiyah city (max detail; the style overzooms beyond)
]
STACKS = ['Noto Sans Regular', 'Noto Sans Bold']
RANGES = [0, 256, 512, 768, 1536, 1792, 2048, 8192, 8448, 64256, 64512, 64768, 65024, 65280]

def tile_range(lon0, lat0, lon1, lat1, z):
    n = 2 ** z
    def x(lon): return int((lon + 180) / 360 * n)
    def y(lat):
        r = math.radians(lat)
        return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)
    return range(x(lon0), x(lon1) + 1), range(y(lat1), y(lat0) + 1)

def get(url):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'dari-map-fetch/1.0', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
                if r.status == 204 or not data: return b''
                return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data
        except urllib.error.HTTPError as e:
            if e.code in (204, 404): return b''
            time.sleep(1 + attempt * 2)
        except Exception:
            time.sleep(1 + attempt * 2)
    raise RuntimeError('failed: ' + url)

def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(data)

def main():
    meta = json.loads(get(TILEJSON))
    template = meta['tiles'][0]
    jobs = set()
    for lon0, lat0, lon1, lat1, z0, z1 in AREAS:
        for z in range(z0, z1 + 1):
            xs, ys = tile_range(lon0, lat0, lon1, lat1, z)
            jobs.update((z, x, y) for x in xs for y in ys)
    print(f'{len(jobs)} tiles')
    def fetch_tile(t):
        z, x, y = t
        data = get(template.replace('{z}', str(z)).replace('{x}', str(x)).replace('{y}', str(y)))
        if data: save(os.path.join(ROOT, 'tiles', str(z), str(x), f'{y}.pbf'), data)
        return len(data)
    def fetch_font(job):
        stack, start = job
        rng = f'{start}-{start + 255}'
        data = get(FONTS.format(stack=urllib.parse.quote(stack), range=rng))
        save(os.path.join(ROOT, 'fonts', stack, f'{rng}.pbf'), data)
        return len(data)
    with ThreadPoolExecutor(8) as pool:
        total = sum(pool.map(fetch_tile, sorted(jobs)))
        fonts = sum(pool.map(fetch_font, [(s, r) for s in STACKS for r in RANGES]))
    bounds = [min(a[0] for a in AREAS), min(a[1] for a in AREAS), max(a[2] for a in AREAS), max(a[3] for a in AREAS)]
    save(os.path.join(ROOT, 'tiles', 'meta.json'), json.dumps({'source': template, 'bounds': bounds, 'maxzoom': 14, 'fetched': time.strftime('%Y-%m-%d')}).encode())
    print(f'tiles {total/1e6:.1f} MB, fonts {fonts/1e6:.1f} MB -> {os.path.normpath(ROOT)}')

if __name__ == '__main__':
    main()
