import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { TIME_PRESETS } from "./config.js";

const WATER_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec3 vWorld;
varying vec4 vReflect;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vReflect = textureMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec4 vReflect;
varying vec2 vUv;

uniform sampler2D tDiffuse;
uniform vec3 color;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uReflection;
uniform float uWaveStrength;
uniform float uNight;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float waveH(vec2 p, float t) {
  float h = 0.0;
  h += sin(p.x * 0.055 + p.y * 0.021 + t * 0.55) * 0.55;
  h += sin(p.x * -0.031 + p.y * 0.074 + t * 0.81) * 0.35;
  h += sin(p.x * 0.15 + p.y * -0.12 + t * 1.25) * 0.12;
  h += sin(p.x * 0.31 + p.y * 0.27 + t * 1.8) * 0.045;
  return h;
}

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  float eps = 0.55;
  float h0 = waveH(p, t);
  float hx = waveH(p + vec2(eps, 0.0), t);
  float hz = waveH(p + vec2(0.0, eps), t);
  vec2 slope = vec2(h0 - hx, h0 - hz) / eps;
  vec3 n = normalize(vec3(slope.x * uWaveStrength, 1.0, slope.y * uWaveStrength));

  vec3 viewDir = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 4.2);
  fresnel = 0.055 + fresnel * 0.97;

  vec2 uv = vReflect.xy / max(vReflect.w, 0.0001);
  vec2 distort = n.xz * (0.038 / (1.0 + dist * 0.0012));
  vec3 refl = texture2D(tDiffuse, clamp(uv + distort, 0.002, 0.998)).rgb;
  refl *= mix(0.68, 0.66, uNight);

  float shallow = smoothstep(0.35, 0.95, n.y) * 0.16;
  vec3 waterCol = mix(uDeep, uShallow, 0.35 + shallow);

  float reflectMix = clamp(fresnel * uReflection, 0.0, 0.78);
  vec3 col = mix(waterCol, refl, reflectMix);
  col = mix(col, uDeep, 0.2 * (1.0 - fresnel));

  vec3 halfDir = normalize(viewDir + normalize(uSunDir));
  float ndh = max(dot(n, halfDir), 0.0);
  float spec = pow(ndh, 260.0) * 2.6 + pow(ndh, 26.0) * 0.18;
  float sparkle = smoothstep(0.90, 1.0, sin(p.x * 2.1 + t * 1.3) * sin(p.y * 1.7 - t * 1.1));
  col += uSunColor * (spec + sparkle * spec * 0.7);

  // faint whitecaps on crests, never a blanket of foam
  float crest = smoothstep(0.82, 1.15, h0);
  col = mix(col, uFoam, crest * 0.055 * (1.0 - uNight * 0.45));

  // haze toward the horizon
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.92));

  // keep deep water from becoming a black hole at night
  col += vec3(0.005, 0.016, 0.020) * uNight;

  gl_FragColor = vec4(col, 1.0);
}
`;

export class HarbourWater extends Reflector {
  constructor(renderer) {
    const geometry = new THREE.PlaneGeometry(5400, 5400);
    const size = renderer.getSize(new THREE.Vector2());
    const reflectScale = 0.5;
    super(geometry, {
      clipBias: 0.0015,
      textureWidth: Math.max(512, Math.floor(size.x * reflectScale)),
      textureHeight: Math.max(512, Math.floor(size.y * reflectScale)),
      multisample: 0,
      shader: {
        name: "HarbourWater",
        uniforms: {
          tDiffuse: { value: null },
          color: { value: new THREE.Color(0x0d4b55) },
          textureMatrix: { value: new THREE.Matrix4() },
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0, 0.2, -1) },
          uSunColor: { value: new THREE.Color(0xffb077) },
          uDeep: { value: new THREE.Color(0x061e2a) },
          uShallow: { value: new THREE.Color(0x0d4b55) },
          uFoam: { value: new THREE.Color(0xdff6ef) },
          uFogColor: { value: new THREE.Color(0xb99a86) },
          uFogDensity: { value: 0.00034 },
          uReflection: { value: 0.88 },
          uWaveStrength: { value: 0.42 },
          uNight: { value: 0.35 },
        },
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
      },
    });
    this.name = "harbour-water";
    this.rotation.x = -Math.PI / 2;
    this.position.y = 0;
    this.receiveShadow = false;
    this.renderOrder = 1;
    this.preset = TIME_PRESETS.sunset;
    this.quality = "high";
    this.size = size;
  }

  setPreset(id) {
    const p = TIME_PRESETS[id] || TIME_PRESETS.sunset;
    this.preset = p;
    const u = this.material.uniforms;
    u.uDeep.value.set(p.waterDeep);
    u.uShallow.value.set(p.waterShallow);
    u.uFogColor.value.set(p.fog);
    u.uFogDensity.value = p.fogDensity;
    u.uNight.value = p.night;
    u.uSunColor.value.set(p.sunColor);
    u.uReflection.value = id === "night" ? 0.45 : id === "sunset" ? 0.58 : 0.72;
    u.uWaveStrength.value = id === "night" ? 0.4 : id === "sunset" ? 0.84 : 0.7;
    this.material.needsUpdate = true;
  }

  setSun(sunDir) {
    this.material.uniforms.uSunDir.value.copy(sunDir);
  }

  update(time) {
    this.material.uniforms.uTime.value = time;
  }

  setQuality(level) {
    this.quality = level;
    const scale = level === "high" ? 0.55 : level === "medium" ? 0.4 : 0.28;
    const size = this.size;
    const rt = this.getRenderTarget();
    rt.setSize(
      Math.max(320, Math.floor(size.x * scale)),
      Math.max(320, Math.floor(size.y * scale)),
    );
  }

  onResize(width, height) {
    this.size.set(width, height);
    this.setQuality(this.quality);
  }
}

// Animated foam where the water meets concrete. A handful of thin strips.
export class ShoreFoam {
  constructor() {
    this.group = new THREE.Group();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.6 },
        uColor: { value: new THREE.Color(0xdff6ef) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i), b = hash(i + vec2(1,0));
          float c = hash(i + vec2(0,1)), d = hash(i + vec2(1,1));
          return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
        }
        void main() {
          float edge = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
          float bands = noise(vec2(vUv.x * 48.0, vUv.y * 5.0 - uTime * 0.22));
          float lace = smoothstep(0.46, 0.82, bands) * smoothstep(0.35, 0.0, abs(vUv.y - 0.5));
          float pulse = 0.62 + 0.38 * sin(uTime * 0.9 + vUv.x * 27.0);
          float a = (edge * 0.3 + lace * 0.5) * uOpacity * pulse;
          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  addStrip(x, z, length, width, rotation = 0) {
    const geo = new THREE.PlaneGeometry(width, length);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotation;
    mesh.position.set(x, 0.055, z);
    mesh.renderOrder = 2;
    this.group.add(mesh);
    return mesh;
  }

  update(time) {
    this.material.uniforms.uTime.value = time;
  }

  setPreset(p) {
    this.material.uniforms.uColor.value.set(p.foam ?? 0xdff6ef);
    this.material.uniforms.uOpacity.value = p.night > 0.5 ? 0.4 : 0.62;
  }
}
