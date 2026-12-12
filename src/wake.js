import * as THREE from "three";

const MAX_SAMPLES = 72;
const SEGMENTS_ACROSS = 3;

const WAKE_VERT = /* glsl */ `
attribute float aAlpha;
varying float vAlpha;
varying vec2 vUv;
void main() {
  vAlpha = aAlpha;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WAKE_FRAG = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  float edge = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
  float n = noise(vec2(vUv.x * 42.0, vUv.y * 7.0 - uTime * 0.45));
  float n2 = noise(vec2(vUv.x * 110.0 + 4.0, vUv.y * 15.0 + uTime * 0.3));
  float fine = smoothstep(0.30, 0.8, n * 0.6 + n2 * 0.4);
  float a = vAlpha * edge * (0.18 + fine * 0.95);
  a *= smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  gl_FragColor = vec4(uColor, a);
}
`;

export class WakeTrail {
  constructor(scene, {
    width = 6,
    life = 5.5,
    maxLength = 150,
    color = 0xdaf2ef,
    sampleInterval = 0.075,
  } = {}) {
    this.scene = scene;
    this.width = width;
    this.life = life;
    this.maxLength = maxLength;
    this.sampleInterval = sampleInterval;
    this.samples = [];
    this.lastSample = 0;
    this.time = 0;

    this.count = MAX_SAMPLES;
    const verts = MAX_SAMPLES * SEGMENTS_ACROSS;
    this.positions = new Float32Array(verts * 3);
    this.uvs = new Float32Array(verts * 2);
    this.alphas = new Float32Array(verts);
    const indices = [];
    for (let i = 0; i < MAX_SAMPLES - 1; i += 1) {
      for (let j = 0; j < SEGMENTS_ACROSS - 1; j += 1) {
        const a = i * SEGMENTS_ACROSS + j;
        const b = a + 1;
        const c = a + SEGMENTS_ACROSS;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("uv", new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(indices);
    geo.setDrawRange(0, 0);
    this.geometry = geo;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uTime: { value: 0 },
      },
      vertexShader: WAKE_VERT,
      fragmentShader: WAKE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.tmpColor = new THREE.Color(color);
  }

  setColor(color) {
    this.material.uniforms.uColor.value.set(color);
  }

  update(dt, boat, time) {
    this.time = time;
    this.material.uniforms.uTime.value = time;
    const speed = Math.abs(boat.speed ?? 0);
    const moving = speed > 0.35;
    if (moving && time - this.lastSample >= this.sampleInterval) {
      this.lastSample = time;
      const yaw = boat.yaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const strength = THREE.MathUtils.clamp(speed / 9, 0.08, 1);
      this.samples.unshift({
        x: boat.x,
        z: boat.z,
        rx: rightX,
        rz: rightZ,
        strength,
        born: time,
      });
      if (this.samples.length > MAX_SAMPLES) this.samples.length = MAX_SAMPLES;
    }

    // keep the newest sample glued to the stern as the boat moves
    if (this.samples.length) {
      const s = this.samples[0];
      s.x = boat.x;
      s.z = boat.z;
      s.strength = THREE.MathUtils.clamp(speed / 9, 0.02, 1);
    }

    const live = [];
    for (const s of this.samples) {
      const age = time - s.born;
      if (age <= this.life) live.push({ ...s, age });
    }
    this.samples = live.slice(0, MAX_SAMPLES);

    const n = this.samples.length;
    if (n < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    const pos = this.positions;
    const uv = this.uvs;
    const alpha = this.alphas;
    for (let i = 0; i < n; i += 1) {
      const s = this.samples[i];
      const t = i / Math.max(1, n - 1);
      const ageNorm = THREE.MathUtils.clamp(s.age / this.life, 0, 1);
      const spread = this.width * (0.3 + ageNorm * 1.7) * (0.7 + s.strength * 0.5);
      const wobble = Math.sin(this.time * 2.2 + i * 0.9) * spread * 0.06;
      const cx = s.x + s.rx * wobble;
      const cz = s.z + s.rz * wobble;
      const centerAlpha = (1 - ageNorm) ** 1.35 * (0.55 + s.strength * 0.5);
      for (let j = 0; j < SEGMENTS_ACROSS; j += 1) {
        const side = j - 1; // -1, 0, 1
        const idx = i * SEGMENTS_ACROSS + j;
        pos[idx * 3] = cx + s.rx * spread * side;
        pos[idx * 3 + 1] = 0.06 + ageNorm * 0.015;
        pos[idx * 3 + 2] = cz + s.rz * spread * side;
        uv[idx * 2] = t;
        uv[idx * 2 + 1] = j / (SEGMENTS_ACROSS - 1);
        alpha[idx] = centerAlpha * (side === 0 ? 1 : 0.5);
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.uv.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.setDrawRange(0, (n - 1) * (SEGMENTS_ACROSS - 1) * 6);
  }

  clear() {
    this.samples.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}

function makeSprayTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(240,255,252,0.95)");
  g.addColorStop(0.35, "rgba(218,246,240,0.55)");
  g.addColorStop(1, "rgba(200,240,235,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BowSpray {
  constructor(scene) {
    this.count = 110;
    this.positions = new Float32Array(this.count * 3);
    this.alpha = new Float32Array(this.count);
    this.sizes = new Float32Array(this.count);
    this.vel = new Float32Array(this.count * 3);
    this.age = new Float32Array(this.count);
    this.life = new Float32Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      this.age[i] = 1;
      this.life[i] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry = geo;
    this.texture = makeSprayTexture();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSize;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying float vAlpha;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(t.rgb, t.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.acc = 0;
  }

  spawn(boat, count, speed) {
    for (let k = 0; k < count; k += 1) {
      let idx = -1;
      for (let i = 0; i < this.count; i += 1) {
        if (this.age[i] >= this.life[i]) { idx = i; break; }
      }
      if (idx < 0) return;
      const side = k % 2 === 0 ? -1 : 1;
      const rightX = Math.cos(boat.yaw);
      const rightZ = -Math.sin(boat.yaw);
      const forwardX = Math.sin(boat.yaw);
      const forwardZ = Math.cos(boat.yaw);
      const bowOffset = boat.spec.length * 0.42;
      const sx = boat.x + forwardX * bowOffset + rightX * (boat.spec.width * 0.32 + Math.random() * 2);
      const sz = boat.z + forwardZ * bowOffset + rightZ * (boat.spec.width * 0.32 + Math.random() * 2);
      this.positions[idx * 3] = sx;
      this.positions[idx * 3 + 1] = 0.25 + Math.random() * 0.5;
      this.positions[idx * 3 + 2] = sz;
      this.vel[idx * 3] = rightX * side * (2.5 + Math.random() * 4) + forwardX * (1 + Math.random() * 2);
      this.vel[idx * 3 + 1] = 1.2 + Math.random() * 2.6;
      this.vel[idx * 3 + 2] = rightZ * side * (2.5 + Math.random() * 4) + forwardZ * (1 + Math.random() * 2);
      this.age[idx] = 0;
      this.life[idx] = 0.45 + Math.random() * 0.65;
      this.sizes[idx] = 0.7 + Math.random() * 1.8;
      this.alpha[idx] = 0.5 + Math.random() * 0.4;
    }
  }

  update(dt, boat, time) {
    const speed = Math.abs(boat.speed || 0);
    if (speed > 1.6) {
      this.acc += dt * (7 + speed * 2.8);
      const spawn = Math.floor(this.acc);
      this.acc -= spawn;
      if (spawn > 0) this.spawn(boat, Math.min(spawn, 6), speed);
    }
    for (let i = 0; i < this.count; i += 1) {
      if (this.age[i] >= this.life[i]) {
        this.alpha[i] = 0;
        continue;
      }
      this.age[i] += dt;
      // Clamp: age can overshoot life by dt, and (negative) ** 1.5 is NaN.
      const t = Math.min(1, this.age[i] / this.life[i]);
      this.vel[i * 3 + 1] -= 7.5 * dt;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.positions[i * 3 + 1] < 0.05) {
        this.positions[i * 3 + 1] = 0.05;
        this.vel[i * 3 + 1] *= -0.15;
      }
      this.alpha[i] = (1 - t) ** 1.5 * 0.8;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
