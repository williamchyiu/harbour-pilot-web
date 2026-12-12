import * as THREE from "three";
import { TIME_PRESETS } from "./config.js";

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;

uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uCloudLight;
uniform vec3 uCloudDark;
uniform float uNight;
uniform float uTime;
uniform float uHaze;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot * p * 2.03 + 17.7;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.58));

  // warm horizon around the sun
  vec3 flatDir = normalize(vec3(dir.x, 0.0, dir.z));
  vec3 flatSun = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  float around = pow(max(dot(flatDir, flatSun), 0.0), 6.0);
  col += uSunColor * around * pow(1.0 - h, 4.0) * 0.22;
  col += uSunColor * pow(1.0 - h, 12.0) * 0.10;

  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  float disk = smoothstep(0.99955, 0.99982, sunDot);
  float halo = pow(sunDot, 220.0) * 0.55 + pow(sunDot, 12.0) * 0.12 * mix(1.0, 0.25, uNight);
  col += uSunColor * (disk * mix(5.0, 2.2, uNight) + halo);

  // high cloud deck
  if (dir.y > 0.015) {
    vec2 p = dir.xz / (dir.y + 0.30);
    p = p * 1.35;
    float n1 = fbm(p * 1.1 + vec2(uTime * 0.0022, uTime * 0.0007));
    float n2 = fbm(p * 2.15 - vec2(uTime * 0.0014, -uTime * 0.0019));
    float n = n1 * 0.62 + n2 * 0.38;
    float cover = smoothstep(0.43, 0.64, n) * smoothstep(0.015, 0.16, dir.y);
    cover *= 1.0 - smoothstep(0.72, 0.98, dir.y) * 0.3;
    float lit = smoothstep(0.0, 1.0, around * 0.75 + pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0) * 0.55);
    vec3 cloud = mix(uCloudDark, uCloudLight, lit);
    cloud = mix(cloud, uSunColor * 1.15, lit * 0.35);
    cloud = mix(cloud, uCloudDark * 0.5, uNight * 0.85);
    col = mix(col, cloud, cover * 0.84 * (1.0 - uNight * 0.7));
  }

  // night: city glow bleeding into haze, and a slightly deeper zenith
  col += vec3(0.10, 0.055, 0.025) * uNight * pow(1.0 - h, 8.0) * 0.55;
  col = mix(col, uHorizon, uHaze * pow(1.0 - h, 3.0) * 0.20);

  // subtle dithering keeps large gradients from banding
  float dither = (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(max(col + dither, 0.0), 1.0);
}
`;

// Azimuth is a compass bearing (0 = north/+Z, 90 = east). East is -X in this world.
function sunDirection(elevationDeg, azimuthDeg) {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3(
    -Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  ).normalize();
}

function makeStars() {
  const count = 900;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const u = Math.random();
    const v = Math.random() * 0.94 + 0.03;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(v);
    const r = 2700;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    sizes[i] = 0.75 + Math.random() * 1.6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      varying float vTwinkle;
      uniform float uOpacity;
      void main() {
        vTwinkle = uOpacity;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (0.7 + vTwinkle * 0.7);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTwinkle;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), a * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  // Stars live on layer 1 so the water's reflection camera (layer 0) does not mirror them.
  points.layers.set(1);
  return points;
}

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "sky";

    this.uniforms = {
      uTop: { value: new THREE.Color(0x244568) },
      uHorizon: { value: new THREE.Color(0xf1b184) },
      uSunColor: { value: new THREE.Color(0xffb077) },
      uSunDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
      uCloudLight: { value: new THREE.Color(0xffd7ba) },
      uCloudDark: { value: new THREE.Color(0x47566b) },
      uNight: { value: 0.35 },
      uTime: { value: 0 },
      uHaze: { value: 0.5 },
    };

    const geo = new THREE.SphereGeometry(2900, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    this.group.add(this.dome);

    this.stars = makeStars();
    this.group.add(this.stars);

    // sun / moon glow sprite
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,244,220,1)");
    g.addColorStop(0.18, "rgba(255,204,150,0.75)");
    g.addColorStop(0.55, "rgba(255,160,100,0.18)");
    g.addColorStop(1, "rgba(255,140,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.glowTex = new THREE.CanvasTexture(c);
    this.glowTex.colorSpace = THREE.SRGBColorSpace;
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffd2a0,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.glow.scale.set(900, 900, 1);
    this.group.add(this.glow);

    const moonCanvas = document.createElement("canvas");
    moonCanvas.width = 256; moonCanvas.height = 256;
    const mctx = moonCanvas.getContext("2d");
    const mg = mctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    mg.addColorStop(0, "rgba(252,250,236,1)");
    mg.addColorStop(0.52, "rgba(235,241,250,0.98)");
    mg.addColorStop(0.62, "rgba(196,219,244,0.45)");
    mg.addColorStop(0.8, "rgba(155,190,230,0.10)");
    mg.addColorStop(1, "rgba(130,170,220,0)");
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    mctx.fillStyle = "rgba(155,175,195,0.28)";
    mctx.beginPath(); mctx.arc(104, 104, 18, 0, Math.PI * 2); mctx.fill();
    mctx.beginPath(); mctx.arc(152, 146, 11, 0, Math.PI * 2); mctx.fill();
    mctx.beginPath(); mctx.arc(120, 168, 8, 0, Math.PI * 2); mctx.fill();
    const moonTex = new THREE.CanvasTexture(moonCanvas);
    moonTex.colorSpace = THREE.SRGBColorSpace;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex,
      color: 0xddeaff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    }));
    this.moon.scale.set(88, 88, 1);
    this.group.add(this.moon);

    scene.add(this.group);

    // lighting rig
    this.sun = new THREE.DirectionalLight(0xffb077, 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 900;
    this.sun.shadow.camera.left = -230;
    this.sun.shadow.camera.right = 230;
    this.sun.shadow.camera.top = 230;
    this.sun.shadow.camera.bottom = -230;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.8;
    this.sunTarget = new THREE.Object3D();
    scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;
    scene.add(this.sun);

    this.hemi = new THREE.HemisphereLight(0x8098b4, 0x5b4e45, 0.55);
    scene.add(this.hemi);

    this.moonFill = new THREE.DirectionalLight(0x8fb2e8, 0);
    this.moonFill.position.set(-200, 300, 200);
    scene.add(this.moonFill);

    // Soft bounce light from the harbour onto the skyline facades.
    this.fillNorth = new THREE.DirectionalLight(0x9fc6d6, 0.3);
    this.fillNorth.position.set(-180, 140, 520);
    scene.add(this.fillNorth);
    this.fillSouth = new THREE.DirectionalLight(0x9aaec8, 0.18);
    this.fillSouth.position.set(160, 110, -520);
    scene.add(this.fillSouth);

    this.preset = null;
  }

  setPreset(id) {
    const p = TIME_PRESETS[id] || TIME_PRESETS.sunset;
    this.preset = p;
    const dir = sunDirection(p.sunElevation, p.sunAzimuth);
    this.uniforms.uTop.value.set(p.skyTop);
    this.uniforms.uHorizon.value.set(p.skyHorizon);
    this.uniforms.uSunColor.value.set(p.sunColor);
    this.uniforms.uSunDir.value.copy(dir);
    this.uniforms.uNight.value = p.night;
    if (p.night > 0.7) {
      this.uniforms.uCloudLight.value.set(0x0c1a27);
      this.uniforms.uCloudDark.value.set(0x03080e);
    } else {
      this.uniforms.uCloudLight.value.set(p.skyHorizon).lerp(new THREE.Color(p.sunColor), 0.55);
      this.uniforms.uCloudDark.value.set(p.skyTop).lerp(new THREE.Color(0x1d2a33), 0.45);
    }
    this.uniforms.uHaze.value = id === "day" ? 0.65 : id === "sunset" ? 0.8 : 0.5;

    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.set(p.ambientSky);
    this.hemi.groundColor.set(p.ambientGround);
    this.hemi.intensity = p.ambientIntensity;
    this.moonFill.intensity = id === "night" ? 0.32 : 0;
    this.fillNorth.intensity = id === "day" ? 0.18 : id === "sunset" ? 0.5 : 0.08;
    this.fillSouth.intensity = id === "day" ? 0.16 : id === "sunset" ? 0.34 : 0.05;
    this.fillNorth.color.set(id === "sunset" ? 0xffc49a : 0x9fc6d6);
    this.stars.material.uniforms.uOpacity.value = Math.max(0, (p.night - 0.65) / 0.35) * 0.9;
    this.glow.material.color.set(p.sunColor);
    this.glow.material.opacity = id === "night" ? 0.1 : 0.85;
    this.glow.scale.setScalar(id === "night" ? 120 : 780);
    this.moon.material.opacity = id === "night" ? 0.88 : 0;
    this.moon.visible = id === "night";
    this.sunDir = dir;
  }

  setQuality(level) {
    const high = level === "high";
    this.sun.castShadow = high;
    this.sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  }

  update(dt, time, camera) {
    this.uniforms.uTime.value = time;
    this.group.position.copy(camera.position);
    const sunPos = this.sunDir.clone().multiplyScalar(1200).add(camera.position);
    this.glow.position.copy(sunPos);
    this.moon.position.copy(this.sunDir).multiplyScalar(2350);
    this.updateSunTarget(camera.position);
  }

  updateSunTarget(focus) {
    // Keep the shadow frustum centred on the player, snapped to reduce shimmer.
    const step = 8;
    const fx = Math.round(focus.x / step) * step;
    const fz = Math.round(focus.z / step) * step;
    this.sunTarget.position.set(fx, 0, fz);
    this.sun.position.set(
      fx + this.sunDir.x * 450,
      Math.max(80, this.sunDir.y * 450),
      fz + this.sunDir.z * 450,
    );
    this.sunTarget.updateMatrixWorld();
  }
}
