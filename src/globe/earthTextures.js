import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import countries50m from 'world-atlas/countries-50m.json';

import earthDayUrl from '../assets/earth/earth-day-4k.jpg';
import earthNightUrl from '../assets/earth/earth-night-4k.jpg';
import earthCloudsUrl from '../assets/earth/earth-clouds-2k.jpg';
import earthBumpUrl from '../assets/earth/earth-bump-2k.jpg';

const MASK_W = 4096;
const MASK_H = 2048;

function lonToX(lon) {
  return ((lon + 180) / 360) * MASK_W;
}

function latToY(lat) {
  return ((90 - lat) / 180) * MASK_H;
}

function traceCoords(ctx, coords, close = false) {
  if (!coords || coords.length < 2) return;
  let prevLon = coords[0][0];
  ctx.moveTo(lonToX(coords[0][0]), latToY(coords[0][1]));
  for (let i = 1; i < coords.length; i++) {
    const [lon, lat] = coords[i];
    // Prevent horizontal seam slashes across the antimeridian (±180°)
    if (Math.abs(lon - prevLon) > 180) {
      ctx.moveTo(lonToX(lon), latToY(lat));
    } else {
      ctx.lineTo(lonToX(lon), latToY(lat));
    }
    prevLon = lon;
  }
  if (close) ctx.closePath();
}

function traceGeometry(ctx, geom) {
  if (!geom) return;
  if (geom.type === 'Polygon') {
    for (const ring of geom.coordinates) traceCoords(ctx, ring, true);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      for (const ring of poly) traceCoords(ctx, ring, true);
    }
  } else if (geom.type === 'LineString') {
    traceCoords(ctx, geom.coordinates, false);
  } else if (geom.type === 'MultiLineString') {
    for (const line of geom.coordinates) traceCoords(ctx, line, false);
  }
}

function makeSolidFallbackTexture(hexColor, isColor = true) {
  const data = new Uint8Array(4);
  const c = new THREE.Color(hexColor);
  data[0] = Math.round(c.r * 255);
  data[1] = Math.round(c.g * 255);
  data[2] = Math.round(c.b * 255);
  data[3] = 255;
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildOverlayMasks(maxAnisotropy) {
  const landGeo = feature(countries50m, countries50m.objects.land);
  const bordersGeo = mesh(countries50m, countries50m.objects.countries, (a, b) => a !== b);
  const coastlinesGeo = mesh(countries50m, countries50m.objects.land);

  // 1. Ocean specular mask (white = ocean specular glint, black = matte land)
  const specCanvas = document.createElement('canvas');
  specCanvas.width = MASK_W;
  specCanvas.height = MASK_H;
  const sctx = specCanvas.getContext('2d');
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, MASK_W, MASK_H);
  sctx.fillStyle = '#0a0a0a';
  sctx.beginPath();
  for (const f of landGeo.features) traceGeometry(sctx, f.geometry);
  sctx.fill('evenodd');

  // 2. Crisp 50m country border & coastline overlay (transparent bg)
  const borderCanvas = document.createElement('canvas');
  borderCanvas.width = MASK_W;
  borderCanvas.height = MASK_H;
  const bctx = borderCanvas.getContext('2d');
  bctx.clearRect(0, 0, MASK_W, MASK_H);

  // Subtle crisp coastlines
  bctx.beginPath();
  traceGeometry(bctx, coastlinesGeo);
  bctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
  bctx.lineWidth = 1.05;
  bctx.lineJoin = 'round';
  bctx.stroke();

  // Delicate international country borders
  bctx.beginPath();
  traceGeometry(bctx, bordersGeo);
  bctx.strokeStyle = 'rgba(226, 240, 255, 0.56)';
  bctx.lineWidth = 1.0;
  bctx.lineJoin = 'round';
  bctx.stroke();

  const wrap = (canvas) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, maxAnisotropy || 4);
    tex.needsUpdate = true;
    return tex;
  };

  return {
    specMap: wrap(specCanvas),
    borderMap: wrap(borderCanvas),
  };
}

export function createEarthTextures({ maxAnisotropy = 4, onLoaded } = {}) {
  const anisotropy = Math.max(1, Math.min(16, maxAnisotropy));
  const { specMap, borderMap } = buildOverlayMasks(anisotropy);

  const bundle = {
    dayMap: makeSolidFallbackTexture('#0b2342', true),
    nightMap: makeSolidFallbackTexture('#02050d', true),
    cloudsMap: makeSolidFallbackTexture('#000000', false),
    bumpMap: makeSolidFallbackTexture('#000000', false),
    specMap,
    borderMap,
  };

  const loader = new THREE.TextureLoader();
  let remaining = 4;
  const finishOne = () => {
    remaining -= 1;
    if (remaining === 0 && typeof onLoaded === 'function') {
      onLoaded(bundle);
    }
  };

  const loadTex = (url, key, isColor) => {
    loader.load(
      url,
      (tex) => {
        const prev = bundle[key];
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = anisotropy;
        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        bundle[key] = tex;
        if (prev && prev.dispose) prev.dispose();
        if (typeof onLoaded === 'function') onLoaded(bundle, key, tex);
        finishOne();
      },
      undefined,
      (err) => {
        console.warn(`[earthTextures] Failed to load ${key}:`, err);
        finishOne();
      }
    );
  };

  loadTex(earthDayUrl, 'dayMap', true);
  loadTex(earthNightUrl, 'nightMap', true);
  loadTex(earthCloudsUrl, 'cloudsMap', false);
  loadTex(earthBumpUrl, 'bumpMap', false);

  return bundle;
}
