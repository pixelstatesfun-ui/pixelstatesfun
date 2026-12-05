import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REGION_MAP_SIZE,
  REGION_GAME_PALETTE_HEX,
  REGION_GAME_PALETTE_RGB,
  hexToRgb,
  normalizePixelText,
  latLonToXY,
  computePolygonBounds,
  extractPolygonsFromGeometry,
  extractGeoJsonFeature,
  getFeatureDisplayName,
  assembleOuterRings,
  buildOverpassSubRegionQuery,
  parseOverpassSubRegions,
  findNearestPaletteColor,
  quantizeAndDitherBuffer,
  buildSafeTemplateFilename,
} from './regionTemplateEngine.js';

test('palette has 30 locked colors and hexToRgb converts accurately', () => {
  assert.equal(REGION_GAME_PALETTE_HEX.length, 30);
  assert.equal(REGION_GAME_PALETTE_RGB.length, 30);
  assert.deepEqual(hexToRgb('#cae3ff'), [202, 227, 255]);
  assert.deepEqual(hexToRgb('#000000'), [0, 0, 0]);
  assert.deepEqual(hexToRgb('#fff889'), [255, 248, 137]);
});

test('latLonToXY projects Web Mercator coordinates accurately onto 65536x65536 grid', () => {
  assert.deepEqual(latLonToXY(0, 0), [REGION_MAP_SIZE / 2, REGION_MAP_SIZE / 2]);
  assert.deepEqual(latLonToXY(0, -180), [0, REGION_MAP_SIZE / 2]);
  assert.deepEqual(latLonToXY(0, 180), [REGION_MAP_SIZE, REGION_MAP_SIZE / 2]);
  // Clamps polar extremes safely
  const [nx, ny] = latLonToXY(89.9, 0);
  assert.equal(nx, REGION_MAP_SIZE / 2);
  assert.equal(ny, 0);
});

test('extractPolygonsFromGeometry and computePolygonBounds handle Polygon & MultiPolygon with holes', () => {
  const geom = {
    type: 'Polygon',
    coordinates: [
      [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
      [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]],
    ],
  };
  const polys = extractPolygonsFromGeometry(geom);
  assert.equal(polys.length, 1);
  assert.equal(polys[0].outer.length, 5);
  assert.equal(polys[0].holes.length, 1);

  const bounds = computePolygonBounds(polys);
  assert.ok(bounds.width > 1);
  assert.ok(bounds.height > 1);
  assert.equal(bounds.totalPoints, 5);
  assert.equal(bounds.width, bounds.maxX - bounds.minX + 1);
  assert.equal(bounds.height, bounds.maxY - bounds.minY + 1);
});

test('extractGeoJsonFeature handles FeatureCollection, Feature, and bare Polygon', () => {
  const poly = {
    type: 'Polygon',
    coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]],
  };
  const fromPoly = extractGeoJsonFeature(poly);
  assert.equal(fromPoly.type, 'Feature');
  assert.equal(fromPoly.geometry.type, 'Polygon');

  const fromFc = extractGeoJsonFeature({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'Point' }, geometry: { type: 'Point', coordinates: [0, 0] } },
      { type: 'Feature', properties: { 'display_name': 'Sakarya, Türkiye' }, geometry: poly },
    ],
  });
  assert.equal(getFeatureDisplayName(fromFc), 'Sakarya');

  assert.throws(() => extractGeoJsonFeature({ type: 'Point', coordinates: [0, 0] }));
});

test('assembleOuterRings stitches connected and reversed segments into closed rings', () => {
  const ways = [
    [[0, 0], [10, 0]],
    [[10, 10], [10, 0]], // reversed segment
    [[0, 10], [10, 10]], // reversed segment
    [[0, 10], [0, 0]],
  ];
  const rings = assembleOuterRings(ways, 2);
  assert.equal(rings.length, 1);
  assert.equal(rings[0].length, 5);
  assert.deepEqual(rings[0][0], [0, 0]);
  assert.deepEqual(rings[0][rings[0].length - 1], [0, 0]);
});

test('parseOverpassSubRegions builds sorted subregions and Overpass query', () => {
  const q = buildOverpassSubRegionQuery(174737, '4');
  assert.ok(q.includes('area(3600174737)->.a'));
  assert.ok(q.includes('"admin_level"="4"'));

  const parsed = parseOverpassSubRegions([
    {
      type: 'relation',
      id: 2,
      tags: { 'name:tr': 'Bursa', name: 'Bursa' },
      members: [
        {
          type: 'way',
          role: 'outer',
          geometry: [{ lat: 40, lon: 29 }, { lat: 40, lon: 30 }, { lat: 41, lon: 30 }],
        },
      ],
    },
    {
      type: 'relation',
      id: 1,
      tags: { name: 'Ankara' },
      members: [
        {
          type: 'way',
          role: 'outer',
          geometry: [{ lat: 39, lon: 32 }, { lat: 39, lon: 33 }, { lat: 40, lon: 33 }],
        },
      ],
    },
  ]);

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Ankara');
  assert.equal(parsed[1].name, 'Bursa');
  assert.equal(parsed[0].rings.length, 1);
  assert.equal(parsed[0].center.length, 2);
});

test('quantizeAndDitherBuffer locks opaque pixels to 30-color palette and keeps mask exterior transparent', () => {
  const width = 4;
  const height = 2;
  const data = new Uint8ClampedArray(width * height * 4);
  const maskData = new Uint8ClampedArray(width * height * 4);

  // Set half pixels opaque with an off-palette gradient, half transparent
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    data[idx] = 123;
    data[idx + 1] = 77;
    data[idx + 2] = 211;
    data[idx + 3] = 255;
    maskData[idx + 3] = i % 2 === 0 ? 255 : 0;
  }

  const { opaqueCount } = quantizeAndDitherBuffer({
    data,
    maskData,
    width,
    height,
    useDither: true,
  });

  assert.equal(opaqueCount, 4);
  const validKeys = new Set(REGION_GAME_PALETTE_RGB.map((c) => c.join(',')));

  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    if (i % 2 === 0) {
      assert.equal(data[idx + 3], 255);
      const key = `${data[idx]},${data[idx + 1]},${data[idx + 2]}`;
      assert.ok(validKeys.has(key), `Pixel ${i} color ${key} not in 30-color palette`);
    } else {
      assert.equal(data[idx + 3], 0);
      assert.equal(data[idx], 0);
      assert.equal(data[idx + 1], 0);
      assert.equal(data[idx + 2], 0);
    }
  }
});

test('findNearestPaletteColor returns exact match for palette colors', () => {
  assert.deepEqual(findNearestPaletteColor(255, 255, 255), [255, 255, 255]);
  assert.deepEqual(findNearestPaletteColor(0, 131, 199), [0, 131, 199]);
});

test('normalizePixelText and buildSafeTemplateFilename sanitize Turkish characters', () => {
  assert.equal(normalizePixelText('Türkiye / İstanbul — Şablon!'), 'TURKIYE / ISTANBUL — SABLON!');
  assert.equal(buildSafeTemplateFilename('Özbekistan / Semerkant', 43210, 24100), 'ozbekistan_semerkant_43210_24100.png');
  assert.equal(buildSafeTemplateFilename('!!!', 100, 200), 'template_100_200.png');
});
