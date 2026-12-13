import * as THREE from "three";

function texture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function concreteTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const r = seeded(41);
  ctx.fillStyle = "#8f8e84";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i += 1) {
    const x = r() * 512, y = r() * 512;
    const v = 110 + Math.floor(r() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v - 4},${0.05 + r() * 0.12})`;
    ctx.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  ctx.strokeStyle = "rgba(70,70,66,0.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i += 1) {
    ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * 128); ctx.lineTo(512, i * 128); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(240,238,228,0.12)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    ctx.beginPath(); ctx.moveTo(i * 128 + 2, 0); ctx.lineTo(i * 128 + 2, 512); ctx.stroke();
  }
  return texture(c, 18, 18);
}

export function asphaltTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  const r = seeded(7);
  ctx.fillStyle = "#363d40";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i += 1) {
    const v = 35 + Math.floor(r() * 45);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},${0.15 + r() * 0.25})`;
    ctx.fillRect(r() * 256, r() * 256, 1, 1 + r() * 2);
  }
  return texture(c, 40, 20);
}

export function woodTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const r = seeded(19);
  ctx.fillStyle = "#7d5f45";
  ctx.fillRect(0, 0, 512, 512);
  const plank = 42;
  for (let i = 0; i < 512 / plank; i += 1) {
    const y = i * plank;
    ctx.fillStyle = i % 2 ? "rgba(255,214,170,0.045)" : "rgba(30,18,10,0.09)";
    ctx.fillRect(0, y, 512, plank);
    ctx.strokeStyle = "rgba(33,22,14,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    for (let j = 0; j < 26; j += 1) {
      ctx.strokeStyle = `rgba(60,40,24,${0.05 + r() * 0.12})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const yy = y + 3 + r() * (plank - 6);
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(150, yy + r() * 4 - 2, 360, yy + r() * 4 - 2, 512, yy);
      ctx.stroke();
    }
    const offset = r() * 512;
    ctx.strokeStyle = "rgba(33,22,14,0.4)";
    ctx.beginPath(); ctx.moveTo(offset, y); ctx.lineTo(offset, y + plank); ctx.stroke();
  }
  return texture(c, 4, 16);
}

const glowCache = new Map();
export function glowTexture(color = "255,255,255") {
  if (glowCache.has(color)) return glowCache.get(color);
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.18, `rgba(${color},0.75)`);
  g.addColorStop(0.5, `rgba(${color},0.16)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  glowCache.set(color, t);
  return t;
}

export function labelTexture({
  title,
  subtitle = "",
  width = 512,
  height = 192,
  bg = "#07141c",
  line = "#d4a45c",
  ink = "#f1e8d6",
  accent = "#76e2d4",
  font = "bold 64px 'Noto Sans CJK TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif",
  subFont = "26px 'Bahnschrift', 'Noto Sans CJK TC', 'Microsoft JhengHei', sans-serif",
}) {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = line;
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, width - 10, height - 10);
  ctx.fillStyle = ink;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, width / 2, height * 0.42);
  ctx.fillStyle = accent;
  ctx.font = subFont;
  ctx.fillText(subtitle, width / 2, height * 0.78);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function questionTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, "#ffd479");
  g.addColorStop(0.55, "#e29a3f");
  g.addColorStop(1, "#9c5a21");
  ctx.fillStyle = g;
  roundRect(ctx, 18, 18, 220, 220, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,220,0.9)";
  ctx.lineWidth = 6;
  roundRect(ctx, 30, 30, 196, 196, 20);
  ctx.stroke();
  ctx.fillStyle = "#3a220e";
  ctx.font = "bold 150px 'Bahnschrift', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 128, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
