import * as THREE from "three";
import { VESSELS, WORLD } from "./config.js";
import { KNOTS_TO_MPS, angleDifference, clamp, damp, moveToward } from "./rules.js";
import { BowSpray, WakeTrail } from "./wake.js";

const GLOW_TEX = (() => {
  let shared = null;
  const make = () => {
    if (shared) return shared;
    const c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(255,255,255,0.8)");
    g.addColorStop(0.55, "rgba(255,255,255,0.2)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    shared = new THREE.CanvasTexture(c);
    shared.colorSpace = THREE.SRGBColorSpace;
    return shared;
  };
  return make;
})();

export class Boat {
  constructor(assets, key, {
    isPlayer = false,
    x = 0,
    z = 0,
    yaw = 0,
    scale = 1,
    // Real light sources are reserved for the boat you drive (or show off in the menu):
    // every extra light makes every material in the scene more expensive and adding
    // or removing one forces all shaders to recompile, which hitches the frame.
    lights = isPlayer,
  } = {}) {
    this.hasLights = lights;
    this.assets = assets;
    this.key = key;
    this.spec = VESSELS[key];
    if (!this.spec) throw new Error(`Unknown vessel: ${key}`);
    const template = assets.boat(key);
    if (!template) throw new Error(`Missing GLB for ${key}`);

    this.isPlayer = isPlayer;
    this.isAI = !isPlayer;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.speed = 0;
    this.throttle = 0;
    this.steer = 0;
    this.phase = Math.random() * Math.PI * 2;
    this.pitch = 0;
    this.roll = 0;
    this.time = 0;
    this.collisionAt = -100;
    this.searchlightOn = false;
    this.night = 0;
    this.scale = scale;

    this.root = new THREE.Group();
    this.root.position.set(x, 0, z);
    this.root.rotation.y = yaw;
    this.root.name = `boat:${key}`;

    this.visual = new THREE.Group();
    this.visual.scale.setScalar(scale);
    this.root.add(this.visual);

    this.model = template.clone(true);
    this.model.rotation.y = this.spec.headingOffset || 0;
    this.model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = true;
      }
    });
    this.visual.add(this.model);

    // Collision hull: a capsule along the keel.
    this.hullRadius = this.spec.width * 0.5;
    this.hullHalf = Math.max(0, this.spec.length * 0.5 - this.hullRadius);
    this.mass = this.spec.length * this.spec.width;
    this.bumpAt = -100;
    this.avoid = 0;
    this.visual.position.y = -this.spec.draft;

    this.buildLights();
    const effectsHost = new THREE.Group();
    this.wake = new WakeTrail(effectsHost, {
      width: this.spec.width,
      life: 5.2,
      maxLength: this.spec.length * 7,
      color: 0xd8f2ee,
    });
    this.spray = isPlayer ? new BowSpray(effectsHost) : null;
    this.scene = null;
    this._tempTarget = new THREE.Vector3();
  }

  attach(scene) {
    this.scene = scene;
    scene.add(this.root);
    // Three's add() reparents the mesh away from the temporary effects host.
    if (this.wake) scene.add(this.wake.mesh);
    if (this.spray) scene.add(this.spray.points);
  }

  buildLights() {
    const spec = this.spec;
    const L = spec.length;
    const W = spec.width;
    const deckY = Math.max(2.4, spec.height * 0.36);
    const lightMat = (color) => new THREE.MeshStandardMaterial({
      color: 0x222222,
      emissive: color,
      emissiveIntensity: 2.2,
      roughness: 0.3,
      metalness: 0.2,
    });
    this.navGroup = new THREE.Group();
    // Bow is +Z and up is +Y, so the boat's port (left) side is local +X.
    const navs = [
      { color: 0xff3b30, x: W * 0.42, y: deckY, z: L * 0.34, port: true },
      { color: 0x2cff9a, x: -W * 0.42, y: deckY, z: L * 0.34, port: false },
      { color: 0xffffff, x: 0, y: deckY * 1.12, z: -L * 0.44 },
    ];
    this.navSprites = [];
    for (const n of navs) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lightMat(n.color));
      bulb.position.set(n.x, n.y, n.z);
      this.navGroup.add(bulb);
      const mat = new THREE.SpriteMaterial({
        map: GLOW_TEX(),
        color: n.color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(bulb.position);
      sprite.scale.set(2.6, 2.6, 1);
      this.navGroup.add(sprite);
      this.navSprites.push(sprite);
    }
    this.visual.add(this.navGroup);

    this.cabinGlow = null;
    if (this.hasLights) {
      // a soft cabin glow, only visible after dark
      this.cabinGlow = new THREE.PointLight(0xffc982, 0, 26, 2);
      this.cabinGlow.position.set(0, deckY + 1.2, -L * 0.05);
      this.root.add(this.cabinGlow);
    }

    if (this.hasLights) {
      this.searchlight = new THREE.SpotLight(0xfff0d0, 0, 100, Math.PI / 12, 0.8, 1.2);
      this.searchlight.position.set(0, deckY + 2.2, L * 0.32);
      this.searchlightTarget = new THREE.Object3D();
      this.searchlightTarget.position.set(0, 0.5, L * 0.95);
      this.root.add(this.searchlightTarget);
      this.searchlight.target = this.searchlightTarget;
      this.root.add(this.searchlight);
    }
    this.setNight(0);
  }

  setVisible(visible) {
    this.root.visible = visible;
    if (this.wake) this.wake.mesh.visible = visible;
    if (this.spray) this.spray.points.visible = visible;
  }

  setNight(nightFactor) {
    this.night = nightFactor;
    for (const s of this.navSprites) {
      s.material.opacity = 0.1 + nightFactor * 0.6;
      s.visible = nightFactor > 0.05;
    }
    if (this.cabinGlow) this.cabinGlow.intensity = nightFactor * 1.8;
    if (this.searchlight) {
      this.searchlight.intensity = nightFactor > 0.5 ? 18 : 0;
    }
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  // Starboard. Turning to starboard decreases yaw.
  get right() {
    return new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  get speedRatio() {
    return clamp(Math.abs(this.speed) / Math.max(0.001, this.spec.maxKnots), 0, 1.3);
  }

  get knots() {
    return this.speed;
  }

  reset(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.speed = 0;
    this.throttle = 0;
    this.steer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = yaw;
    if (this.wake) this.wake.clear();
  }

  update(dt, {
    throttle = 0,
    steer = 0,
    maxKnots = this.spec.maxKnots,
    boost = false,
    colliders = [],
    bounds = true,
    time = 0,
  } = {}) {
    this.time = time;
    const spec = this.spec;
    const throttleTarget = clamp(throttle, -1, 1);
    this.throttle = damp(this.throttle, throttleTarget, 3.2, dt);
    this.steer = damp(this.steer, clamp(steer, -1, 1), 4.2, dt);

    const cap = Math.max(2, maxKnots);
    const accel = spec.accel * (boost ? 1.35 : 1);
    const prev = this.speed;

    if (this.throttle > 0.02) {
      if (this.speed < cap) this.speed = Math.min(cap, this.speed + this.throttle * accel * dt);
    } else if (this.throttle < -0.02) {
      this.speed += this.throttle * accel * 0.58 * dt;
    }
    const idleDrag = 0.12 + Math.abs(this.speed) * 0.055;
    this.speed = moveToward(this.speed, 0, idleDrag * dt);
    // Above the cap (zone change, boost ending, tight AI turn) bleed speed off smoothly.
    if (this.speed > cap) this.speed = damp(this.speed, cap, 1.4, dt);
    this.speed = Math.max(this.speed, -spec.reverseKnots);

    // Positive steer = starboard (screen right in the chase camera) = decreasing yaw.
    const speedFactor = clamp(0.32 + Math.abs(this.speed) / 7, 0.32, 1);
    const highSpeedDamp = 1 - clamp(Math.abs(this.speed) / Math.max(1, cap), 0, 1) * 0.18;
    const reverseSign = this.speed < -0.2 ? -1 : 1;
    this.yaw -= this.steer * spec.turn * 0.66 * speedFactor * highSpeedDamp * reverseSign * dt;
    this.yaw = (this.yaw + Math.PI * 4) % (Math.PI * 2);

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const v = this.speed * KNOTS_TO_MPS;
    this.x += fwdX * v * dt;
    this.z += fwdZ * v * dt;

    // East-west harbour channel wraps seamlessly in a loop; north/south shores are concrete seawalls.
    let hit = false;
    this.lastWrapDeltaX = 0;
    const margin = Math.max(4, spec.width * 0.55);
    if (bounds) {
      const wrapX = WORLD.wrapX || 1060;
      const spanX = wrapX * 2;
      if (this.x > wrapX) {
        this.x -= spanX;
        this.lastWrapDeltaX = -spanX;
        this.wake?.clear();
      } else if (this.x < -wrapX) {
        this.x += spanX;
        this.lastWrapDeltaX = spanX;
        this.wake?.clear();
      }
      const shoreMarginZ = Math.max(margin, Math.abs(fwdZ) * this.hullHalf + this.hullRadius);
      if (this.z < -304 + shoreMarginZ) { this.z = -304 + shoreMarginZ; hit = true; }
      if (this.z > 304 - shoreMarginZ) { this.z = 304 - shoreMarginZ; hit = true; }
    }

    // 3-point hull capsule (stern, midship, bow) against axis-aligned pier, ship, and buoy colliders
    const radius = Math.max(3, spec.width * 0.48);
    const samples = this.hullHalf > 1 ? [-this.hullHalf, 0, this.hullHalf] : [0];
    for (const c of colliders) {
      for (const off of samples) {
        const px = this.x + fwdX * off;
        const pz = this.z + fwdZ * off;
        const insideX = px > c.minX - radius && px < c.maxX + radius;
        const insideZ = pz > c.minZ - radius && pz < c.maxZ + radius;
        if (!insideX || !insideZ) continue;
        // push out along the shallowest axis
        const dxLeft = px - (c.minX - radius);
        const dxRight = (c.maxX + radius) - px;
        const dzTop = pz - (c.minZ - radius);
        const dzBottom = (c.maxZ + radius) - pz;
        const min = Math.min(dxLeft, dxRight, dzTop, dzBottom);
        if (min === dxLeft) this.x -= dxLeft;
        else if (min === dxRight) this.x += dxRight;
        else if (min === dzTop) this.z -= dzTop;
        else this.z += dzBottom;
        hit = true;
      }
    }
    if (hit) {
      this.speed *= 0.42;
      if (this.time - this.collisionAt > 1.2) this.collisionAt = this.time;
    }

    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;

    const accelValue = (this.speed - prev) / Math.max(dt, 0.001);
    const speedNorm = clamp(Math.abs(this.speed) / Math.max(1, cap), 0, 1);
    const lift = (this.key === "hovercraft" ? 0.55 : 0.14) * speedNorm + Math.sin(this.time * 1.1 + this.phase) * spec.bob * 0.35 * (1 - speedNorm * 0.55);
    const wavePitch = Math.sin(this.time * 0.82 + this.x * 0.008) * 0.014 * (1 - speedNorm * 0.5);
    const waveRoll = Math.sin(this.time * 0.68 + this.z * 0.009 + this.phase) * 0.022 * (1 - speedNorm * 0.4);
    const pitchTarget = clamp(-accelValue * 0.0038, -0.05, 0.05) + wavePitch;
    const rollTarget = this.steer * speedNorm * THREE.MathUtils.degToRad(spec.roll) * 0.72 + waveRoll;
    this.pitch = damp(this.pitch, pitchTarget, 3.2, dt);
    this.roll = damp(this.roll, rollTarget, 3.6, dt);
    this.visual.position.y = -spec.draft + lift;
    this.visual.rotation.x = this.pitch;
    this.visual.rotation.z = this.roll;

    if (this.wake) this.wake.update(dt, this, time);
    if (this.spray) this.spray.update(dt, this, time);
  }

  steerTo(targetX, targetZ, dt, {
    throttle = 1,
    maxKnots = this.spec.maxKnots,
    arriveRadius = 20,
    colliders = [],
    boost = false,
    time = 0,
    avoidSteer = 0,
    avoidThrottle = 1,
  } = {}) {
    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, dz);
    const diff = angleDifference(desired, this.yaw);
    // diff > 0 means the target is to port, which needs a port (negative) steer.
    const steer = clamp(-diff * 1.9 + avoidSteer, -1, 1);
    let throttle2 = throttle;
    const arrive = dist < arriveRadius ? clamp(dist / arriveRadius, 0.2, 1) : 1;
    throttle2 *= arrive;
    // Ease off for tight turns so AI boats do not carve huge circles.
    const turnScale = clamp(1.15 - Math.abs(diff) * 0.5, 0.5, 1);
    const cap = Math.max(3, maxKnots * turnScale * arrive * clamp(avoidThrottle, 0.15, 1));
    if (avoidThrottle < 0.2) throttle2 = Math.min(throttle2, 0);
    this.update(dt, { throttle: throttle2, steer, maxKnots: cap, boost, colliders, time });
    return { dist, diff };
  }

  consumeCollision() {
    const late = this.time - this.collisionAt < 0.2;
    if (late) this.collisionAt = -100;
    return late;
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    if (this.wake) {
      if (this.wake.mesh.parent) this.wake.mesh.parent.remove(this.wake.mesh);
      this.wake.dispose();
    }
    if (this.spray) {
      if (this.spray.points.parent) this.spray.points.parent.remove(this.spray.points);
      this.spray.dispose();
    }
    this.model.traverse((obj) => {
      if (obj.isMesh) obj.geometry = obj.geometry; // shared with template, do not dispose
    });
    if (this.cabinGlow) this.cabinGlow.dispose?.();
    if (this.searchlight) this.searchlight.dispose?.();
  }
}
