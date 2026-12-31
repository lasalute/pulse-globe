import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const INSTALL_DIR = 'D:\\PulseGlobe';
const EXE_NAME = 'PulseGlobe.exe';
const SHORTCUT_NAME = 'PulseGlobe 全球要闻.lnk';
const SHORTCUT_DESC = 'PulseGlobe 球览 - 全球要闻3D地球仪';

const args = new Set(process.argv.slice(2));
const skipBuild = args.has('--skip-build');
const skipInstall = args.has('--skip-install');
const installOnly = args.has('--install-only');

function runPowerShellEncoded(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  if (res.status !== 0) {
    throw new Error(`PowerShell failed (${res.status}): ${(res.stderr || res.stdout || '').trim()}`);
  }
  return (res.stdout || '').trim();
}

function runViteBuild() {
  console.log('[1/4] Building renderer bundle with Vite...');
  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const res = spawnSync(process.execPath, [viteBin, 'build'], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    throw new Error(`Vite build failed with exit code ${res.status}`);
  }
  const distIndex = path.join(projectRoot, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error(`Expected built entry not found: ${distIndex}`);
  }
}

async function runPackager() {
  console.log('[2/4] Packaging Windows x64 Electron app...');
  // Work around extract-zip@2.0.1 silently exiting early under Node 26 by using native .NET ZipFile
  const packagerEntry = require.resolve('@electron/packager');
  const unzipPath = path.join(path.dirname(packagerEntry), 'unzip.js');
  if (fs.existsSync(unzipPath)) {
    require.cache[unzipPath] = {
      id: unzipPath,
      filename: unzipPath,
      loaded: true,
      exports: {
        extractElectronZip: async (zipPath, targetDir) => {
          console.log(`Extracting ${path.basename(zipPath)} -> ${targetDir}`);
          const esc = (s) => s.replace(/'/g, "''");
          runPowerShellEncoded(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path -LiteralPath '${esc(targetDir)}') {
  Remove-Item -LiteralPath '${esc(targetDir)}' -Recurse -Force
}
[System.IO.Compression.ZipFile]::ExtractToDirectory('${esc(zipPath)}', '${esc(targetDir)}')
`);
        },
      },
    };
  }
  const packager = require('@electron/packager');
  const iconPath = path.join(projectRoot, 'build', 'icon.ico');
  const outDir = path.join(projectRoot, 'release');

  if (!fs.existsSync(iconPath)) {
    console.log('Icon missing; generating icons first...');
    const genScript = path.join(projectRoot, 'scripts', 'generate-icon.mjs');
    const genRes = spawnSync(process.execPath, [genScript], { cwd: projectRoot, stdio: 'inherit' });
    if (genRes.status !== 0) {
      throw new Error('Failed to generate application icon');
    }
  }

  const mirror = process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/';
  const options = {
    dir: projectRoot,
    out: outDir,
    name: 'PulseGlobe',
    executableName: 'PulseGlobe',
    platform: 'win32',
    arch: 'x64',
    icon: iconPath,
    asar: true,
    overwrite: true,
    prune: true,
    ignore: [
      /^\/release($|\/)/,
      /^\/src($|\/)/,
      /^\/scripts($|\/)/,
      /^\/index\.html$/,
      /^\/vite\.config\.mjs$/,
      /^\/\.git($|\/)/,
      /^\/\.vscode($|\/)/,
      /^\/tests?($|\/)/,
    ],
    download: {
      mirrorOptions: {
        mirror,
      },
    },
  };

  let appPaths;
  try {
    appPaths = await packager(options);
  } catch (firstErr) {
    console.warn(`Packager failed with mirror (${mirror}), retrying default download settings...`);
    console.warn(firstErr && firstErr.message ? firstErr.message : firstErr);
    delete options.download;
    appPaths = await packager(options);
  }

  if (!appPaths || appPaths.length === 0) {
    throw new Error('@electron/packager returned no output paths');
  }
  const packagedDir = appPaths[0];
  console.log(`Packaged output: ${packagedDir}`);
  return packagedDir;
}

function installToDDrive(packagedDir) {
  console.log(`[3/4] Installing to ${INSTALL_DIR}...`);

  const esc = (s) => s.replace(/'/g, "''");
  runPowerShellEncoded(`
$ErrorActionPreference = 'Stop'
Stop-Process -Name 'PulseGlobe' -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300
if (Test-Path -LiteralPath '${esc(INSTALL_DIR)}') {
  Remove-Item -LiteralPath '${esc(INSTALL_DIR)}' -Recurse -Force
}
New-Item -ItemType Directory -Path '${esc(INSTALL_DIR)}' -Force | Out-Null
Copy-Item -Path '${esc(path.join(packagedDir, '*'))}' -Destination '${esc(INSTALL_DIR)}' -Recurse -Force
`);

  const installedExe = path.join(INSTALL_DIR, EXE_NAME);
  if (!fs.existsSync(installedExe)) {
    throw new Error(`Installed executable not found: ${installedExe}`);
  }
  const stat = fs.statSync(installedExe);
  console.log(`Installed ${installedExe} (${stat.size} bytes)`);
  return installedExe;
}

function createDesktopShortcut(installedExe) {
  console.log('[4/4] Creating desktop shortcut...');
  const esc = (s) => s.replace(/'/g, "''");
  const psScript = `
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $desktop -or -not (Test-Path -LiteralPath $desktop)) {
  $regVal = (Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders' -Name 'Desktop').Desktop
  $desktop = [Environment]::ExpandEnvironmentVariables($regVal)
}
if (-not (Test-Path -LiteralPath $desktop)) {
  throw "Could not resolve Desktop directory: $desktop"
}
$lnkPath = Join-Path $desktop '${esc(SHORTCUT_NAME)}'
$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($lnkPath)
$sc.TargetPath = '${esc(installedExe)}'
$sc.WorkingDirectory = '${esc(INSTALL_DIR)}'
$sc.IconLocation = '${esc(installedExe)},0'
$sc.Description = '${esc(SHORTCUT_DESC)}'
$sc.Save()
Write-Output $lnkPath
`;
  const lnkPath = runPowerShellEncoded(psScript);
  if (!fs.existsSync(lnkPath)) {
    throw new Error(`Shortcut was not created at expected path: ${lnkPath}`);
  }
  const stat = fs.statSync(lnkPath);
  console.log(`Created shortcut: ${lnkPath} (${stat.size} bytes)`);
  return lnkPath;
}

async function main() {
  let packagedDir = path.join(projectRoot, 'release', 'PulseGlobe-win32-x64');
  if (!installOnly) {
    if (!skipBuild) {
      runViteBuild();
    }
    packagedDir = await runPackager();
  }
  if (!skipInstall) {
    const installedExe = installToDDrive(packagedDir);
    createDesktopShortcut(installedExe);
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error('Package/install failed:', err && err.stack ? err.stack : err);
  process.exit(1);
});
