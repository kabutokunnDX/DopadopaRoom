import * as THREE from 'three';

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi, seed);
  const b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed);
  const d = hash2D(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise(x * freq, y * freq, seed + i * 17);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Seamless 3D spherical noise using tri-planar weighted 2D FBM (zero polar/equator stretching)
 */
function fbm3D(x: number, y: number, z: number, seed: number, octaves = 5): number {
  const nXY = fbm(x + 4.1, y + 7.3, seed, octaves);
  const nYZ = fbm(y + 1.9, z + 5.7, seed + 41, octaves);
  const nZX = fbm(z + 6.3, x + 2.5, seed + 83, octaves);
  return (nXY + nYZ + nZX) / 3;
}

/**
 * Generates a crisp tangent-space normal map from a grayscale height canvas using a Sobel filter
 */
function buildNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.4): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const dst = oCtx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dst, 0, 0);
  const normalTex = new THREE.CanvasTexture(outCanvas);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  return normalTex;
}

export interface ProceduralTextureSet {
  hullAlbedo: THREE.CanvasTexture;
  hullNormal: THREE.CanvasTexture;
  hullRoughness: THREE.CanvasTexture;
  hullEmissive: THREE.CanvasTexture;
  planetColor: THREE.CanvasTexture;
  planetClouds: THREE.CanvasTexture;
  planetEmissive: THREE.CanvasTexture;
  ringTexture: THREE.CanvasTexture;
  glowTexture: THREE.CanvasTexture;
  nebulaTexture: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. AAA Naval Dreadnought Armor Plating (Cohesive multi-scale slabs + bevel normal + calibrated roughness + aligned trench lights)
  const hullSize = 512;
  const haCanvas = document.createElement('canvas');
  haCanvas.width = hullSize;
  haCanvas.height = hullSize;
  const haCtx = haCanvas.getContext('2d')!;

  const hhCanvas = document.createElement('canvas');
  hhCanvas.width = hullSize;
  hhCanvas.height = hullSize;
  const hhCtx = hhCanvas.getContext('2d')!;

  const hrCanvas = document.createElement('canvas');
  hrCanvas.width = hullSize;
  hrCanvas.height = hullSize;
  const hrCtx = hrCanvas.getContext('2d')!;

  const heCanvas = document.createElement('canvas');
  heCanvas.width = hullSize;
  heCanvas.height = hullSize;
  const heCtx = heCanvas.getContext('2d')!;

  haCtx.fillStyle = '#384352';
  haCtx.fillRect(0, 0, hullSize, hullSize);
  hhCtx.fillStyle = '#787878';
  hhCtx.fillRect(0, 0, hullSize, hullSize);
  hrCtx.fillStyle = '#888888';
  hrCtx.fillRect(0, 0, hullSize, hullSize);
  heCtx.fillStyle = '#000000';
  heCtx.fillRect(0, 0, hullSize, hullSize);

  let rng = 2077;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // Large cohesive primary armor bulkhead bands (eliminates noisy static look!)
  const bandHeights = [64, 96, 64, 80, 64, 80, 64];
  let by = 0;
  for (let b = 0; b < bandHeights.length && by < hullSize; b++) {
    const bh = bandHeights[b];
    const base = 52 + Math.floor(rand() * 14);
    haCtx.fillStyle = `rgb(${base}, ${base + 9}, ${base + 19})`;
    haCtx.fillRect(0, by, hullSize, bh);

    // Subtle top-to-bottom curvature shading across each bulkhead band
    const grad = haCtx.createLinearGradient(0, by, 0, by + bh);
    grad.addColorStop(0, 'rgba(185, 210, 238, 0.14)');
    grad.addColorStop(0.18, 'rgba(185, 210, 238, 0.0)');
    grad.addColorStop(0.84, 'rgba(6, 10, 18, 0.0)');
    grad.addColorStop(1, 'rgba(6, 10, 18, 0.34)');
    haCtx.fillStyle = grad;
    haCtx.fillRect(0, by, hullSize, bh);

    // Divide each band into clean wide military armor plates
    let bx = 0;
    while (bx < hullSize) {
      const pw = (1 + Math.floor(rand() * 3)) * 64;
      const plateW = Math.min(pw, hullSize - bx);
      const tone = Math.floor((rand() - 0.5) * 18);
      const pr = Math.max(36, Math.min(92, base + tone));
      haCtx.fillStyle = `rgb(${pr}, ${pr + 9}, ${pr + 18})`;
      haCtx.fillRect(bx + 2, by + 2, plateW - 4, bh - 4);

      // Subtle bevel edge highlight & recessed dark seam
      haCtx.fillStyle = 'rgba(200, 220, 245, 0.14)';
      haCtx.fillRect(bx + 2, by + 2, plateW - 4, 2);
      haCtx.fillRect(bx + 2, by + 2, 2, bh - 4);
      haCtx.fillStyle = 'rgba(10, 15, 24, 0.72)';
      haCtx.fillRect(bx, by + bh - 2, plateW, 2);
      haCtx.fillRect(bx + plateW - 2, by, 2, bh);

      // Height map for sharp Sobel bevel normal
      const hv = 118 + Math.floor((rand() - 0.5) * 34);
      hhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hhCtx.fillRect(bx + 3, by + 3, plateW - 6, bh - 6);
      hhCtx.strokeStyle = '#181818';
      hhCtx.lineWidth = 3;
      hhCtx.strokeRect(bx + 1.5, by + 1.5, plateW - 3, bh - 3);

      // Calibrated metallic roughness: plates are satin-brushed steel, seams matte dark
      const rv = 78 + Math.floor(rand() * 58);
      hrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      hrCtx.fillRect(bx + 3, by + 3, plateW - 6, bh - 6);
      hrCtx.strokeStyle = '#d4d4d4';
      hrCtx.lineWidth = 3;
      hrCtx.strokeRect(bx + 1.5, by + 1.5, plateW - 3, bh - 3);

      // Clean recessed sub-panel inset on larger slabs
      if (plateW >= 128 && bh >= 64 && rand() > 0.35) {
        const ix = bx + 18;
        const iy = by + 14;
        const iw = plateW - 36;
        const ih = bh - 28;
        haCtx.fillStyle = `rgba(12, 18, 28, 0.24)`;
        haCtx.fillRect(ix, iy, iw, ih);
        haCtx.strokeStyle = 'rgba(190, 212, 235, 0.1)';
        haCtx.lineWidth = 1;
        haCtx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);
        hhCtx.fillStyle = '#5c5c5c';
        hhCtx.fillRect(ix, iy, iw, ih);
      }

      bx += plateW;
    }

    // Subtle horizontal recessed mechanical trench along select band seams
    if (b === 1 || b === 3 || b === 5) {
      const ty = by + bh - 8;
      haCtx.fillStyle = '#141b26';
      haCtx.fillRect(0, ty, hullSize, 7);
      hhCtx.fillStyle = '#101010';
      hhCtx.fillRect(0, ty, hullSize, 7);
      hrCtx.fillStyle = '#dcdcdc';
      hrCtx.fillRect(0, ty, hullSize, 7);

      // Structural cross-ribs inside the trench
      haCtx.fillStyle = '#334052';
      hhCtx.fillStyle = '#686868';
      for (let rx = 0; rx < hullSize; rx += 24) {
        haCtx.fillRect(rx, ty, 5, 7);
        hhCtx.fillRect(rx, ty, 5, 7);
      }

      // Disciplined sparse deck portholes aligned strictly inside the trench line
      for (let wx = 12; wx < hullSize - 16; wx += 48) {
        if (rand() > 0.48) continue;
        const isWarm = rand() > 0.52;
        const col = isWarm ? '#ffc978' : '#7dd8ff';
        const cnt = 2 + Math.floor(rand() * 3);
        for (let k = 0; k < cnt; k++) {
          heCtx.fillStyle = col;
          heCtx.fillRect(wx + k * 5, ty + 2.5, 2.5, 2);
          haCtx.fillStyle = col;
          haCtx.fillRect(wx + k * 5, ty + 2.5, 2.5, 2);
        }
      }
    }

    by += bh;
  }

  // Subtle brushed metal grain & longitudinal naval weathering streaks
  for (let i = 0; i < 420; i++) {
    const x = rand() * hullSize;
    const y = rand() * hullSize;
    const len = 28 + rand() * 88;
    haCtx.fillStyle = rand() > 0.45 ? 'rgba(190, 212, 236, 0.045)' : 'rgba(6, 10, 18, 0.08)';
    haCtx.fillRect(x, y, len, 1);
  }

  // Iconic subtle naval stripe & stencil markings (gives unmistakable dreadnought scale!)
  haCtx.fillStyle = 'rgba(182, 206, 232, 0.16)';
  haCtx.fillRect(0, 178, hullSize, 6);
  haCtx.fillStyle = 'rgba(218, 152, 74, 0.22)';
  haCtx.fillRect(72, 176, 42, 10);
  haCtx.fillRect(340, 316, 28, 6);

  // Subtle scorch/battle grime gradient accents along bottom plates
  for (let i = 0; i < 12; i++) {
    const gx = rand() * hullSize;
    const gy = rand() * hullSize;
    const gr = 24 + rand() * 44;
    const scorch = haCtx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    scorch.addColorStop(0, 'rgba(8, 12, 18, 0.26)');
    scorch.addColorStop(1, 'rgba(8, 12, 18, 0)');
    haCtx.fillStyle = scorch;
    haCtx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  const hullAlbedo = new THREE.CanvasTexture(haCanvas);
  hullAlbedo.colorSpace = THREE.SRGBColorSpace;
  hullAlbedo.wrapS = THREE.RepeatWrapping;
  hullAlbedo.wrapT = THREE.RepeatWrapping;
  hullAlbedo.repeat.set(1, 1);
  hullAlbedo.anisotropy = maxAnisotropy;

  const hullNormal = buildNormalFromHeight(hhCanvas, 3.2);
  hullNormal.repeat.set(1, 1);
  hullNormal.anisotropy = maxAnisotropy;

  const hullRoughness = new THREE.CanvasTexture(hrCanvas);
  hullRoughness.wrapS = THREE.RepeatWrapping;
  hullRoughness.wrapT = THREE.RepeatWrapping;
  hullRoughness.repeat.set(1, 1);
  hullRoughness.anisotropy = maxAnisotropy;

  const hullEmissive = new THREE.CanvasTexture(heCanvas);
  hullEmissive.colorSpace = THREE.SRGBColorSpace;
  hullEmissive.wrapS = THREE.RepeatWrapping;
  hullEmissive.wrapT = THREE.RepeatWrapping;
  hullEmissive.repeat.set(1, 1);

  // 2. High-Resolution Earth-like Orbital Planet (1024x512 crisp continents, mountain ridges, coastal turquoise, golden cities)
  const pw = 1024;
  const ph = 512;
  const pColorCanvas = document.createElement('canvas');
  pColorCanvas.width = pw;
  pColorCanvas.height = ph;
  const pcCtx = pColorCanvas.getContext('2d')!;
  const pcImg = pcCtx.createImageData(pw, ph);

  const pEmissiveCanvas = document.createElement('canvas');
  pEmissiveCanvas.width = pw;
  pEmissiveCanvas.height = ph;
  const peCtx = pEmissiveCanvas.getContext('2d')!;
  const peImg = peCtx.createImageData(pw, ph);

  const pCloudCanvas = document.createElement('canvas');
  pCloudCanvas.width = 512;
  pCloudCanvas.height = 256;
  const pclCtx = pCloudCanvas.getContext('2d')!;
  const pclImg = pclCtx.createImageData(512, 256);

  for (let y = 0; y < ph; y++) {
    const v = y / (ph - 1);
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const absLat = Math.abs(cosPhi);
    for (let x = 0; x < pw; x++) {
      const u = x / pw;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sy = cosPhi;
      const sz = sinPhi * Math.sin(theta);

      // Gentle 3D domain warp for authentic organic coastlines & mountain ranges
      const warp = fbm3D(sx * 1.4, sy * 1.4, sz * 1.4, 7, 3) * 0.48;
      const continent = fbm3D(sx * 2.15 + warp, sy * 2.15 - warp * 0.6, sz * 2.15 + warp * 0.4, 13, 5);
      const detail = fbm3D(sx * 6.5, sy * 6.5, sz * 6.5, 37, 4);
      const height = continent * 0.78 + detail * 0.22;

      const idx = (y * pw + x) * 4;
      const seaLevel = 0.49;

      // Smooth ocean depth palette
      const oceanT = smoothstep(0.28, seaLevel, height);
      let r = 4 + oceanT * 18;
      let g = 22 + oceanT * 62;
      let b = 46 + oceanT * 78;

      // Smooth coastal blend onto organic continents
      const landMask = smoothstep(seaLevel - 0.008, seaLevel + 0.012, height);
      if (landMask > 0) {
        const elev = smoothstep(seaLevel, 0.72, height);
        const moisture = fbm3D(sx * 3.1 + 9, sy * 3.1, sz * 3.1, 61, 3);
        const desertMask = smoothstep(0.55, 0.25, moisture) * (1 - smoothstep(0.32, 0.68, absLat));
        const mtnMask = smoothstep(0.56, 0.85, elev);
        const snowLine = smoothstep(0.76, 0.92, elev + absLat * 0.14);

        // Lush forest base -> warm ochre desert -> slate rocky ridges -> crisp snow
        let lr = 38 + elev * 44;
        let lg = 64 + elev * 28;
        let lb = 36 + elev * 14;

        lr = lr * (1 - desertMask) + 148 * desertMask;
        lg = lg * (1 - desertMask) + 124 * desertMask;
        lb = lb * (1 - desertMask) + 84 * desertMask;

        lr = lr * (1 - mtnMask) + 92 * mtnMask;
        lg = lg * (1 - mtnMask) + 88 * mtnMask;
        lb = lb * (1 - mtnMask) + 84 * mtnMask;

        lr = lr * (1 - snowLine) + 215 * snowLine;
        lg = lg * (1 - snowLine) + 224 * snowLine;
        lb = lb * (1 - snowLine) + 234 * snowLine;

        // Soft sandy/turquoise shoreline halo
        const shore = (1 - smoothstep(seaLevel, seaLevel + 0.025, height)) * landMask;
        lr = lr * (1 - shore * 0.45) + 46 * (shore * 0.45);
        lg = lg * (1 - shore * 0.45) + 98 * (shore * 0.45);
        lb = lb * (1 - shore * 0.45) + 106 * (shore * 0.45);

        r = r * (1 - landMask) + lr * landMask;
        g = g * (1 - landMask) + lg * landMask;
        b = b * (1 - landMask) + lb * landMask;
      }

      // Polar ice caps with organic breakup
      const polarMask = smoothstep(0.76, 0.86, absLat + (detail - 0.5) * 0.16);
      r = r * (1 - polarMask) + 206 * polarMask;
      g = g * (1 - polarMask) + 220 * polarMask;
      b = b * (1 - polarMask) + 235 * polarMask;

      pcImg.data[idx] = Math.round(r);
      pcImg.data[idx + 1] = Math.round(g);
      pcImg.data[idx + 2] = Math.round(b);
      pcImg.data[idx + 3] = 255;

      // Delicate fine-grain golden city light clusters along coastal/lowland belts
      if (height > seaLevel + 0.004 && height < 0.6 && absLat < 0.68) {
        const metro = fbm3D(sx * 9.5, sy * 9.5, sz * 9.5, 97, 3);
        const fine = hash2D(x * 1.13, y * 1.13, 23);
        const coastalBoost = 1 - smoothstep(seaLevel + 0.01, seaLevel + 0.075, height);
        const threshold = 0.55 - coastalBoost * 0.06;
        if (metro > threshold && fine > 0.78) {
          const lv = smoothstep(threshold, threshold + 0.14, metro) * (0.45 + 0.55 * hash2D(x, y, 5));
          peImg.data[idx] = Math.round(lv * 255);
          peImg.data[idx + 1] = Math.round(lv * 195);
          peImg.data[idx + 2] = Math.round(lv * 102);
        } else {
          peImg.data[idx] = 0;
          peImg.data[idx + 1] = 0;
          peImg.data[idx + 2] = 0;
        }
      } else {
        peImg.data[idx] = 0;
        peImg.data[idx + 1] = 0;
        peImg.data[idx + 2] = 0;
      }
      peImg.data[idx + 3] = 255;
    }
  }
  pcCtx.putImageData(pcImg, 0, 0);
  peCtx.putImageData(peImg, 0, 0);

  // True 3D spherical wispy swirling cloud bands
  for (let y = 0; y < 256; y++) {
    const v = y / 255;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let x = 0; x < 512; x++) {
      const u = x / 512;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sy = cosPhi;
      const sz = sinPhi * Math.sin(theta);

      const swirl = Math.sin(sy * 7.5 + sx * 2.2) * 0.32;
      const cNoise = fbm3D(sx * 2.9 + swirl, sy * 3.8, sz * 2.9 - swirl * 0.5, 53, 5);
      const alpha = smoothstep(0.49, 0.72, cNoise);
      const idx = (y * 512 + x) * 4;
      pclImg.data[idx] = 228;
      pclImg.data[idx + 1] = 238;
      pclImg.data[idx + 2] = 250;
      pclImg.data[idx + 3] = Math.round(alpha * 195);
    }
  }
  pclCtx.putImageData(pclImg, 0, 0);

  const planetColor = new THREE.CanvasTexture(pColorCanvas);
  planetColor.colorSpace = THREE.SRGBColorSpace;
  planetColor.anisotropy = maxAnisotropy;

  const planetEmissive = new THREE.CanvasTexture(pEmissiveCanvas);
  planetEmissive.colorSpace = THREE.SRGBColorSpace;
  planetEmissive.anisotropy = maxAnisotropy;

  const planetClouds = new THREE.CanvasTexture(pCloudCanvas);
  planetClouds.colorSpace = THREE.SRGBColorSpace;

  // 3. Banded Dusty Planetary Ring Texture
  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = 512;
  ringCanvas.height = 32;
  const rCtx = ringCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(512, 32);
  for (let x = 0; x < 512; x++) {
    const t = x / 511;
    const edgeFade = Math.sin(t * Math.PI);
    const band1 = 0.5 + 0.5 * Math.sin(t * 52);
    const band2 = 0.5 + 0.5 * Math.sin(t * 165 + 1.1);
    const gap = t > 0.57 && t < 0.64 ? 0.1 : 1.0;
    const gap2 = t > 0.28 && t < 0.31 ? 0.32 : 1.0;
    const density = Math.pow(edgeFade, 0.55) * (0.28 + band1 * 0.44 + band2 * 0.26) * gap * gap2;
    const cr = Math.round(145 + band1 * 58);
    const cg = Math.round(166 + band2 * 52);
    const cb = Math.round(196 + band1 * 48);
    for (let y = 0; y < 32; y++) {
      const idx = (y * 512 + x) * 4;
      rImg.data[idx] = cr;
      rImg.data[idx + 1] = cg;
      rImg.data[idx + 2] = cb;
      rImg.data[idx + 3] = Math.round(Math.min(1, density) * 215);
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  const ringTexture = new THREE.CanvasTexture(ringCanvas);
  ringTexture.colorSpace = THREE.SRGBColorSpace;

  // 4. Soft Radial Glow Sprite (for explosions, thrusters, flares)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const gGrad = gCtx.createRadialGradient(64, 64, 0, 64, 64, 60);
  gGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  gGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.85)');
  gGrad.addColorStop(0.42, 'rgba(185, 222, 255, 0.28)');
  gGrad.addColorStop(0.82, 'rgba(120, 175, 255, 0.0)');
  gGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 128, 128);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;

  // 5. High-Detail Deep-Space Orbital Nebula Backdrop (1024x512 subtle slate-teal & warm gold dust)
  const nebW = 1024;
  const nebH = 512;
  const nebCanvas = document.createElement('canvas');
  nebCanvas.width = nebW;
  nebCanvas.height = nebH;
  const nCtx = nebCanvas.getContext('2d')!;
  const nGrad = nCtx.createLinearGradient(0, 0, 0, nebH);
  nGrad.addColorStop(0, '#030812');
  nGrad.addColorStop(0.5, '#071322');
  nGrad.addColorStop(1, '#03070f');
  nCtx.fillStyle = nGrad;
  nCtx.fillRect(0, 0, nebW, nebH);

  const nebulaPuffs = [
    { x: 0.18, y: 0.44, r: 0.25, color: 'rgba(38, 92, 124, 0.24)' },
    { x: 0.31, y: 0.38, r: 0.2, color: 'rgba(148, 102, 58, 0.15)' },
    { x: 0.56, y: 0.34, r: 0.28, color: 'rgba(42, 102, 148, 0.22)' },
    { x: 0.72, y: 0.58, r: 0.26, color: 'rgba(28, 70, 104, 0.2)' },
    { x: 0.12, y: 0.64, r: 0.2, color: 'rgba(116, 82, 56, 0.14)' },
    { x: 0.85, y: 0.3, r: 0.22, color: 'rgba(48, 118, 152, 0.18)' },
  ];
  for (const c of nebulaPuffs) {
    const gr = nCtx.createRadialGradient(
      c.x * nebW,
      c.y * nebH,
      0,
      c.x * nebW,
      c.y * nebH,
      c.r * nebW
    );
    gr.addColorStop(0, c.color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = gr;
    nCtx.fillRect(0, 0, nebW, nebH);
  }

  // Milky Way diagonal galactic dust band
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const bx = t * nebW;
    const by = nebH * (0.68 - t * 0.36) + (rand() - 0.5) * 80;
    const br = 40 + rand() * 85;
    const gr = nCtx.createRadialGradient(bx, by, 0, bx, by, br);
    gr.addColorStop(0, rand() > 0.35 ? 'rgba(120, 165, 205, 0.08)' : 'rgba(180, 145, 95, 0.06)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = gr;
    nCtx.fillRect(bx - br, by - br, br * 2, br * 2);
  }

  // Razor-sharp pinprick stars in the equirectangular sky
  for (let i = 0; i < 1400; i++) {
    const sx = rand() * nebW;
    const sy = rand() * nebH;
    const bright = 0.25 + rand() * 0.75;
    const radius = rand() > 0.95 ? 1.5 : rand() > 0.8 ? 0.95 : 0.6;
    const tint = rand();
    if (tint > 0.72) nCtx.fillStyle = `rgba(175, 218, 255, ${bright})`;
    else if (tint < 0.16) nCtx.fillStyle = `rgba(255, 215, 168, ${bright})`;
    else nCtx.fillStyle = `rgba(238, 242, 252, ${bright})`;
    nCtx.beginPath();
    nCtx.arc(sx, sy, radius, 0, Math.PI * 2);
    nCtx.fill();
  }

  const nebulaTexture = new THREE.CanvasTexture(nebCanvas);
  nebulaTexture.colorSpace = THREE.SRGBColorSpace;
  nebulaTexture.mapping = THREE.EquirectangularReflectionMapping;

  return {
    hullAlbedo,
    hullNormal,
    hullRoughness,
    hullEmissive,
    planetColor,
    planetClouds,
    planetEmissive,
    ringTexture,
    glowTexture,
    nebulaTexture,
    dispose: () => {
      hullAlbedo.dispose();
      hullNormal.dispose();
      hullRoughness.dispose();
      hullEmissive.dispose();
      planetColor.dispose();
      planetClouds.dispose();
      planetEmissive.dispose();
      ringTexture.dispose();
      glowTexture.dispose();
      nebulaTexture.dispose();
    },
  };
}
