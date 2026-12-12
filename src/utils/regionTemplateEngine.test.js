import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REGION_MAP_SIZE,
  SUPPORTED_MAP_SIZES,
  normalizeMapSize,
  GAME_SEA_COLOR_RGB,
  MARITIME_MODES,
  BORDER_STYLES,
  FLAG_FIT_MODES,
  FLAG_ORIENTATIONS,
  REGION_GAME_PALETTE_HEX,
  REGION_GAME_PALETTE_RGB,
  hexToRgb,
  normalizePixelText,
  latLonToXY,
  computePolygonBounds,
  extractPolygonsFromGeometry,
  extractGeoJsonFeature,
  extractGeoJsonSubRegions,
  getFeatureDisplayName,
  iso2ToIso3,
  extractOsmMetadataFromFeature,
  resolveGeoBoundariesAdmLevel,
  isRetryableOverpassStatus,
  computeRingCentroid,
  isPointInPolygons,
  filterSubRegionsInsideBoundary,
  assembleOuterRings,
  buildOverpassSubRegionQuery,
  parseOverpassResponseText,
  parseOverpassSubRegions,
  computeLandmaskTilePlan,
  isEsriLightGrayWaterPixel,
  classifyMaritimeMask,
  computeTightMaskCrop,
  applyCoastlineOutline,
  expandBorderBandsToDepthMap,
  applyLayeredBorderOutline,
  sanitizeFontFamilyName,
  resolveFontCssFamily,
  computeArtLayerDrawRect,
  compositeArtOverlayOnBuffer,
  findNearestPaletteColor,
  quantizeAndDitherRow,
  quantizeAndDitherBuffer,
  normalizeRegionSearchText,
  filterSubRegionsByQuery,
  buildCombinedRegionsBoundary,
  getVisibleSubRegionsForBoundary,
  normalizeFlagStripes,
  computeFlagImageDrawRect,
  fillStripedFlagBuffer,
  buildSafeTemplateFilename,
  reprojectRegionEntry,
  makeNamespacedRegionId,
  upsertRegionsIntoBasket,
  removeRegionFromBasket,
  DEFAULT_OPEN_SECTIONS,
  toggleCollapsibleSection,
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
  assert.ok(q.includes('out geom qt;'));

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

test('parseOverpassResponseText rejects HTML/XML error pages and validates JSON', () => {
  assert.throws(
    () => parseOverpassResponseText('<?xml version="1.0"?><html>OSM3S Error</html>'),
    (err) => err.isRetryable === true,
  );
  assert.throws(
    () => parseOverpassResponseText('{"elements":[],"remark":"runtime error: Query timed out"}'),
    (err) => err.isRetryable === true,
  );
  const ok = parseOverpassResponseText('{"elements":[{"type":"relation","id":1}]}');
  assert.equal(ok.elements.length, 1);
});

test('extractGeoJsonSubRegions parses multi-feature FeatureCollection into sorted sub-regions', () => {
  const fc = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Zonguldak' },
        geometry: { type: 'Polygon', coordinates: [[[31, 41], [32, 41], [32, 42], [31, 41]]] },
      },
      {
        type: 'Feature',
        properties: { name: 'Adana' },
        geometry: { type: 'Polygon', coordinates: [[[35, 37], [36, 37], [36, 38], [35, 37]]] },
      },
    ],
  };
  const subs = extractGeoJsonSubRegions(fc);
  assert.equal(subs.length, 2);
  assert.equal(subs[0].name, 'Adana');
  assert.equal(subs[1].name, 'Zonguldak');
  assert.equal(subs[0].rings.length, 1);
});

test('computeLandmaskTilePlan uses exact 1:1 z=8 for regional bounds and steps down for continental spans', () => {
  const turkeyPlan = computeLandmaskTilePlan({
    minX: 37500,
    minY: 23800,
    maxX: 40900,
    maxY: 25400,
  });
  assert.equal(turkeyPlan.zoom, 8);
  assert.equal(turkeyPlan.scale, 1);
  assert.ok(turkeyPlan.tiles.length > 0 && turkeyPlan.tiles.length <= 160);
  // Esri tile URL order is /z/ty/tx
  const first = turkeyPlan.tiles[0];
  assert.ok(first.url.endsWith(`/${first.z}/${first.ty}/${first.tx}`));
  assert.equal(first.destSize, 256);

  const hugePlan = computeLandmaskTilePlan({
    minX: 0,
    minY: 5000,
    maxX: 65500,
    maxY: 45000,
  }, 160);
  assert.ok(hugePlan.zoom < 8);
  assert.ok(hugePlan.tiles.length <= 160);
});

test('isEsriLightGrayWaterPixel separates Esri ocean water from land and neutral borders', () => {
  assert.equal(isEsriLightGrayWaterPixel(208, 207, 212), true);
  assert.equal(isEsriLightGrayWaterPixel(216, 215, 220), true);
  assert.equal(isEsriLightGrayWaterPixel(239, 239, 239), false);
  assert.equal(isEsriLightGrayWaterPixel(210, 210, 210), false);
  assert.equal(isEsriLightGrayWaterPixel(0, 0, 0), false);
});

test('classifyMaritimeMask floods exterior sea while preserving enclosed inland lakes unless toggled', () => {
  // 5x5 grid:
  // row 0: sea, sea, land, land, land  (top-left water touches bbox edge -> maritime sea)
  // row 1: land, land, land, land, land
  // row 2: land, land, LAKE, land, land (enclosed inland lake)
  // row 3: land, land, land, land, land
  // row 4: land, land, land, land, land
  const width = 5;
  const height = 5;
  const maskData = new Uint8ClampedArray(width * height * 4);
  const waterData = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    maskData[idx + 3] = 255;
    waterData[idx] = 239;
    waterData[idx + 1] = 239;
    waterData[idx + 2] = 239;
    waterData[idx + 3] = 255;
  }

  const setWater = (x, y) => {
    const idx = (y * width + x) * 4;
    waterData[idx] = 208;
    waterData[idx + 1] = 207;
    waterData[idx + 2] = 212;
  };
  setWater(0, 0);
  setWater(1, 0);
  setWater(2, 2); // enclosed inland lake

  const defaultRes = classifyMaritimeMask({
    maskData,
    waterData,
    width,
    height,
    includeInlandLakes: false,
  });
  assert.equal(defaultRes.seaCount, 2);
  assert.equal(defaultRes.landCount, 23);
  assert.equal(defaultRes.classes[0], 2);
  assert.equal(defaultRes.classes[1], 2);
  assert.equal(defaultRes.classes[2 * width + 2], 1); // lake stays land

  const withLakes = classifyMaritimeMask({
    maskData,
    waterData,
    width,
    height,
    includeInlandLakes: true,
  });
  assert.equal(withLakes.seaCount, 3);
  assert.equal(withLakes.landCount, 22);
  assert.equal(withLakes.classes[2 * width + 2], 2); // lake becomes sea
});

test('quantizeAndDitherBuffer handles sea_color and clip maritime modes accurately', () => {
  const width = 3;
  const height = 1;
  const maskData = new Uint8ClampedArray(width * height * 4);
  // classes: [0 = outside, 1 = land, 2 = sea]
  const pixelClasses = new Uint8Array([0, 1, 2]);

  const dataSea = new Uint8ClampedArray([
    255, 0, 0, 255,
    220, 10, 10, 255,
    220, 10, 10, 255,
  ]);
  const seaRes = quantizeAndDitherBuffer({
    data: dataSea,
    maskData,
    pixelClasses,
    maritimeMode: MARITIME_MODES.SEA_COLOR,
    width,
    height,
    useDither: true,
  });
  assert.equal(seaRes.opaqueCount, 2);
  assert.equal(dataSea[3], 0); // exterior transparent
  assert.deepEqual(Array.from(dataSea.slice(8, 12)), [...GAME_SEA_COLOR_RGB, 255]); // flat game sea

  const dataClip = new Uint8ClampedArray([
    255, 0, 0, 255,
    220, 10, 10, 255,
    220, 10, 10, 255,
  ]);
  const clipRes = quantizeAndDitherBuffer({
    data: dataClip,
    maskData,
    pixelClasses,
    maritimeMode: MARITIME_MODES.CLIP,
    width,
    height,
    useDither: false,
  });
  assert.equal(clipRes.opaqueCount, 1);
  assert.equal(dataClip[3], 0);
  assert.equal(dataClip[7], 255);
  assert.equal(dataClip[11], 0); // sea clipped to transparent
});

test('applyCoastlineOutline and computeTightMaskCrop operate on land pixels only', () => {
  // 4x4 grid: left column is sea (2), right 3x3 block (x:1..3, y:1..3) is land (1), top row is sea (2)
  const width = 4;
  const height = 4;
  const classes = new Uint8Array([
    2, 2, 2, 2,
    2, 1, 1, 1,
    2, 1, 1, 1,
    2, 1, 1, 1,
  ]);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = 202;
    data[i * 4 + 1] = 227;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = 255;
  }

  applyCoastlineOutline({
    data,
    classes,
    width,
    height,
    borderWidth: 1,
    borderRgb: [0, 0, 0],
  });

  // Sea pixel (0,0) untouched
  assert.deepEqual(Array.from(data.slice(0, 4)), [202, 227, 255, 255]);
  // Coastline land pixel (1,1) painted black
  const coastIdx = (1 * width + 1) * 4;
  assert.deepEqual(Array.from(data.slice(coastIdx, coastIdx + 4)), [0, 0, 0, 255]);
  // Interior land pixel (2,2) untouched by 1px border
  const innerIdx = (2 * width + 2) * 4;
  assert.deepEqual(Array.from(data.slice(innerIdx, innerIdx + 4)), [202, 227, 255, 255]);

  const crop = computeTightMaskCrop(classes, width, height, 1);
  assert.deepEqual(crop, {
    x: 1,
    y: 1,
    width: 3,
    height: 3,
    isEmpty: false,
  });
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

test('expandBorderBandsToDepthMap maps 5 concentric color bands with exact depths', () => {
  const res = expandBorderBandsToDepthMap([
    { color: '#000000', thickness: 1 },
    { color: '#ffffff', thickness: 2 },
    { color: '#e50000', thickness: 1 },
    { color: '#02be01', thickness: 1 },
    { color: '#0000ea', thickness: 1 },
  ]);
  assert.equal(res.totalThickness, 6);
  assert.deepEqual(res.depthColors[1], [0, 0, 0]);
  assert.deepEqual(res.depthColors[2], [255, 255, 255]);
  assert.deepEqual(res.depthColors[3], [255, 255, 255]);
  assert.deepEqual(res.depthColors[4], [229, 0, 0]);
  assert.deepEqual(res.depthColors[5], [2, 190, 1]);
  assert.deepEqual(res.depthColors[6], [0, 0, 234]);
});

test('applyLayeredBorderOutline paints concentric 1..5 color bands inward and respects sea mask', () => {
  // 13x13 grid: outer ring (x=0 or y=0 or x=12 or y=12) is sea (2), inner 11x11 is land (1)
  const width = 13;
  const height = 13;
  const classes = new Uint8Array(width * height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const isSea = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      classes[i] = isSea ? 2 : 1;
      data[i * 4] = isSea ? 202 : 136;
      data[i * 4 + 1] = isSea ? 227 : 136;
      data[i * 4 + 2] = isSea ? 255 : 136;
      data[i * 4 + 3] = 255;
    }
  }

  const bands = [
    { color: '#000000', thickness: 1 }, // depth 1
    { color: '#ffffff', thickness: 1 }, // depth 2
    { color: '#e50000', thickness: 1 }, // depth 3
    { color: '#fff889', thickness: 1 }, // depth 4
    { color: '#0083c7', thickness: 1 }, // depth 5
  ];

  applyLayeredBorderOutline({
    data,
    classes,
    width,
    height,
    bands,
    borderStyle: BORDER_STYLES.SOLID,
  });

  const pxAt = (x, y) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
  // Sea untouched
  assert.deepEqual(pxAt(0, 6), [202, 227, 255, 255]);
  // Depths 1..5 along middle row y=6
  assert.deepEqual(pxAt(1, 6), [0, 0, 0, 255]);
  assert.deepEqual(pxAt(2, 6), [255, 255, 255, 255]);
  assert.deepEqual(pxAt(3, 6), [229, 0, 0, 255]);
  assert.deepEqual(pxAt(4, 6), [255, 248, 137, 255]);
  assert.deepEqual(pxAt(5, 6), [0, 131, 199, 255]);
  // Center (6,6) is depth 6 -> untouched fill
  assert.deepEqual(pxAt(6, 6), [136, 136, 136, 255]);
});

test('applyLayeredBorderOutline supports dashed and checker styles cleanly', () => {
  const width = 10;
  const height = 10;
  const maskData = new Uint8ClampedArray(width * height * 4);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    maskData[i * 4 + 3] = 255;
    data[i * 4] = 136;
    data[i * 4 + 1] = 136;
    data[i * 4 + 2] = 136;
    data[i * 4 + 3] = 255;
  }

  applyLayeredBorderOutline({
    data,
    maskData,
    width,
    height,
    bands: [
      { color: '#000000', thickness: 1 },
      { color: '#ffffff', thickness: 1 },
    ],
    borderStyle: BORDER_STYLES.CHECKER,
  });

  // Top edge (x=0,y=0) -> even -> band 0 black; (x=1,y=0) -> odd -> band 1 white
  assert.deepEqual(Array.from(data.slice(0, 4)), [0, 0, 0, 255]);
  assert.deepEqual(Array.from(data.slice(4, 8)), [255, 255, 255, 255]);
});

test('sanitizeFontFamilyName and resolveFontCssFamily handle custom uploaded fonts', () => {
  assert.equal(sanitizeFontFamilyName('Pixel_Retro-Bold.ttf', []), 'Pixel_Retro-Bold');
  assert.equal(
    sanitizeFontFamilyName('Pixel_Retro-Bold.woff2', ['Pixel_Retro-Bold']),
    'Pixel_Retro-Bold 2',
  );
  assert.equal(sanitizeFontFamilyName('....ttf', []), 'CustomFont');

  const css = resolveFontCssFamily('custom-1', [
    { id: 'custom-1', familyName: 'MyPixelFont' },
  ]);
  assert.equal(css, '"MyPixelFont", sans-serif');
  assert.ok(resolveFontCssFamily('serif-classic', []).includes('Georgia'));
});

test('computeArtLayerDrawRect and compositeArtOverlayOnBuffer lock art pixels to 30-color palette', () => {
  assert.deepEqual(
    computeArtLayerDrawRect({ x: 10.4, y: 20.6, width: 16, height: 8, scale: 2 }),
    { x: 10, y: 21, drawW: 32, drawH: 16 },
  );

  const targetData = new Uint8ClampedArray(4 * 4 * 4);
  const artData = new Uint8ClampedArray([
    230, 10, 10, 255, // opaque red-ish -> snaps to #e50000
    0, 0, 0, 0, // transparent -> ignored
  ]);

  const { addedOpaque } = compositeArtOverlayOnBuffer({
    targetData,
    targetWidth: 4,
    targetHeight: 4,
    artData,
    artWidth: 2,
    artHeight: 1,
    offsetX: 1,
    offsetY: 1,
    opacity: 1,
    useDither: false,
  });

  assert.equal(addedOpaque, 1);
  const idx = (1 * 4 + 1) * 4;
  assert.deepEqual(Array.from(targetData.slice(idx, idx + 4)), [229, 0, 0, 255]);
  const transparentIdx = (1 * 4 + 2) * 4;
  assert.equal(targetData[transparentIdx + 3], 0);
});

test('normalizeRegionSearchText and filterSubRegionsByQuery support Turkish folding & comma multi-terms', () => {
  assert.equal(normalizeRegionSearchText('Şanlıurfa'), 'sanliurfa');
  assert.equal(normalizeRegionSearchText('Diyarbakır'), 'diyarbakir');
  assert.equal(normalizeRegionSearchText('İstanbul'), 'istanbul');

  const provinces = [
    { id: 1, name: 'Ankara' },
    { id: 2, name: 'Diyarbakır' },
    { id: 3, name: 'Mardin' },
    { id: 4, name: 'Şanlıurfa' },
    { id: 5, name: 'İzmir' },
  ];

  assert.deepEqual(
    filterSubRegionsByQuery(provinces, 'urfa').map((r) => r.name),
    ['Şanlıurfa'],
  );
  assert.deepEqual(
    filterSubRegionsByQuery(provinces, 'diyarbakir, urfa, mardin').map((r) => r.name),
    ['Diyarbakır', 'Mardin', 'Şanlıurfa'],
  );
  assert.equal(filterSubRegionsByQuery(provinces, '   ').length, 5);
});

test('buildCombinedRegionsBoundary unions multiple sub-regions cleanly with tight bounds and readable names', () => {
  const diyarbakir = {
    id: 21,
    name: 'Diyarbakır',
    rings: [[[100, 100], [150, 100], [150, 150], [100, 150], [100, 100]]],
  };
  const sanliurfa = {
    id: 63,
    name: 'Şanlıurfa',
    rings: [[[50, 140], [120, 140], [120, 200], [50, 200], [50, 140]]],
  };
  const mardin = {
    id: 47,
    name: 'Mardin',
    rings: [[[120, 150], [190, 150], [190, 210], [120, 210], [120, 150]]],
  };
  const batman = {
    id: 72,
    name: 'Batman',
    rings: [[[150, 100], [200, 100], [200, 150], [150, 150], [150, 100]]],
  };

  const single = buildCombinedRegionsBoundary([diyarbakir]);
  assert.equal(single.name, 'Diyarbakır');
  assert.equal(single.regionCount, 1);
  assert.deepEqual(single.regionIds, [21]);
  assert.equal(single.bounds.minX, 100);
  assert.equal(single.bounds.maxX, 150);

  const trio = buildCombinedRegionsBoundary([diyarbakir, sanliurfa, mardin]);
  assert.equal(trio.name, 'Diyarbakır + Şanlıurfa + Mardin');
  assert.equal(trio.regionCount, 3);
  assert.deepEqual(trio.regionIds, [21, 63, 47]);
  assert.equal(trio.polygons.length, 3);
  assert.equal(trio.bounds.minX, 50);
  assert.equal(trio.bounds.minY, 100);
  assert.equal(trio.bounds.maxX, 190);
  assert.equal(trio.bounds.maxY, 210);

  const quad = buildCombinedRegionsBoundary([diyarbakir, sanliurfa, mardin, batman]);
  assert.equal(quad.name, 'Diyarbakır + Şanlıurfa + Mardin (+1)');
  assert.equal(quad.regionCount, 4);

  assert.equal(buildCombinedRegionsBoundary([]), null);
});

test('getVisibleSubRegionsForBoundary keeps internal borders for 2+ isolated regions and names for 1+', () => {
  const subs = [
    { id: 21, name: 'Diyarbakır' },
    { id: 63, name: 'Şanlıurfa' },
    { id: 47, name: 'Mardin' },
    { id: 6, name: 'Ankara' },
  ];

  // Full country -> all visible
  const full = getVisibleSubRegionsForBoundary(subs, { isIsolated: false });
  assert.equal(full.regions.length, 4);
  assert.equal(full.drawBorders, true);
  assert.equal(full.drawNames, true);

  // Single isolated province -> 1 name allowed, no redundant internal border
  const one = getVisibleSubRegionsForBoundary(subs, {
    isIsolated: true,
    isolatedRegionIds: [21],
  });
  assert.deepEqual(one.regions.map((r) => r.id), [21]);
  assert.equal(one.drawBorders, false);
  assert.equal(one.drawNames, true);

  // Multi-isolated 3 provinces -> internal borders between them + names both enabled
  const three = getVisibleSubRegionsForBoundary(subs, {
    isIsolated: true,
    isolatedRegionIds: [21, 63, 47],
  });
  assert.deepEqual(three.regions.map((r) => r.id), [21, 63, 47]);
  assert.equal(three.drawBorders, true);
  assert.equal(three.drawNames, true);
});

test('normalizeFlagStripes and fillStripedFlagBuffer render exact custom stripe ratios cleanly', () => {
  const stripes = [
    { id: 's1', color: '#e50000', ratio: 25 },
    { id: 's2', color: '#e5d900', ratio: 50 },
    { id: 's3', color: '#e50000', ratio: 25 },
  ];
  const norm = normalizeFlagStripes(stripes);
  assert.equal(norm.length, 3);
  assert.equal(norm[0].percent, 25);
  assert.equal(norm[1].percent, 50);
  assert.equal(norm[2].percent, 25);
  assert.equal(norm[2].endT, 1);

  // Horizontal 4x8 buffer -> rows 0..1 red, rows 2..5 yellow, rows 6..7 red
  const hBuf = new Uint8ClampedArray(4 * 8 * 4);
  fillStripedFlagBuffer({
    data: hBuf,
    width: 4,
    height: 8,
    stripes,
    orientation: FLAG_ORIENTATIONS.HORIZONTAL,
  });
  assert.deepEqual(Array.from(hBuf.slice(0, 4)), [229, 0, 0, 255]);
  assert.deepEqual(Array.from(hBuf.slice((3 * 4) * 4, (3 * 4) * 4 + 4)), [229, 217, 0, 255]);
  assert.deepEqual(Array.from(hBuf.slice((7 * 4) * 4, (7 * 4) * 4 + 4)), [229, 0, 0, 255]);

  // Vertical 8x2 buffer -> cols 0..1 red, cols 2..5 yellow, cols 6..7 red
  const vBuf = new Uint8ClampedArray(8 * 2 * 4);
  fillStripedFlagBuffer({
    data: vBuf,
    width: 8,
    height: 2,
    stripes,
    orientation: FLAG_ORIENTATIONS.VERTICAL,
  });
  assert.deepEqual(Array.from(vBuf.slice(0, 4)), [229, 0, 0, 255]);
  assert.deepEqual(Array.from(vBuf.slice(3 * 4, 3 * 4 + 4)), [229, 217, 0, 255]);
  assert.deepEqual(Array.from(vBuf.slice(7 * 4, 7 * 4 + 4)), [229, 0, 0, 255]);
});

test('computeFlagImageDrawRect supports cover, stretch, contain, zoom and offset shifts', () => {
  // 2:1 flag image over 100x100 square country
  const cover = computeFlagImageDrawRect({
    imgWidth: 200,
    imgHeight: 100,
    targetWidth: 100,
    targetHeight: 100,
    fitMode: FLAG_FIT_MODES.COVER,
  });
  assert.deepEqual(cover, { x: -50, y: 0, drawW: 200, drawH: 100 });

  const contain = computeFlagImageDrawRect({
    imgWidth: 200,
    imgHeight: 100,
    targetWidth: 100,
    targetHeight: 100,
    fitMode: FLAG_FIT_MODES.CONTAIN,
  });
  assert.deepEqual(contain, { x: 0, y: 25, drawW: 100, drawH: 50 });

  const stretchedShifted = computeFlagImageDrawRect({
    imgWidth: 200,
    imgHeight: 100,
    targetWidth: 100,
    targetHeight: 100,
    fitMode: FLAG_FIT_MODES.STRETCH,
    offsetXPercent: 10,
    offsetYPercent: -20,
    zoom: 1,
  });
  assert.deepEqual(stretchedShifted, { x: 10, y: -20, drawW: 100, drawH: 100 });
});

test('quantizeAndDitherRow preserves flag pixels outside boundary when preserveOutsideFlag is enabled', () => {
  const maskData = new Uint8ClampedArray([
    0, 0, 0, 0, // outside country
    255, 255, 255, 255, // inside country
  ]);
  const clippedData = new Uint8ClampedArray([
    230, 5, 5, 255,
    230, 5, 5, 255,
  ]);
  const unclippedData = new Uint8ClampedArray(clippedData);

  const countClipped = quantizeAndDitherRow({
    data: clippedData,
    maskData,
    width: 2,
    y: 0,
    useDither: false,
    preserveOutsideFlag: false,
  });
  assert.equal(countClipped, 1);
  assert.equal(clippedData[3], 0);
  assert.deepEqual(Array.from(clippedData.slice(4, 8)), [229, 0, 0, 255]);

  const countUnclipped = quantizeAndDitherRow({
    data: unclippedData,
    maskData,
    width: 2,
    y: 0,
    useDither: false,
    preserveOutsideFlag: true,
  });
  assert.equal(countUnclipped, 2);
  assert.deepEqual(Array.from(unclippedData.slice(0, 4)), [229, 0, 0, 255]);
  assert.deepEqual(Array.from(unclippedData.slice(4, 8)), [229, 0, 0, 255]);
});

test('iso2ToIso3, extractOsmMetadataFromFeature, and resolveGeoBoundariesAdmLevel map country and province metadata', () => {
  assert.equal(iso2ToIso3('tr'), 'TUR');
  assert.equal(iso2ToIso3('UZ'), 'UZB');
  assert.equal(iso2ToIso3('deu'), 'DEU');
  assert.equal(iso2ToIso3('xx'), null);

  const turkeyMeta = extractOsmMetadataFromFeature({
    properties: {
      osm_type: 'relation',
      osm_id: 174737,
      addresstype: 'country',
      place_rank: 4,
      address: { country_code: 'tr' },
      extratags: { 'ISO3166-1:alpha3': 'TUR', admin_level: '2' },
    },
  });
  assert.deepEqual(turkeyMeta, {
    type: 'relation',
    id: 174737,
    countryIso3: 'TUR',
    isCountry: true,
    adminLevel: 2,
  });
  assert.equal(resolveGeoBoundariesAdmLevel('4', turkeyMeta), 'ADM1');
  assert.equal(resolveGeoBoundariesAdmLevel('6', turkeyMeta), 'ADM2');
  assert.equal(resolveGeoBoundariesAdmLevel('5', turkeyMeta), null);

  const sakaryaMeta = extractOsmMetadataFromFeature({
    properties: {
      osm_type: 'relation',
      osm_id: 223462,
      addresstype: 'province',
      place_rank: 8,
      address: { country_code: 'tr' },
      extratags: { admin_level: '4' },
    },
  });
  assert.equal(sakaryaMeta.countryIso3, 'TUR');
  assert.equal(sakaryaMeta.isCountry, false);
  assert.equal(sakaryaMeta.adminLevel, 4);
  assert.equal(resolveGeoBoundariesAdmLevel('4', sakaryaMeta), null);
  assert.equal(resolveGeoBoundariesAdmLevel('6', sakaryaMeta), 'ADM2');
});

test('getFeatureDisplayName supports geoBoundaries shapeName and GADM NAME_1/NAME_2 fields', () => {
  assert.equal(getFeatureDisplayName({ properties: { shapeName: 'Diyarbakır' } }), 'Diyarbakır');
  assert.equal(getFeatureDisplayName({ properties: { NAME_2: 'Serdivan' } }), 'Serdivan');
  assert.equal(getFeatureDisplayName({ properties: { 'name:tr': 'Şanlıurfa', name: 'Sanliurfa' } }), 'Şanlıurfa');
});

test('isRetryableOverpassStatus retries 406, 429, 502, and 504 while accepting 200', () => {
  assert.equal(isRetryableOverpassStatus(200), false);
  assert.equal(isRetryableOverpassStatus(406), true);
  assert.equal(isRetryableOverpassStatus(429), true);
  assert.equal(isRetryableOverpassStatus(502), true);
  assert.equal(isRetryableOverpassStatus(504), true);
  assert.equal(isRetryableOverpassStatus(408), true);
});

test('isPointInPolygons and filterSubRegionsInsideBoundary isolate districts strictly inside a province polygon', () => {
  const parentPolygons = [
    {
      outer: [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]],
      holes: [[[40, 40], [60, 40], [60, 60], [40, 60], [40, 40]]],
    },
  ];

  assert.equal(isPointInPolygons([20, 20], parentPolygons), true);
  assert.equal(isPointInPolygons([50, 50], parentPolygons), false); // inside hole
  assert.equal(isPointInPolygons([150, 50], parentPolygons), false);

  const insideDistrict = {
    id: 'd1',
    name: 'Adapazarı',
    rings: [[[10, 10], [30, 10], [30, 30], [10, 30], [10, 10]]],
    center: [20, 20],
  };
  const holeDistrict = {
    id: 'd2',
    name: 'Enclave',
    rings: [[[45, 45], [55, 45], [55, 55], [45, 55], [45, 45]]],
    center: [50, 50],
  };
  const outsideDistrict = {
    id: 'd3',
    name: 'Kocaeli',
    rings: [[[120, 10], [150, 10], [150, 40], [120, 40], [120, 10]]],
    center: [135, 25],
  };

  const centroid = computeRingCentroid(insideDistrict.rings[0]);
  assert.deepEqual(centroid.map((n) => Math.round(n)), [20, 20]);

  const filtered = filterSubRegionsInsideBoundary(
    [insideDistrict, holeDistrict, outsideDistrict],
    parentPolygons,
  );
  assert.deepEqual(filtered.map((r) => r.name), ['Adapazarı']);
});

test('DEFAULT_OPEN_SECTIONS keeps Search open by default and all other menus closed, and toggleCollapsibleSection toggles cleanly', () => {
  assert.equal(DEFAULT_OPEN_SECTIONS.search, true);
  assert.equal(DEFAULT_OPEN_SECTIONS.subregions, false);
  assert.equal(DEFAULT_OPEN_SECTIONS.fill, false);
  assert.equal(DEFAULT_OPEN_SECTIONS.art, false);
  assert.equal(DEFAULT_OPEN_SECTIONS.palette, false);
  assert.equal(DEFAULT_OPEN_SECTIONS.text, false);

  const openedSub = toggleCollapsibleSection(DEFAULT_OPEN_SECTIONS, 'subregions');
  assert.equal(openedSub.search, true);
  assert.equal(openedSub.subregions, true);
  assert.equal(openedSub.fill, false);

  const closedSearch = toggleCollapsibleSection(openedSub, 'search');
  assert.equal(closedSearch.search, false);
  assert.equal(closedSearch.subregions, true);

  // Unknown key returns unchanged copy safely
  const unknown = toggleCollapsibleSection(closedSearch, 'nonexistent');
  assert.deepEqual(unknown, closedSearch);
});

test('8192 and 16384 map sizes project accurately and pick native landmask zoom levels', () => {
  assert.deepEqual(SUPPORTED_MAP_SIZES.map((m) => m.size), [65536, 16384, 8192]);
  assert.equal(normalizeMapSize(8192), 8192);
  assert.equal(normalizeMapSize(16384), 16384);
  assert.equal(normalizeMapSize(65536), 65536);
  assert.equal(normalizeMapSize(1234), 65536);

  // Origin (0,0) maps to exact midpoint of each map size
  assert.deepEqual(latLonToXY(0, 0, 8192), [4096, 4096]);
  assert.deepEqual(latLonToXY(0, 0, 16384), [8192, 8192]);

  // Native zoom for 8192 is z=5 (256 * 2^5 = 8192 -> scale 1), for 16384 is z=6
  const plan8k = computeLandmaskTilePlan({ minX: 4000, minY: 3000, maxX: 4400, maxY: 3300 }, 160, 8192);
  assert.equal(plan8k.zoom, 5);
  assert.equal(plan8k.scale, 1);

  const plan16k = computeLandmaskTilePlan({ minX: 8000, minY: 6000, maxX: 8800, maxY: 6600 }, 160, 16384);
  assert.equal(plan16k.zoom, 6);
  assert.equal(plan16k.scale, 1);

  assert.equal(buildSafeTemplateFilename('Türkiye', 100, 200, 65536), 'turkiye_100_200.png');
  assert.equal(buildSafeTemplateFilename('Türkiye', 100, 200, 16384), 'turkiye_16384_100_200.png');
  assert.equal(buildSafeTemplateFilename('Türkiye', 100, 200, 8192), 'turkiye_8192_100_200.png');
});

test('reprojectRegionEntry and cross-country basket helpers combine regions across countries and map sizes', () => {
  const trGeom = {
    type: 'Polygon',
    coordinates: [[[41, 41], [42, 41], [42, 42], [41, 42], [41, 41]]],
  };
  const geGeom = {
    type: 'Polygon',
    coordinates: [[[42, 41], [43, 41], [43, 42], [42, 42], [42, 41]]],
  };

  const trRegions = extractGeoJsonSubRegions({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { shapeName: 'Artvin' }, geometry: trGeom }],
  }, 65536);
  const geRegions = extractGeoJsonSubRegions({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { shapeName: 'Adjara' }, geometry: geGeom }],
  }, 65536);

  // Namespaced IDs prevent geojson-1 from Türkiye colliding with geojson-1 from Georgia
  const artvin = { ...trRegions[0], id: makeNamespacedRegionId('TUR', trRegions[0].id), sourceLabel: 'Türkiye' };
  const adjara = { ...geRegions[0], id: makeNamespacedRegionId('GEO', geRegions[0].id), sourceLabel: 'Georgia' };

  const step1 = upsertRegionsIntoBasket([], [artvin]);
  assert.equal(step1.addedCount, 1);
  assert.equal(step1.basket.length, 1);

  const step2 = upsertRegionsIntoBasket(step1.basket, [adjara, artvin]);
  assert.equal(step2.addedCount, 1);
  assert.equal(step2.basket.length, 2);

  // Reproject basket from 65536 down to 8192 (factor 1/8)
  const basket8k = step2.basket.map((entry) => reprojectRegionEntry(entry, 8192));
  const combined64k = buildCombinedRegionsBoundary(step2.basket);
  const combined8k = buildCombinedRegionsBoundary(basket8k);

  assert.equal(combined8k.regionCount, 2);
  assert.equal(combined8k.name, 'Artvin + Adjara');
  assert.ok(Math.abs(combined8k.bounds.minX - Math.round(combined64k.bounds.minX / 8)) <= 1);
  assert.ok(Math.abs(combined8k.bounds.maxX - Math.round(combined64k.bounds.maxX / 8)) <= 1);

  const afterRemove = removeRegionFromBasket(basket8k, artvin.id);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].name, 'Adjara');
});





