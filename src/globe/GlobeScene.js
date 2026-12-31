import * as THREE from 'three';
import { createEarthTextures } from './earthTextures.js';
import { getCategoryMeta } from '../utils/format.js';

const GLOBE_RADIUS = 100;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function latLngToVec3(lat, lng, radius = GLOBE_RADIUS, target = new THREE.Vector3()) {
  const phi = (90 - lat) * DEG2RAD;
  const theta = (lng + 180) * DEG2RAD;
  const sinPhi = Math.sin(phi);
  target.set(
    -radius * sinPhi * Math.cos(theta),
    radius * Math.cos(phi),
    radius * sinPhi * Math.sin(theta)
  );
  return target;
}

// Accurate astronomical subsolar point (UTC -> declination + equation of time)
function getRealSunInfo(date = new Date()) {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / 86400000;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  // Declination in degrees (Spencer's formula)
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const declDeg = declRad * RAD2DEG;

  // Equation of time in minutes
  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const utcMinutes =
    date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  let subsolarLng = (720 - utcMinutes - eqTimeMin) / 4;
  while (subsolarLng > 180) subsolarLng -= 360;
  while (subsolarLng < -180) subsolarLng += 360;

  return {
    declDeg,
    subsolarLng,
    dir: latLngToVec3(declDeg, subsolarLng, 1).normalize(),
  };
}

function shortestLngDelta(from, to) {
  let d = ((to - from + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

// Frame the opening globe on the real-time terminator closest to Eurasia/East Asia
// so BOTH sunlit Earth (day ocean/continents/clouds) AND glowing night city lights appear immediately.
function getInitialCameraLng(subsolarLng) {
  const anchorLng = 95;
  const termA = subsolarLng + 90;
  const termB = subsolarLng - 90;
  const dA = Math.abs(shortestLngDelta(termA, anchorLng));
  const dB = Math.abs(shortestLngDelta(termB, anchorLng));
  const chosenTerm = dA <= dB ? termA : termB;
  // Center right near the solar terminator so the opening view shows a dramatic
  // ~50% sunlit Blue Marble hemisphere and ~50% glowing Black Marble night hemisphere.
  let lng = chosenTerm + Math.sign(shortestLngDelta(chosenTerm, anchorLng)) * 2;
  while (lng > 180) lng -= 360;
  while (lng < -180) lng += 360;
  return lng;
}

function sphericalAngleDeg(lat1, lng1, lat2, lng2) {
  const p1 = lat1 * DEG2RAD;
  const p2 = lat2 * DEG2RAD;
  const dl = (lng2 - lng1) * DEG2RAD;
  const cosC =
    Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl);
  return Math.acos(Math.max(-1, Math.min(1, cosC))) * RAD2DEG;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

const EARTH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNightMap;
  uniform sampler2D uSpecMap;
  uniform sampler2D uBumpMap;
  uniform sampler2D uBorderMap;
  uniform vec3 uSunDir;
  uniform float uUseTerminator;
  uniform float uZoomLevel;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 Ngeom = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    vec3 dayTex = texture2D(uDayMap, vUv).rgb;
    vec3 nightTex = texture2D(uNightMap, vUv).rgb;
    float oceanMask = texture2D(uSpecMap, vUv).r;
    vec4 borderTex = texture2D(uBorderMap, vUv);

    // Subtle mountain relief normal perturbation from bundled topography heightmap
    vec2 stepUv = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    float hC = texture2D(uBumpMap, vUv).r;
    float hR = texture2D(uBumpMap, vUv + vec2(stepUv.x, 0.0)).r;
    float hU = texture2D(uBumpMap, vUv + vec2(0.0, stepUv.y)).r;
    vec3 upAxis = abs(Ngeom.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 T = normalize(cross(upAxis, Ngeom));
    vec3 B = normalize(cross(Ngeom, T));
    float bumpStrength = (1.0 - oceanMask) * mix(1.6, 2.8, uZoomLevel);
    vec3 N = normalize(Ngeom - T * (hR - hC) * bumpStrength - B * (hU - hC) * bumpStrength);

    float ndlGeom = dot(Ngeom, L);
    float ndl = dot(N, L);
    float fresnel = pow(1.0 - max(dot(Ngeom, V), 0.0), 3.4);

    // Isolate crisp golden/white NASA Black Marble city lights from dark blue ambient terrain
    float warmth = max(nightTex.r - nightTex.b * 0.68, 0.0);
    float nightLum = dot(nightTex, vec3(0.299, 0.587, 0.114));
    float cityMask = smoothstep(0.025, 0.18, nightTex.r * 1.15 + warmth * 2.2);
    vec3 cityLights =
      vec3(1.0, 0.72, 0.28) * pow(max(warmth * 2.7, 0.0), 0.88) * 1.12 +
      nightTex * cityMask * 2.85 +
      vec3(1.0, 0.92, 0.72) * smoothstep(0.24, 0.72, nightLum) * 1.15;
    // Keep open ocean free of spurious city glow
    cityLights *= 1.0 - smoothstep(0.55, 0.95, oceanMask) * 0.82;

    // Vivid linear NASA Blue Marble daylight base (output will be properly tone-mapped + sRGB encoded!)
    vec3 dayRich = dayTex * vec3(1.06, 1.08, 1.14);

    vec3 finalCol;
    if (uUseTerminator > 0.5) {
      float dayFactor = smoothstep(-0.16, 0.18, ndlGeom);
      // Realistic golden-rose twilight ribbon right along solar terminator
      float twilightBand = exp(-pow((ndlGeom - 0.01) / 0.105, 2.0));

      // Sunlit side: crisp vivid daylight + mountain topographic shading
      float diffuse = 0.20 + 1.55 * max(ndl, 0.0);
      vec3 litDay = dayRich * diffuse;

      // Crisp ocean specular solar glint
      vec3 H = normalize(L + V);
      float specPow = mix(46.0, 68.0, uZoomLevel);
      float spec = pow(max(dot(Ngeom, H), 0.0), specPow) * oceanMask * smoothstep(0.0, 0.22, ndlGeom);
      litDay += vec3(1.0, 0.98, 0.94) * spec * 0.55;

      // Subtle moonlit indigo-navy continents & deep ocean on night side so Earth reads cleanly
      vec3 moonBase = dayRich * mix(vec3(0.045, 0.072, 0.135), vec3(0.018, 0.032, 0.072), oceanMask);
      float lightFade = smoothstep(0.12, -0.10, ndlGeom);
      vec3 litNight = moonBase + cityLights * (0.28 + 0.92 * lightFade);

      finalCol = mix(litNight, litDay, dayFactor);

      // Subtle sunset / sunrise atmospheric scatter ribbon
      vec3 duskCol = mix(vec3(0.95, 0.38, 0.12), vec3(0.24, 0.52, 0.95), clamp(ndlGeom * 4.5 + 0.55, 0.0, 1.0));
      finalCol += duskCol * twilightBand * (0.095 + 0.085 * oceanMask);
    } else {
      // Uniform bright satellite view + subtle city lights
      vec3 headL = normalize(V * 0.72 + vec3(0.32, 0.42, 0.18));
      float d = 0.65 + 0.95 * max(dot(N, headL), 0.0);
      finalCol = dayRich * d + cityLights * 0.22;
      vec3 H = normalize(headL + V);
      float spec = pow(max(dot(Ngeom, H), 0.0), 48.0) * oceanMask;
      finalCol += vec3(0.85, 0.93, 1.0) * spec * 0.24;
    }

    // Crisp 50m country borders gently appear as you zoom into a region
    float borderVis = borderTex.a * mix(0.05, 0.38, smoothstep(0.08, 0.80, uZoomLevel));
    vec3 borderCol = uUseTerminator > 0.5
      ? mix(vec3(0.22, 0.48, 0.82), vec3(0.75, 0.90, 1.0), smoothstep(-0.15, 0.25, ndlGeom))
      : vec3(0.72, 0.88, 1.0);
    finalCol = mix(finalCol, borderCol, clamp(borderVis, 0.0, 0.50));

    // Realistic ISS-style Rayleigh blue atmospheric limb scatter
    float sunRimBoost = uUseTerminator > 0.5 ? (0.18 + 0.92 * smoothstep(-0.32, 0.42, ndlGeom)) : 0.78;
    vec3 rimCol = mix(vec3(0.08, 0.34, 0.88), vec3(0.32, 0.68, 1.0), smoothstep(-0.08, 0.45, ndlGeom));
    finalCol += rimCol * fresnel * 0.58 * sunRimBoost;

    gl_FragColor = vec4(finalCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D uCloudsMap;
  uniform vec3 uSunDir;
  uniform float uUseTerminator;
  uniform float uZoomLevel;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    float raw = texture2D(uCloudsMap, vUv).r;
    // Fade extreme polar pinch distortion cleanly
    float polarFade = smoothstep(0.03, 0.14, vUv.y) * smoothstep(0.97, 0.86, vUv.y);
    float density = smoothstep(0.20, 0.82, raw) * polarFade;
    if (density < 0.01) discard;

    float ndl = dot(N, L);
    float zoomFade = mix(0.84, 0.30, smoothstep(0.45, 1.0, uZoomLevel));

    vec3 col;
    float alpha;
    if (uUseTerminator > 0.5) {
      float dayLit = smoothstep(-0.18, 0.26, ndl);
      float twilight = exp(-pow((ndl - 0.01) / 0.11, 2.0));
      vec3 dayCol = vec3(1.12, 1.15, 1.22);
      vec3 duskCol = vec3(1.0, 0.52, 0.24);
      vec3 nightCol = vec3(0.06, 0.10, 0.20);
      col = mix(nightCol, dayCol, dayLit);
      col = mix(col, duskCol, twilight * 0.45);
      // Keep night hemisphere clouds very subtle so Black Marble city lights shine crisply
      alpha = density * mix(0.065, 0.56, dayLit) * zoomFade;
    } else {
      col = vec3(0.95, 0.97, 1.0);
      alpha = density * 0.32 * zoomFade;
    }

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ATMOS_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMOS_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uUseTerminator;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float edge = clamp(dot(-vNormal, V), 0.0, 1.0);
    float intensity = pow(clamp(edge / 0.46, 0.0, 1.0), 3.4);
    float sunFactor = uUseTerminator > 0.5
      ? (0.24 + 0.76 * smoothstep(-0.35, 0.55, dot(vNormal, normalize(uSunDir))))
      : 0.72;
    vec3 col = mix(vec3(0.06, 0.32, 0.88), vec3(0.32, 0.72, 1.0), intensity);
    gl_FragColor = vec4(col, intensity * 0.68 * sunFactor);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ARC_VERT = /* glsl */ `
  attribute float aProgress;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uPhase;
  varying float vProgress;
  void main() {
    float head = fract(uTime * uSpeed + uPhase);
    float dist = fract(head - vProgress);
    float pulse = exp(-dist * 8.0);
    float tail = smoothstep(0.0, 0.14, vProgress) * smoothstep(1.0, 0.86, vProgress);
    float baseAlpha = 0.22 * tail;
    float alpha = (baseAlpha + pulse * 0.85 * tail) * uOpacity;
    vec3 col = mix(uColor, vec3(0.96, 0.98, 1.0), pulse * 0.65);
    gl_FragColor = vec4(col, alpha);
  }
`;

export class GlobeScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.width = Math.max(container.clientWidth, 1);
    this.height = Math.max(container.clientHeight, 1);

    // Real-time sun framing so both daylight Earth and night city lights show on launch
    this.sunInfo = getRealSunInfo();
    this.camLat = 23;
    this.camLng = getInitialCameraLng(this.sunInfo.subsolarLng);
    this.camDist = 315;
    this.targetCamDist = 315;
    this.minDist = 158;
    this.maxDist = 440;
    this.defaultView = {
      lat: 23,
      lng: this.camLng,
      dist: 315,
    };

    // Inertia & interaction state
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.velLat = 0;
    this.velLng = 0;
    this.autoRotatePausedByUI = false;
    this.lastInteractionMs = 0;
    this.flyAnim = null;

    // Smooth camera view offset for Sidebar / ReaderDrawer / TimelineBar
    this.targetInset = { left: 316, right: 0, top: 48, bottom: 72 };
    this.currentOffset = { x: -158, y: 10 };

    // Layer toggles
    this.showArcs = true;
    this.showTerminator = true;
    this.showClouds = true;

    // Data & 3-tier LOD state
    this.items = [];
    this.beacons = [];
    this.arcObjects = [];
    this.hoveredId = null;
    this.selectedId = null;
    this.tempHoverInjectedId = null;

    this.lodTier = 'global';
    this.visibleBeaconIds = new Set();
    this.clusterCounts = new Map(); // id -> count of stories represented by this beacon
    this.angDistMap = new Map(); // id -> angular distance from cam center
    this.regionItems = [];
    this.focusRegionLabel = '全球';
    this.lastLodCam = { lat: 999, lng: 999, dist: 999 };
    this.lastViewEmitMs = 0;
    this.lastEmittedTier = null;
    this.lastEmittedCount = -1;
    this.lastEmittedRegion = '';

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(-9, -9);
    this.tempVec = new THREE.Vector3();
    this.tempCamDir = new THREE.Vector3();

    this.clock = new THREE.Clock();
    this.disposed = false;
    this.lastSunUpdate = 0;

    this._initRenderer();
    this._initScene();
    this._bindEvents();
    this._updateCamera();
    this._recomputeLod(true, false);
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.callbacks.onError) this.callbacks.onError('WebGL 上下文暂时丢失，正在恢复…');
    });
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, this.width / this.height, 1, 2400);

    // 1. Refined sparse pinprick starfield
    const starCount = 1400;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 740 + Math.random() * 760;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      if (tint > 0.86) {
        starCol[i * 3] = 0.72; starCol[i * 3 + 1] = 0.86; starCol[i * 3 + 2] = 1.0;
      } else if (tint > 0.76) {
        starCol[i * 3] = 1.0; starCol[i * 3 + 1] = 0.90; starCol[i * 3 + 2] = 0.74;
      } else {
        const b = 0.45 + Math.pow(Math.random(), 1.6) * 0.52;
        starCol[i * 3] = b; starCol[i * 3 + 1] = b * 1.02; starCol[i * 3 + 2] = Math.min(1, b * 1.08);
      }
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 1.35,
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.scene.add(new THREE.Points(starGeo, this.starMat));

    // 2. Photorealistic Earth sphere with real 4K satellite day/night maps & 50m borders
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createEarthTextures({
      maxAnisotropy: maxAniso,
      onLoaded: (bundle, key, tex) => {
        if (this.disposed) return;
        if (key === 'dayMap') this.earthUniforms.uDayMap.value = tex;
        else if (key === 'nightMap') this.earthUniforms.uNightMap.value = tex;
        else if (key === 'bumpMap') this.earthUniforms.uBumpMap.value = tex;
        else if (key === 'cloudsMap') this.cloudUniforms.uCloudsMap.value = tex;
      },
    });

    this.earthUniforms = {
      uDayMap: { value: this.textures.dayMap },
      uNightMap: { value: this.textures.nightMap },
      uSpecMap: { value: this.textures.specMap },
      uBumpMap: { value: this.textures.bumpMap },
      uBorderMap: { value: this.textures.borderMap },
      uSunDir: { value: this.sunInfo.dir.clone() },
      uUseTerminator: { value: this.showTerminator ? 1.0 : 0.0 },
      uZoomLevel: { value: 0.0 },
    };
    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 128, 96);
    const earthMat = new THREE.ShaderMaterial({
      uniforms: this.earthUniforms,
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
    });
    this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.scene.add(this.earthMesh);

    // 3. Drifting 3D cloud layer sphere
    this.cloudUniforms = {
      uCloudsMap: { value: this.textures.cloudsMap },
      uSunDir: { value: this.sunInfo.dir.clone() },
      uUseTerminator: { value: this.showTerminator ? 1.0 : 0.0 },
      uZoomLevel: { value: 0.0 },
    };
    const cloudGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.0085, 96, 64);
    const cloudMat = new THREE.ShaderMaterial({
      uniforms: this.cloudUniforms,
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.scene.add(this.cloudMesh);

    // 4. Tight realistic Rayleigh outer atmosphere halo
    this.atmosUniforms = {
      uSunDir: { value: this.sunInfo.dir.clone() },
      uUseTerminator: { value: this.showTerminator ? 1.0 : 0.0 },
    };
    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.078, 64, 48);
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: this.atmosUniforms,
      vertexShader: ATMOS_VERT,
      fragmentShader: ATMOS_FRAG,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(atmosGeo, atmosMat));

    // 5. Containers for beacons and relationship arcs
    this.beaconGroup = new THREE.Group();
    this.scene.add(this.beaconGroup);
    this.arcGroup = new THREE.Group();
    this.scene.add(this.arcGroup);

    // Refined compact geometries for clean uncrowded beacons
    this.sharedDotGeo = new THREE.SphereGeometry(0.72, 14, 12);
    this.sharedHitGeo = new THREE.SphereGeometry(3.8, 8, 8);
    this.sharedRingGeo = new THREE.RingGeometry(1.05, 1.42, 28);
    this.sharedPillarGeo = new THREE.CylinderGeometry(0.06, 0.16, 1, 8, 1, true);
    this.sharedPillarGeo.translate(0, 0.5, 0);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      if (e.button !== 0) return;
      this.isDragging = true;
      this.dragMoved = false;
      this.flyAnim = null;
      this.velLat = 0;
      this.velLng = 0;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
      this.lastInteractionMs = performance.now();
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {}
      dom.classList.add('is-dragging');
    };

    this._onPointerMove = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (this.isDragging) {
        const dx = e.clientX - this.lastPtr.x;
        const dy = e.clientY - this.lastPtr.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) this.dragMoved = true;
        this.lastPtr.x = e.clientX;
        this.lastPtr.y = e.clientY;

        const sens = 0.22 * clamp((this.camDist - 85) / 220, 0.18, 1.1);
        this.camLng -= dx * sens;
        this.camLat = clamp(this.camLat + dy * sens, -80, 80);
        this.velLng = -dx * sens * 0.62;
        this.velLat = dy * sens * 0.62;
        this.lastInteractionMs = performance.now();
        return;
      }

      const picked = this._pickBeacon();
      const pickedId = picked ? picked.item.id : null;
      if (pickedId !== this.hoveredId) {
        this.setHovered(pickedId);
        if (this.callbacks.onHover) this.callbacks.onHover(picked ? picked.item : null);
      }
      dom.style.cursor = picked ? 'pointer' : '';
    };

    this._onPointerUp = (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      dom.classList.remove('is-dragging');
      try {
        if (dom.hasPointerCapture(e.pointerId)) {
          dom.releasePointerCapture(e.pointerId);
        }
      } catch {}
      this.lastInteractionMs = performance.now();

      if (!this.dragMoved) {
        const picked = this._pickBeacon();
        if (picked && this.callbacks.onSelect) {
          this.callbacks.onSelect(picked.item);
        }
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      this.flyAnim = null;
      const step = Math.sign(e.deltaY) * Math.min(0.16, Math.max(0.065, Math.abs(e.deltaY) * 0.00095));
      this.targetCamDist = clamp(this.targetCamDist * (1 + step), this.minDist, this.maxDist);
      this.lastInteractionMs = performance.now();
    };

    this._onDblClick = () => {
      this.resetView();
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('pointercancel', this._onPointerUp);
    dom.addEventListener('wheel', this._onWheel, { passive: false });
    dom.addEventListener('dblclick', this._onDblClick);

    this.resizeObserver = new ResizeObserver(() => this._handleResize());
    this.resizeObserver.observe(this.container);
  }

  _handleResize() {
    this.width = Math.max(this.container.clientWidth, 1);
    this.height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this._applyViewOffset();
  }

  _applyViewOffset() {
    const dx = (this.targetInset.left - this.targetInset.right) * 0.5;
    const dy = (this.targetInset.top - this.targetInset.bottom) * 0.42;
    this.currentOffset.x += (-dx - this.currentOffset.x) * 0.14;
    this.currentOffset.y += (-dy - this.currentOffset.y) * 0.14;
    this.camera.setViewOffset(
      this.width,
      this.height,
      this.currentOffset.x,
      this.currentOffset.y,
      this.width,
      this.height
    );
    this.camera.updateProjectionMatrix();
  }

  setViewportInsets({ left = 0, right = 0, top = 48, bottom = 72 } = {}) {
    this.targetInset = { left, right, top, bottom };
  }

  setPausedByUI(paused) {
    this.autoRotatePausedByUI = paused;
  }

  setShowArcs(show) {
    this.showArcs = !!show;
    this.arcGroup.visible = this.showArcs;
  }

  setShowTerminator(show) {
    this.showTerminator = !!show;
    const val = this.showTerminator ? 1.0 : 0.0;
    this.earthUniforms.uUseTerminator.value = val;
    this.cloudUniforms.uUseTerminator.value = val;
    this.atmosUniforms.uUseTerminator.value = val;
  }

  setShowClouds(show) {
    this.showClouds = !!show;
    this.cloudMesh.visible = this.showClouds;
  }

  setHovered(itemId) {
    const nextId = itemId || null;
    if (this.hoveredId === nextId) return;

    // Remove previously temp-injected hidden beacon (e.g. from Sidebar hover)
    if (
      this.tempHoverInjectedId &&
      this.tempHoverInjectedId !== nextId &&
      this.tempHoverInjectedId !== this.selectedId
    ) {
      this.visibleBeaconIds.delete(this.tempHoverInjectedId);
      this.tempHoverInjectedId = null;
    }

    this.hoveredId = nextId;

    // Temporarily reveal a hidden beacon when hovering from Sidebar without reshuffling LOD
    if (nextId && !this.visibleBeaconIds.has(nextId)) {
      this.visibleBeaconIds.add(nextId);
      this.tempHoverInjectedId = nextId;
    }
  }

  setSelected(itemId) {
    if (this.selectedId !== (itemId || null)) {
      this.selectedId = itemId || null;
      this._recomputeLod(true);
    }
  }

  zoomIn() {
    this.flyAnim = null;
    this.targetCamDist = clamp(this.targetCamDist * 0.77, this.minDist, this.maxDist);
    this.lastInteractionMs = performance.now();
  }

  zoomOut() {
    this.flyAnim = null;
    this.targetCamDist = clamp(this.targetCamDist * 1.28, this.minDist, this.maxDist);
    this.lastInteractionMs = performance.now();
  }

  resetView() {
    this.sunInfo = getRealSunInfo();
    this.defaultView.lng = getInitialCameraLng(this.sunInfo.subsolarLng);
    this.flyTo(this.defaultView.lat, this.defaultView.lng, {
      dist: this.defaultView.dist,
      duration: 950,
    });
  }

  flyTo(lat, lng, options = {}) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const dist = options.dist != null
      ? clamp(options.dist, this.minDist, this.maxDist)
      : Math.min(this.camDist, 225);
    const duration = options.duration != null ? options.duration : 980;
    this.velLat = 0;
    this.velLng = 0;
    this.targetCamDist = dist;
    this.lastInteractionMs = performance.now();
    this.flyAnim = {
      startTime: performance.now(),
      duration,
      fromLat: this.camLat,
      fromLng: this.camLng,
      fromDist: this.camDist,
      toLat: clamp(lat, -78, 78),
      deltaLng: shortestLngDelta(this.camLng, lng),
      toDist: dist,
    };
  }

  setNewsItems(items = []) {
    this.items = items;
    this._clearMarkersAndArcs();

    const upVec = new THREE.Vector3(0, 1, 0);

    items.forEach((item, idx) => {
      const loc = item.location || {};
      const lat = Number.isFinite(loc.displayLat) ? loc.displayLat : loc.lat;
      const lng = Number.isFinite(loc.displayLng) ? loc.displayLng : loc.lng;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const catMeta = getCategoryMeta(item.category);
      const color = new THREE.Color(item.isBreaking ? '#fb7185' : catMeta.color);
      const surfacePos = latLngToVec3(lat, lng, GLOBE_RADIUS + 0.25);
      const normal = surfacePos.clone().normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(upVec, normal);

      const group = new THREE.Group();
      group.position.copy(surfacePos);
      group.quaternion.copy(quat);

      // Refined crisp core dot
      const dotMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
      });
      const dot = new THREE.Mesh(this.sharedDotGeo, dotMat);
      const baseScale = item.isBreaking ? 1.15 : 0.78 + (item.importance || 50) / 220;
      dot.scale.setScalar(baseScale);
      group.add(dot);

      // Delicate thin vertical stem (visible only on breaking/focused pins)
      const pillarH = item.isBreaking ? 4.4 : 3.2;
      const pillarMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillar = new THREE.Mesh(this.sharedPillarGeo, pillarMat);
      pillar.scale.set(1, pillarH, 1);
      group.add(pillar);

      // Delicate pulse ring (visible only on breaking/focused pins)
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.sharedRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.16;
      group.add(ring);

      // Invisible hit target
      const hitMesh = new THREE.Mesh(
        this.sharedHitGeo,
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.beaconId = item.id;
      group.add(hitMesh);

      this.beaconGroup.add(group);
      this.beacons.push({
        item,
        group,
        dot,
        ring,
        pillar,
        hitMesh,
        lat,
        lng,
        basePos: surfacePos,
        baseNormal: normal,
        baseScale,
        basePillarH: pillarH,
        isBreaking: !!item.isBreaking,
        importance: item.importance || 50,
        color,
        phase: (idx * 0.73) % (Math.PI * 2),
        visOpacity: 0,
      });

      // Build animated 3D relationship arcs
      const related = Array.isArray(item.relatedLocations) ? item.relatedLocations : [];
      if (related.length > 0) {
        const startVec = latLngToVec3(lat, lng, GLOBE_RADIUS + 0.4);
        related.slice(0, 2).forEach((rel, rIdx) => {
          if (!Number.isFinite(rel.lat) || !Number.isFinite(rel.lng)) return;
          const endVec = latLngToVec3(rel.lat, rel.lng, GLOBE_RADIUS + 0.4);
          const dist = startVec.distanceTo(endVec);
          if (dist < 4) return;

          const mid = startVec.clone().add(endVec).multiplyScalar(0.5);
          const arcHeight = GLOBE_RADIUS + Math.min(54, dist * 0.28 + 8);
          mid.normalize().multiplyScalar(arcHeight);

          const curve = new THREE.QuadraticBezierCurve3(startVec, mid, endVec);
          const pts = curve.getPoints(48);
          const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const progress = new Float32Array(pts.length);
          for (let i = 0; i < pts.length; i++) progress[i] = i / (pts.length - 1);
          arcGeo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));

          const arcMat = new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: color.clone() },
              uTime: { value: 0 },
              uOpacity: { value: 0.0 },
              uSpeed: { value: 0.22 + (idx % 5) * 0.03 },
              uPhase: { value: (idx * 0.37 + rIdx * 0.45) % 1 },
            },
            vertexShader: ARC_VERT,
            fragmentShader: ARC_FRAG,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const line = new THREE.Line(arcGeo, arcMat);
          this.arcGroup.add(line);
          this.arcObjects.push({ itemId: item.id, line, mat: arcMat });
        });
      }
    });

    this._recomputeLod(true);
  }

  _clearMarkersAndArcs() {
    for (const b of this.beacons) {
      b.dot.material.dispose();
      b.ring.material.dispose();
      b.pillar.material.dispose();
      b.hitMesh.material.dispose();
      this.beaconGroup.remove(b.group);
    }
    this.beacons = [];

    for (const a of this.arcObjects) {
      a.line.geometry.dispose();
      a.mat.dispose();
      this.arcGroup.remove(a.line);
    }
    this.arcObjects = [];
  }

  _recomputeLod(force = false, emit = true) {
    if (!force) {
      const movedDeg = sphericalAngleDeg(this.camLat, this.camLng, this.lastLodCam.lat, this.lastLodCam.lng);
      const zoomMoved = Math.abs(this.camDist - this.lastLodCam.dist);
      if (movedDeg < 2.2 && zoomMoved < 4) return;
    }
    this.lastLodCam = { lat: this.camLat, lng: this.camLng, dist: this.camDist };

    // Determine tier with slight hysteresis
    let tier = 'global';
    if (this.camDist < 194 || (this.lodTier === 'local' && this.camDist < 202)) {
      tier = 'local';
    } else if (this.camDist < 252 || (this.lodTier === 'regional' && this.camDist < 260)) {
      tier = 'regional';
    }
    this.lodTier = tier;

    const maxConeDeg = tier === 'global' ? 180 : tier === 'regional' ? 46 : 24;
    const minSpacingDeg = tier === 'global' ? 9.5 : tier === 'regional' ? 3.2 : 0.55;
    const maxVisible = tier === 'global' ? 28 : tier === 'regional' ? 44 : 75;

    const inCone = [];
    const angMap = new Map();
    for (const b of this.beacons) {
      const ang = sphericalAngleDeg(this.camLat, this.camLng, b.lat, b.lng);
      angMap.set(b.item.id, ang);
      const isFocus = b.item.id === this.hoveredId || b.item.id === this.selectedId;
      if (ang <= maxConeDeg || isFocus) {
        inCone.push({ b, ang, isFocus });
      }
    }
    this.angDistMap = angMap;

    // Sort candidates: focused first, then importance + breaking (+ slight center preference when zoomed)
    inCone.sort((a, b) => {
      const scoreA =
        (a.isFocus ? 1000 : 0) +
        a.b.importance +
        (a.b.isBreaking ? 10 : 0) +
        (tier !== 'global' ? (maxConeDeg - a.ang) * 0.25 : 0);
      const scoreB =
        (b.isFocus ? 1000 : 0) +
        b.b.importance +
        (b.b.isBreaking ? 10 : 0) +
        (tier !== 'global' ? (maxConeDeg - b.ang) * 0.25 : 0);
      return scoreB - scoreA;
    });

    const selected = [];
    const clusterCounts = new Map();
    const visibleIds = new Set();
    let globalAsiaCount = 0;
    const maxGlobalAsia = 9;

    for (const entry of inCone) {
      const { b, isFocus } = entry;
      const isAsia = b.item.location?.continent === 'asia';
      // Keep Global View balanced worldwide so Asia doesn't dominate the 28 global beacons
      if (tier === 'global' && !isFocus && isAsia && globalAsiaCount >= maxGlobalAsia) {
        let nearest = null;
        let bestD = Infinity;
        for (const s of selected) {
          const d = sphericalAngleDeg(b.lat, b.lng, s.lat, s.lng);
          if (d < bestD) { bestD = d; nearest = s; }
        }
        if (nearest && bestD < 26) {
          clusterCounts.set(nearest.item.id, (clusterCounts.get(nearest.item.id) || 1) + 1);
        }
        continue;
      }

      let tooCloseTo = null;
      if (!isFocus) {
        for (const s of selected) {
          const d = sphericalAngleDeg(b.lat, b.lng, s.lat, s.lng);
          if (d < minSpacingDeg) {
            tooCloseTo = s;
            break;
          }
        }
      }

      if (tooCloseTo) {
        clusterCounts.set(tooCloseTo.item.id, (clusterCounts.get(tooCloseTo.item.id) || 1) + 1);
        continue;
      }

      if (selected.length < maxVisible || isFocus) {
        selected.push(b);
        visibleIds.add(b.item.id);
        clusterCounts.set(b.item.id, 1);
        if (isAsia) globalAsiaCount += 1;
      } else {
        // Assign to nearest already-selected beacon for cluster count
        let nearest = null;
        let bestD = Infinity;
        for (const s of selected) {
          const d = sphericalAngleDeg(b.lat, b.lng, s.lat, s.lng);
          if (d < bestD) {
            bestD = d;
            nearest = s;
          }
        }
        if (nearest && bestD < minSpacingDeg * 1.9) {
          clusterCounts.set(nearest.item.id, (clusterCounts.get(nearest.item.id) || 1) + 1);
        }
      }
    }

    this.visibleBeaconIds = visibleIds;
    this.clusterCounts = clusterCounts;

    // Regional items list for sidebar viewport sync
    const regionItems = inCone
      .filter((x) => x.ang <= maxConeDeg)
      .map((x) => x.b.item)
      .sort((a, b) => (b.importance || 0) - (a.importance || 0));
    this.regionItems = tier === 'global' ? [...this.items] : regionItems;

    // Compute dominant focus region label weighted by proximity to camera center
    let focusLabel = '全球';
    if (tier !== 'global') {
      const countryCounts = new Map();
      const contCounts = new Map();
      for (const entry of inCone) {
        if (entry.ang > maxConeDeg) continue;
        const proxW = 1 / (1 + entry.ang * 0.22);
        const it = entry.b.item;
        const c = it.location?.country;
        const cont = it.location?.continentLabel;
        if (c) countryCounts.set(c, (countryCounts.get(c) || 0) + proxW);
        if (cont && cont !== '全球') contCounts.set(cont, (contCounts.get(cont) || 0) + proxW);
      }
      if (tier === 'local' && countryCounts.size > 0) {
        focusLabel = [...countryCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      } else if (contCounts.size > 0) {
        focusLabel = [...contCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      } else {
        focusLabel = '当前区域';
      }
    }
    this.focusRegionLabel = focusLabel;

    // Ambient arc budget: lively yet clean cross-border arcs (up to 6)
    const ambientIds = new Set();
    for (const s of selected) {
      if (ambientIds.size >= 6) break;
      if (s.item.relatedLocations?.length > 0 && (s.isBreaking || s.importance >= 72)) {
        ambientIds.add(s.item.id);
      }
    }
    this.ambientArcIds = ambientIds;

    // Emit view change throttled when tier / count / region meaningfully changes
    const now = performance.now();
    if (
      emit &&
      this.callbacks.onViewChange &&
      (force ||
        tier !== this.lastEmittedTier ||
        this.regionItems.length !== this.lastEmittedCount ||
        focusLabel !== this.lastEmittedRegion ||
        now - this.lastViewEmitMs > 180)
    ) {
      this.lastViewEmitMs = now;
      this.lastEmittedTier = tier;
      this.lastEmittedCount = this.regionItems.length;
      this.lastEmittedRegion = focusLabel;
      this.callbacks.onViewChange(this.getViewState());
    }
  }

  getViewState() {
    const zoomLevel = clamp((300 - this.camDist) / (300 - 132), 0, 1);
    return {
      camDist: this.camDist,
      zoomLevel,
      tier: this.lodTier,
      visibleCount: this.visibleBeaconIds.size,
      totalCount: this.items.length,
      regionItems: this.regionItems,
      focusRegionLabel: this.focusRegionLabel,
    };
  }

  _pickBeacon() {
    if (this.beacons.length === 0) return null;
    const activeHits = this.beacons
      .filter((b) => this.visibleBeaconIds.has(b.item.id) || b.visOpacity > 0.25)
      .map((b) => b.hitMesh);
    if (!activeHits.length) return null;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(activeHits, false);
    if (!hits.length) return null;
    const camPos = this.camera.position;
    for (const hit of hits) {
      const b = this.beacons.find((x) => x.item.id === hit.object.userData.beaconId);
      if (!b) continue;
      this.tempCamDir.subVectors(camPos, b.basePos).normalize();
      if (b.baseNormal.dot(this.tempCamDir) > 0.08) return b;
    }
    return null;
  }

  _updateCamera() {
    while (this.camLng > 180) this.camLng -= 360;
    while (this.camLng < -180) this.camLng += 360;
    latLngToVec3(this.camLat, this.camLng, this.camDist, this.camera.position);
    this.camera.lookAt(0, 0, 0);
  }

  getProjectedPoints() {
    const camPos = this.camera.position;
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.5;

    const centerNdc = this.tempVec.set(0, 0, 0).project(this.camera);
    const globeCenterX = (centerNdc.x + 1) * halfW;
    const globeCenterY = (-centerNdc.y + 1) * halfH;
    const fovRad = this.camera.fov * DEG2RAD;
    const dist = camPos.length();
    const sinAlpha = Math.min(0.99, GLOBE_RADIUS / dist);
    const globeRadiusPx = (Math.tan(Math.asin(sinAlpha)) / Math.tan(fovRad * 0.5)) * halfH;

    const points = [];
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      if (!this.visibleBeaconIds.has(b.item.id)) continue;

      this.tempCamDir.subVectors(camPos, b.basePos).normalize();
      const dot = b.baseNormal.dot(this.tempCamDir);
      if (dot <= 0.12) continue;

      this.tempVec.copy(b.basePos).project(this.camera);
      if (this.tempVec.z > 1) continue;
      const sx = (this.tempVec.x + 1) * halfW;
      const sy = (-this.tempVec.y + 1) * halfH;

      points.push({
        item: b.item,
        x: sx,
        y: sy,
        facing: dot,
        clusterCount: this.clusterCounts.get(b.item.id) || 1,
        angDistFromCenter: this.angDistMap.get(b.item.id) || 0,
        isHovered: b.item.id === this.hoveredId,
        isSelected: b.item.id === this.selectedId,
      });
    }

    const zoomLevel = clamp((300 - this.camDist) / (300 - 132), 0, 1);
    return {
      points,
      globeCenterX,
      globeCenterY,
      globeRadiusPx,
      width: this.width,
      height: this.height,
      camDist: this.camDist,
      zoomLevel,
      tier: this.lodTier,
      visibleCount: this.visibleBeaconIds.size,
      totalCount: this.items.length,
      focusRegionLabel: this.focusRegionLabel,
    };
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());

    const elapsed = this.clock.getElapsedTime();
    const now = performance.now();

    // Update real-time solar vector every 30s
    if (now - this.lastSunUpdate > 30000) {
      this.sunInfo = getRealSunInfo();
      this.earthUniforms.uSunDir.value.copy(this.sunInfo.dir);
      this.cloudUniforms.uSunDir.value.copy(this.sunInfo.dir);
      this.atmosUniforms.uSunDir.value.copy(this.sunInfo.dir);
      this.lastSunUpdate = now;
    }

    // Active flyTo vs damped zoom + inertia drag + gentle idle spin
    if (this.flyAnim) {
      const t = Math.min(1, (now - this.flyAnim.startTime) / this.flyAnim.duration);
      const e = easeInOutCubic(t);
      this.camLat = this.flyAnim.fromLat + (this.flyAnim.toLat - this.flyAnim.fromLat) * e;
      this.camLng = this.flyAnim.fromLng + this.flyAnim.deltaLng * e;
      this.camDist = this.flyAnim.fromDist + (this.flyAnim.toDist - this.flyAnim.fromDist) * e;
      this.targetCamDist = this.camDist;
      if (t >= 1) this.flyAnim = null;
    } else {
      // Smooth damped wheel/button zoom
      this.camDist += (this.targetCamDist - this.camDist) * 0.14;

      if (!this.isDragging) {
        if (Math.abs(this.velLng) > 0.004 || Math.abs(this.velLat) > 0.004) {
          this.camLng += this.velLng;
          this.camLat = clamp(this.camLat + this.velLat, -80, 80);
          this.velLng *= 0.92;
          this.velLat *= 0.92;
        } else if (!this.autoRotatePausedByUI && now - this.lastInteractionMs > 5000) {
          // Very gentle idle orbital drift
          this.camLng -= 0.022;
        }
      }
    }

    const zoomLevel = clamp((300 - this.camDist) / (300 - 132), 0, 1);
    this.earthUniforms.uZoomLevel.value = zoomLevel;
    this.cloudUniforms.uZoomLevel.value = zoomLevel;

    // Slow realistic eastward cloud drift
    this.cloudMesh.rotation.y = elapsed * 0.0045;

    this._applyViewOffset();
    this._updateCamera();
    this._recomputeLod(false);

    // Scale beacons inversely with zoom so zoomed-in city views look crisp and surgical
    const zoomPinScale = clamp((this.camDist - 85) / 230, 0.22, 0.96);
    const hasFocus = !!(this.hoveredId || this.selectedId);

    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      const isVisible = this.visibleBeaconIds.has(b.item.id);
      const isFocused = b.item.id === this.hoveredId || b.item.id === this.selectedId;
      const targetVis = isVisible ? 1 : 0;
      b.visOpacity += (targetVis - b.visOpacity) * 0.16;

      if (b.visOpacity < 0.015) {
        b.group.visible = false;
        continue;
      }
      b.group.visible = true;

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * (b.isBreaking ? 3.8 : 2.0) + b.phase);
      const dotOpacity = (isFocused ? 1.0 : hasFocus ? 0.58 : 0.92) * b.visOpacity;
      b.dot.material.opacity = dotOpacity;

      const desiredDotScale = b.baseScale * zoomPinScale * (isFocused ? 1.65 : 1.0);
      b.dot.scale.setScalar(b.dot.scale.x + (desiredDotScale - b.dot.scale.x) * 0.2);

      // Pulse ring ONLY on breaking, hovered, or selected beacons (reduces clutter drastically)
      const showRing = isFocused || b.isBreaking;
      if (showRing) {
        b.ring.visible = true;
        const rScale = zoomPinScale * (isFocused ? 1.45 + pulse * 1.15 : 1.05 + pulse * 1.2);
        b.ring.scale.setScalar(rScale);
        b.ring.material.opacity = (isFocused ? 0.88 : 0.55) * (1 - pulse * 0.55) * b.visOpacity;
      } else {
        b.ring.visible = false;
      }

      // Delicate vertical stem ONLY on breaking or focused beacons
      const showStem = isFocused || b.isBreaking;
      if (showStem) {
        b.pillar.visible = true;
        const stemH = b.basePillarH * zoomPinScale * (isFocused ? 1.75 : 1.0);
        b.pillar.scale.set(zoomPinScale, stemH, zoomPinScale);
        b.pillar.material.opacity = (isFocused ? 0.78 : 0.42) * b.visOpacity;
      } else {
        b.pillar.visible = false;
      }
    }

    // Sparse, clean animated cross-border relationship arcs
    if (this.showArcs) {
      for (let i = 0; i < this.arcObjects.length; i++) {
        const a = this.arcObjects[i];
        a.mat.uniforms.uTime.value = elapsed;
        const isFocused = a.itemId === this.hoveredId || a.itemId === this.selectedId;
        const isAmbient = this.ambientArcIds && this.ambientArcIds.has(a.itemId);
        const targetOp = isFocused
          ? 0.96
          : hasFocus
            ? (isAmbient ? 0.12 : 0.0)
            : (isAmbient ? 0.36 : 0.0);
        const cur = a.mat.uniforms.uOpacity.value;
        a.mat.uniforms.uOpacity.value = cur + (targetOp - cur) * 0.14;
        a.line.visible = a.mat.uniforms.uOpacity.value > 0.015;
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.callbacks.onFrame) {
      this.callbacks.onFrame(this.getProjectedPoints());
    }
  }

  dispose() {
    this.disposed = true;
    if (this.resizeObserver) this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    dom.removeEventListener('pointercancel', this._onPointerUp);
    dom.removeEventListener('wheel', this._onWheel);
    dom.removeEventListener('dblclick', this._onDblClick);
    this._clearMarkersAndArcs();
    this.textures.dayMap.dispose();
    this.textures.nightMap.dispose();
    this.textures.cloudsMap.dispose();
    this.textures.bumpMap.dispose();
    this.textures.specMap.dispose();
    this.textures.borderMap.dispose();
    this.sharedDotGeo.dispose();
    this.sharedHitGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedPillarGeo.dispose();
    this.renderer.dispose();
    if (dom.parentNode) dom.parentNode.removeChild(dom);
  }
}
