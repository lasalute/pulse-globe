import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const buildDir = path.join(projectRoot, 'build');

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const dirEntries = [];
  let offset = 6 + frames.length * 16;

  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.png)]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function blendOver(buf, idx, r, g, b, a) {
  const alpha = clamp01(a);
  if (alpha <= 0) return;
  const dstA = buf[idx + 3];
  const outA = alpha + dstA * (1 - alpha);
  if (outA <= 1e-6) return;
  buf[idx] = (r * alpha + buf[idx] * dstA * (1 - alpha)) / outA;
  buf[idx + 1] = (g * alpha + buf[idx + 1] * dstA * (1 - alpha)) / outA;
  buf[idx + 2] = (b * alpha + buf[idx + 2] * dstA * (1 - alpha)) / outA;
  buf[idx + 3] = outA;
}

function addScreen(buf, idx, r, g, b, intensity) {
  const k = clamp01(intensity);
  if (k <= 0) return;
  const sr = clamp01(r * k);
  const sg = clamp01(g * k);
  const sb = clamp01(b * k);
  buf[idx] = 1 - (1 - clamp01(buf[idx])) * (1 - sr);
  buf[idx + 1] = 1 - (1 - clamp01(buf[idx + 1])) * (1 - sg);
  buf[idx + 2] = 1 - (1 - clamp01(buf[idx + 2])) * (1 - sb);
}

function projectPoint(latDeg, lonDeg, tiltDeg, rotDeg) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = ((lonDeg + rotDeg) * Math.PI) / 180;
  const tilt = (tiltDeg * Math.PI) / 180;

  const cosLat = Math.cos(lat);
  const x = cosLat * Math.sin(lon);
  const y0 = Math.sin(lat);
  const z0 = cosLat * Math.cos(lon);

  const y = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
  const z = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
  return { x, y, z };
}

function drawCrispSegment(buf, size, x0, y0, x1, y1, halfWidth, glowWidth, color, alpha) {
  const pad = Math.ceil(Math.max(halfWidth, glowWidth) + 2);
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
  const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
  const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1) + pad));

  const vx = x1 - x0;
  const vy = y1 - y0;
  const lenSq = vx * vx + vy * vy || 1;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5 - x0;
      const py = y + 0.5 - y0;
      const t = clamp01((px * vx + py * vy) / lenSq);
      const d = Math.hypot(px - vx * t, py - vy * t);
      if (d > pad) continue;

      const idx = (y * size + x) * 4;
      const core = (1 - smoothstep(halfWidth * 0.55, halfWidth + 0.9, d)) * alpha;
      const glow =
        glowWidth > 0
          ? Math.exp(-(d * d) / (glowWidth * glowWidth)) * alpha * 0.22
          : 0;
      if (glow > 0.002) {
        addScreen(buf, idx, color[0], color[1], color[2], glow);
      }
      if (core > 0.002) {
        blendOver(buf, idx, color[0], color[1], color[2], core);
      }
    }
  }
}

function drawBeacon(buf, size, cx, cy, coreR, haloR, coreCol, haloCol, alpha = 1) {
  const pad = Math.ceil(haloR + 2);
  const minX = Math.max(0, Math.floor(cx - pad));
  const maxX = Math.min(size - 1, Math.ceil(cx + pad));
  const minY = Math.max(0, Math.floor(cy - pad));
  const maxY = Math.min(size - 1, Math.ceil(cy + pad));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > haloR) continue;
      const idx = (y * size + x) * 4;
      const halo = Math.pow(1 - d / haloR, 2.5) * 0.65 * alpha;
      addScreen(buf, idx, haloCol[0], haloCol[1], haloCol[2], halo);
      const core = (1 - smoothstep(coreR * 0.6, coreR + 0.85, d)) * alpha;
      if (core > 0.002) {
        blendOver(buf, idx, coreCol[0], coreCol[1], coreCol[2], core);
      }
    }
  }
}

function renderMaster(size) {
  const buf = new Float32Array(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const badgeR = size * 0.47;
  const globeR = size * 0.34;

  const tiltDeg = 18;
  const rotDeg = -28;

  // 1. Deep-space circular badge
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - cx) / badgeR;
      const dy = (y + 0.5 - cy) / badgeR;
      const r = Math.hypot(dx, dy);
      if (r > 1.01) continue;

      const idx = (y * size + x) * 4;
      const edgeAlpha = 1 - smoothstep(0.992, 1.004, r);

      // Clean deep obsidian-navy radial background
      const radial = clamp01(r);
      let cr = 0.02 + 0.015 * (1 - radial);
      let cg = 0.04 + 0.042 * (1 - radial);
      let cb = 0.09 + 0.085 * (1 - radial);

      // Subtle warm atmospheric scatter behind upper-right sunrise horizon
      const sunD = Math.hypot(dx - 0.52, dy + 0.48);
      const sunHaze = Math.exp(-sunD * sunD * 3.2) * 0.22;
      cr += 0.96 * sunHaze;
      cg += 0.52 * sunHaze;
      cb += 0.14 * sunHaze;

      // Subtle cyan atmospheric scatter behind lower-left
      const coolD = Math.hypot(dx + 0.42, dy - 0.42);
      const coolHaze = Math.exp(-coolD * coolD * 2.8) * 0.12;
      cr += 0.05 * coolHaze;
      cg += 0.62 * coolHaze;
      cb += 0.95 * coolHaze;

      // Subtle crisp inner vignette
      const vig = smoothstep(0.74, 1.0, r) * 0.3;
      cr *= 1 - vig;
      cg *= 1 - vig;
      cb *= 1 - vig;

      // Crisp metallic cyan-slate outer border ring
      const border = Math.exp(-Math.pow((r - 0.98) / 0.012, 2));
      const ang = Math.atan2(-dy, dx);
      const warmAngle = Math.atan2(Math.sin(ang - 0.72), Math.cos(ang - 0.72));
      const warmBorder = Math.exp(-(warmAngle * warmAngle) / 0.55);

      cr += (0.16 + 0.72 * warmBorder) * border * 0.52;
      cg += (0.58 + 0.05 * warmBorder) * border * 0.52;
      cb += (0.82 - 0.45 * warmBorder) * border * 0.52;

      buf[idx] = clamp01(cr);
      buf[idx + 1] = clamp01(cg);
      buf[idx + 2] = clamp01(cb);
      buf[idx + 3] = edgeAlpha;
    }
  }

  // 2. Globe atmospheric outer halo + dark sapphire ocean body
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - cx) / globeR;
      const dy = (y + 0.5 - cy) / globeR;
      const r2 = dx * dx + dy * dy;
      const r = Math.sqrt(r2);
      const idx = (y * size + x) * 4;

      if (r >= 0.975 && r <= 1.28) {
        const falloff = Math.exp(-Math.pow((r - 0.99) / 0.085, 2));
        const ang = Math.atan2(-dy, dx);
        const sunAng = Math.atan2(Math.sin(ang - 0.72), Math.cos(ang - 0.72));
        const sunW = Math.exp(-(sunAng * sunAng) / 0.42);
        addScreen(buf, idx, 0.08, 0.68, 0.98, falloff * 0.34 * (1 - sunW * 0.35));
        addScreen(buf, idx, 1.0, 0.58, 0.16, falloff * 0.62 * sunW);
      }

      if (r > 1.006) continue;

      const z = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));
      const mask = 1 - smoothstep(0.99, 1.004, r);

      // Sun from upper-right-front
      const diff = clamp01(dx * 0.62 - dy * 0.56 + z * 0.55);
      const spec = Math.pow(clamp01(dx * 0.45 - dy * 0.45 + z * 0.77), 16) * 0.16;

      // Deep ocean navy -> sapphire
      let sr = 0.015 + 0.045 * diff + spec * 0.25;
      let sg = 0.068 + 0.155 * diff + spec * 0.75;
      let sb = 0.175 + 0.295 * diff + spec * 1.0;

      // Subtle stylized landmass tint
      const n1 = Math.sin(dx * 3.1 + z * 1.4 + 0.6) * Math.cos(dy * 2.7 - dx * 0.9);
      const n2 = Math.sin((dx - dy) * 2.2 - z * 0.8) * 0.5;
      const land = smoothstep(0.22, 0.48, n1 + n2 * 0.55) * (0.28 + 0.72 * diff);
      sr += 0.04 * land;
      sg += 0.24 * land;
      sb += 0.31 * land;

      // Inner Fresnel rim glow (cool cyan on dark side, warm gold on sunrise side)
      const fresnel = Math.pow(1 - z, 3.0);
      const sunRimW = Math.pow(clamp01(dx * 0.72 - dy * 0.69), 2.1);
      sr += fresnel * (0.09 + 0.91 * sunRimW) * 0.85;
      sg += fresnel * (0.78 - 0.16 * sunRimW) * 0.85;
      sb += fresnel * (0.98 - 0.72 * sunRimW) * 0.85;

      blendOver(buf, idx, clamp01(sr), clamp01(sg), clamp01(sb), mask * 0.98);
    }
  }

  // 3. Refined thin cyan latitude & longitude graticule (clipped naturally by depth)
  const lw = size * 0.0028;
  const latitudes = [-55, -27.5, 0, 27.5, 55];
  for (const lat of latitudes) {
    const isEq = lat === 0;
    const steps = 100;
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const lon = -180 + (360 * i) / steps;
      const p = projectPoint(lat, lon, tiltDeg, rotDeg);
      const sx = cx + p.x * globeR;
      const sy = cy - p.y * globeR;
      if (prev && (p.z > -0.02 || prev.z > -0.02)) {
        const zAvg = Math.max(0, (p.z + prev.z) * 0.5);
        const alpha = (isEq ? 0.68 : 0.36) * (0.28 + 0.72 * zAvg);
        const col = isEq ? [0.36, 0.90, 1.0] : [0.22, 0.78, 0.98];
        drawCrispSegment(buf, size, prev.sx, prev.sy, sx, sy, isEq ? lw * 1.15 : lw * 0.9, lw * 2.2, col, alpha);
      }
      prev = { sx, sy, z: p.z };
    }
  }

  const longitudes = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180];
  for (const lon of longitudes) {
    const steps = 64;
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const lat = -90 + (180 * i) / steps;
      const p = projectPoint(lat, lon, tiltDeg, rotDeg);
      const sx = cx + p.x * globeR;
      const sy = cy - p.y * globeR;
      if (prev && (p.z > -0.02 || prev.z > -0.02)) {
        const zAvg = Math.max(0, (p.z + prev.z) * 0.5);
        const alpha = 0.32 * (0.24 + 0.76 * zAvg);
        drawCrispSegment(buf, size, prev.sx, prev.sy, sx, sy, lw * 0.85, lw * 2.0, [0.22, 0.78, 0.98], alpha);
      }
      prev = { sx, sy, z: p.z };
    }
  }

  // 4. Crisp globe rim + glowing amber sunrise arc hugging the upper-right limb
  const rimSteps = 160;
  let prevRim = null;
  for (let i = 0; i <= rimSteps; i++) {
    const a = (i / rimSteps) * Math.PI * 2;
    const sx = cx + Math.cos(a) * globeR;
    const sy = cy - Math.sin(a) * globeR;
    if (prevRim) {
      const sunDiff = Math.atan2(Math.sin(a - 0.74), Math.cos(a - 0.74));
      const sunW = Math.exp(-(sunDiff * sunDiff) / 0.36);
      const col = [
        0.22 + 0.78 * sunW,
        0.84 - 0.08 * sunW,
        1.0 - 0.62 * sunW,
      ];
      drawCrispSegment(
        buf,
        size,
        prevRim.sx,
        prevRim.sy,
        sx,
        sy,
        lw * (1.1 + 1.15 * sunW),
        lw * (2.6 + 4.5 * sunW),
        col,
        0.52 + 0.48 * sunW
      );
    }
    prevRim = { sx, sy };
  }

  // Subtle detached outer golden-amber sunrise arc hugging upper-right edge
  const sunArcSteps = 72;
  let prevSun = null;
  for (let i = 0; i <= sunArcSteps; i++) {
    const t = i / sunArcSteps;
    const a = 0.02 + t * 1.48; // cleanly spans right (0°) to top (~85°)
    const r = globeR * 1.095;
    const sx = cx + Math.cos(a) * r;
    const sy = cy - Math.sin(a) * r;
    if (prevSun) {
      const taper = Math.sin(t * Math.PI);
      const col = [1.0, 0.64 + 0.24 * taper, 0.22 + 0.25 * taper];
      drawCrispSegment(
        buf,
        size,
        prevSun.sx,
        prevSun.sy,
        sx,
        sy,
        lw * (0.4 + 1.1 * taper),
        lw * (2.5 + 3.5 * taper),
        col,
        taper * 0.92
      );
    }
    prevSun = { sx, sy };
  }

  // 5. Well-spaced signal arc & crisp pulsing news nodes
  const mainP = projectPoint(22, 6, tiltDeg, rotDeg);     // near upper-left-center (very clear!)
  const node2P = projectPoint(28, 72, tiltDeg, rotDeg);   // right mid-high
  const node3P = projectPoint(-28, 34, tiltDeg, rotDeg);  // lower-center

  const mainNode = { x: cx + mainP.x * globeR, y: cy - mainP.y * globeR };
  const node2 = { x: cx + node2P.x * globeR, y: cy - node2P.y * globeR };
  const node3 = { x: cx + node3P.x * globeR, y: cy - node3P.y * globeR };

  // Delicate curved arc from mainNode to node2
  const arcSteps = 44;
  let prevArc = null;
  for (let i = 0; i <= arcSteps; i++) {
    const t = i / arcSteps;
    const lat = 22 + (28 - 22) * t + Math.sin(t * Math.PI) * 14;
    const lon = 6 + (72 - 6) * t;
    const alt = 1 + Math.sin(t * Math.PI) * 0.14;
    const p = projectPoint(lat, lon, tiltDeg, rotDeg);
    const sx = cx + p.x * globeR * alt;
    const sy = cy - p.y * globeR * alt;
    if (prevArc) {
      const alpha = 0.28 + 0.58 * Math.sin(t * Math.PI);
      drawCrispSegment(buf, size, prevArc.sx, prevArc.sy, sx, sy, lw * 0.85, lw * 2.5, [1.0, 0.72, 0.28], alpha);
    }
    prevArc = { sx, sy };
  }

  // Delicate curved arc from mainNode to node3
  let prevArc2 = null;
  for (let i = 0; i <= arcSteps; i++) {
    const t = i / arcSteps;
    const lat = 22 + (-28 - 22) * t;
    const lon = 6 + (34 - 6) * t;
    const alt = 1 + Math.sin(t * Math.PI) * 0.08;
    const p = projectPoint(lat, lon, tiltDeg, rotDeg);
    const sx = cx + p.x * globeR * alt;
    const sy = cy - p.y * globeR * alt;
    if (prevArc2) {
      const alpha = 0.18 + 0.42 * Math.sin(t * Math.PI);
      drawCrispSegment(buf, size, prevArc2.sx, prevArc2.sy, sx, sy, lw * 0.7, lw * 1.8, [0.32, 0.90, 1.0], alpha);
    }
    prevArc2 = { sx, sy };
  }

  // Concentric pulse rings around main node
  for (const ring of [
    { radius: size * 0.052, alpha: 0.65, w: lw * 0.95 },
    { radius: size * 0.088, alpha: 0.34, w: lw * 0.72 },
  ]) {
    const rs = 64;
    let prevR = null;
    for (let i = 0; i <= rs; i++) {
      const a = (i / rs) * Math.PI * 2;
      const sx = mainNode.x + Math.cos(a) * ring.radius;
      const sy = mainNode.y + Math.sin(a) * ring.radius;
      if (prevR) {
        drawCrispSegment(buf, size, prevR.sx, prevR.sy, sx, sy, ring.w, lw * 2.0, [1.0, 0.66, 0.24], ring.alpha);
      }
      prevR = { sx, sy };
    }
  }

  // Secondary cyan beacons
  drawBeacon(buf, size, node2.x, node2.y, size * 0.011, size * 0.036, [0.92, 0.99, 1.0], [0.22, 0.85, 1.0], 0.95);
  drawBeacon(buf, size, node3.x, node3.y, size * 0.009, size * 0.030, [0.90, 0.99, 1.0], [0.22, 0.82, 1.0], 0.85);

  // Primary amber-white pulsing beacon
  drawBeacon(buf, size, mainNode.x, mainNode.y, size * 0.020, size * 0.068, [1.0, 0.98, 0.92], [1.0, 0.56, 0.12], 1.0);

  return buf;
}

function downsample(srcBuf, srcSize, dstSize) {
  const out = Buffer.alloc(dstSize * dstSize * 4);
  const scale = srcSize / dstSize;

  for (let y = 0; y < dstSize; y++) {
    const sy0 = Math.floor(y * scale);
    const sy1 = Math.min(srcSize, Math.ceil((y + 1) * scale));
    for (let x = 0; x < dstSize; x++) {
      const sx0 = Math.floor(x * scale);
      const sx1 = Math.min(srcSize, Math.ceil((x + 1) * scale));

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      let count = 0;

      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * srcSize + sx) * 4;
          const a = clamp01(srcBuf[i + 3]);
          rSum += clamp01(srcBuf[i]) * a;
          gSum += clamp01(srcBuf[i + 1]) * a;
          bSum += clamp01(srcBuf[i + 2]) * a;
          aSum += a;
          count++;
        }
      }

      const outIdx = (y * dstSize + x) * 4;
      const avgA = aSum / count;
      if (aSum > 1e-6) {
        out[outIdx] = Math.round(clamp01(rSum / aSum) * 255);
        out[outIdx + 1] = Math.round(clamp01(gSum / aSum) * 255);
        out[outIdx + 2] = Math.round(clamp01(bSum / aSum) * 255);
        out[outIdx + 3] = Math.round(clamp01(avgA) * 255);
      }
    }
  }
  return out;
}

function main() {
  fs.mkdirSync(buildDir, { recursive: true });

  const masterSize = 512;
  console.log(`Rendering ${masterSize}x${masterSize} master icon...`);
  const master = renderMaster(masterSize);

  const sizes = [256, 64, 48, 32, 16];
  const frames = sizes.map((size) => {
    const rgba = downsample(master, masterSize, size);
    const png = encodePng(size, size, rgba);
    return { size, png };
  });

  const pngPath = path.join(buildDir, 'icon.png');
  fs.writeFileSync(pngPath, frames[0].png);

  const icoPath = path.join(buildDir, 'icon.ico');
  const icoBuf = encodeIco(frames);
  fs.writeFileSync(icoPath, icoBuf);

  console.log(`Generated ${pngPath} (${frames[0].png.length} bytes)`);
  console.log(`Generated ${icoPath} (${icoBuf.length} bytes, sizes: ${sizes.join('/')})`);
}

main();
