import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'src', 'assets', 'earth');
const tmpDir = path.join(projectRoot, 'scripts', '.tmp-earth');

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ASSETS = [
  {
    name: 'earth-day-4k.jpg',
    targetW: 4096,
    targetH: 2048,
    minW: 2048,
    quality: 90,
    urls: [
      'https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg',
      'https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg',
      'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg',
      'https://fastly.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg',
    ],
  },
  {
    name: 'earth-night-4k.jpg',
    targetW: 4096,
    targetH: 2048,
    minW: 2048,
    quality: 90,
    urls: [
      'https://www.solarsystemscope.com/textures/download/8k_earth_nightmap.jpg',
      'https://www.solarsystemscope.com/textures/download/2k_earth_nightmap.jpg',
      'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg',
      'https://fastly.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg',
    ],
  },
  {
    name: 'earth-clouds-2k.jpg',
    targetW: 2048,
    targetH: 1024,
    minW: 1024,
    quality: 84,
    urls: [
      'https://www.solarsystemscope.com/textures/download/2k_earth_clouds.jpg',
      'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/textures/planets/earth_clouds_1024.png',
      'https://fastly.jsdelivr.net/gh/mrdoob/three.js@dev/examples/textures/planets/earth_clouds_1024.png',
    ],
  },
  {
    name: 'earth-bump-2k.jpg',
    targetW: 2048,
    targetH: 1024,
    minW: 1024,
    quality: 85,
    urls: [
      'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png',
      'https://fastly.jsdelivr.net/npm/three-globe/example/img/earth-topology.png',
      'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/textures/planets/earth_normal_2048.jpg',
    ],
  },
];

function runPs(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  if (res.status !== 0) {
    throw new Error(`PowerShell error (${res.status}): ${(res.stderr || res.stdout || '').trim()}`);
  }
  return (res.stdout || '').trim();
}

function isImageMagic(buf) {
  if (!buf || buf.length < 16) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return true;
  }
  return false;
}

async function downloadFirstWorking(asset) {
  const errors = [];
  for (const url of asset.urls) {
    try {
      console.log(`[${asset.name}] Trying ${url} ...`);
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Referer: new URL(url).origin + '/',
        },
        signal: AbortSignal.timeout(45000),
        redirect: 'follow',
      });
      if (!res.ok) {
        errors.push(`${url} -> HTTP ${res.status}`);
        continue;
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 25000 || !isImageMagic(buf)) {
        errors.push(`${url} -> invalid image payload (${buf.length} bytes)`);
        continue;
      }
      const ext = buf[0] === 0x89 ? '.png' : '.jpg';
      const rawPath = path.join(tmpDir, `${asset.name}.raw${ext}`);
      fs.writeFileSync(rawPath, buf);
      console.log(`[${asset.name}] Downloaded ${(buf.length / 1048576).toFixed(2)} MB from ${url}`);
      return { rawPath, url };
    } catch (err) {
      errors.push(`${url} -> ${err.message}`);
    }
  }
  throw new Error(`All URLs failed for ${asset.name}:\n  - ${errors.join('\n  - ')}`);
}

function processWithSystemDrawing(rawPath, destPath, targetW, targetH, quality) {
  const esc = (s) => s.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${esc(rawPath)}')
try {
  $sw = $src.Width
  $sh = $src.Height
  # Only downscale or preserve (do not needlessly upscale if source is already targetW/smaller unless reasonable)
  $outW = [Math]::Min(${targetW}, [Math]::Max($sw, ${Math.min(targetW, 2048)}))
  $outH = [int][Math]::Round($outW * 0.5)
  $bmp = New-Object System.Drawing.Bitmap($outW, $outH, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.DrawImage($src, 0, 0, $outW, $outH)
  } finally {
    $g.Dispose()
  }
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${quality})
  $bmp.Save('${esc(destPath)}', $codec, $ep)
  $bmp.Dispose()
  Write-Output "$sw x $sh -> $outW x $outH"
} finally {
  $src.Dispose()
}
`;
  return runPs(script);
}

async function main() {
  try {
    for (const asset of ASSETS) {
      const destPath = path.join(outDir, asset.name);
      const { rawPath, url } = await downloadFirstWorking(asset);
      const info = processWithSystemDrawing(rawPath, destPath, asset.targetW, asset.targetH, asset.quality);
      const sizeMb = (fs.statSync(destPath).size / 1048576).toFixed(2);
      console.log(`[${asset.name}] Saved ${sizeMb} MB (${info}) from ${url}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log('All Earth assets downloaded and optimized successfully.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
