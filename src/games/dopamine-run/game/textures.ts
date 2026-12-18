import * as THREE from 'three';

export interface GameTextureLibrary {
  rock: THREE.CanvasTexture;
  building: THREE.CanvasTexture;
  buildingTrim: THREE.CanvasTexture;
  road: THREE.CanvasTexture;
  wallRun: THREE.CanvasTexture;
  sky: THREE.CanvasTexture;
  particle: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createRockTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const rand = mulberry32(101);
  const [cCol, ctxCol] = makeCanvas(S);

  ctxCol.fillStyle = '#2d5054';
  ctxCol.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 3) {
    const wave = Math.sin((y / S) * Math.PI * 6) * 0.5 + 0.5;
    const bandShift = rand();
    let col = '#27474b';
    if (bandShift > 0.72) col = '#3c6769';
    else if (bandShift > 0.45) col = '#32585c';
    else if (bandShift < 0.2) col = '#1d373b';

    ctxCol.globalAlpha = 0.35 + wave * 0.25;
    ctxCol.fillStyle = col;
    ctxCol.fillRect(0, y, S, 2 + rand() * 5);
  }
  ctxCol.globalAlpha = 1;

  for (let i = 0; i < 320; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const w = 4 + rand() * 18;
    const h = 2 + rand() * 8;
    const tone = rand();
    if (tone > 0.78) {
      ctxCol.fillStyle = `rgba(98, 152, 145, ${0.14 + rand() * 0.2})`;
    } else if (tone > 0.4) {
      ctxCol.fillStyle = `rgba(56, 98, 102, ${0.2 + rand() * 0.2})`;
    } else {
      ctxCol.fillStyle = `rgba(18, 38, 42, ${0.24 + rand() * 0.25})`;
    }
    ctxCol.fillRect(x, y, w, h);
  }

  ctxCol.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    let x = rand() * S;
    let y = rand() * S;
    const angleBase = (rand() - 0.5) * 1.4;
    ctxCol.strokeStyle = 'rgba(11, 24, 28, 0.7)';
    ctxCol.lineWidth = 1 + rand() * 1.6;
    ctxCol.beginPath();
    ctxCol.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      const a = angleBase + (rand() - 0.5) * 0.9;
      const len = 8 + rand() * 16;
      x += Math.cos(a) * len;
      y += Math.sin(a) * len;
      ctxCol.lineTo(x, y);
    }
    ctxCol.stroke();
  }

  return configureTexture(cCol, anisotropy);
}

function createBuildingTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const rand = mulberry32(202);
  const [cCol, ctxCol] = makeCanvas(S);

  ctxCol.fillStyle = '#335559';
  ctxCol.fillRect(0, 0, S, S);

  for (let i = 0; i < 220; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 5 + rand() * 16;
    ctxCol.fillStyle =
      rand() > 0.5
        ? `rgba(68, 108, 110, ${0.07 + rand() * 0.08})`
        : `rgba(22, 42, 46, ${0.09 + rand() * 0.09})`;
    ctxCol.fillRect(x, y, r, r * 0.8);
  }

  const cols = 4;
  const rows = 4;
  const pw = S / cols;
  const ph = S / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = c * pw;
      const py = r * ph;

      const shade = rand();
      ctxCol.fillStyle =
        shade > 0.6
          ? 'rgba(78, 120, 121, 0.16)'
          : shade < 0.25
          ? 'rgba(20, 38, 42, 0.22)'
          : 'rgba(42, 74, 78, 0.1)';
      ctxCol.fillRect(px + 1, py + 1, pw - 2, ph - 2);

      ctxCol.strokeStyle = 'rgba(15, 29, 32, 0.72)';
      ctxCol.lineWidth = 1.5;
      ctxCol.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);

      if ((r + c) % 2 === 0 || rand() > 0.35) {
        const wx = px + 11;
        const wy = py + 12;
        const ww = pw - 22;
        const wh = ph - 23;

        ctxCol.fillStyle = '#142326';
        ctxCol.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

        if (rand() > 0.38) {
          const grad = ctxCol.createLinearGradient(wx, wy, wx, wy + wh);
          grad.addColorStop(0, '#3e6368');
          grad.addColorStop(1, '#1a2f33');
          ctxCol.fillStyle = grad;
          ctxCol.fillRect(wx, wy, ww, wh);
        } else {
          ctxCol.fillStyle = '#0d191c';
          ctxCol.fillRect(wx, wy, ww, wh);
        }

        ctxCol.fillStyle = '#243c40';
        ctxCol.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);

        for (let st = 0; st < 3; st++) {
          const sx = wx + rand() * ww;
          const sl = 10 + rand() * 22;
          const sg = ctxCol.createLinearGradient(sx, wy + wh, sx, wy + wh + sl);
          sg.addColorStop(0, 'rgba(13, 28, 30, 0.58)');
          sg.addColorStop(1, 'rgba(13, 28, 30, 0)');
          ctxCol.fillStyle = sg;
          ctxCol.fillRect(sx, wy + wh, 2 + rand() * 3, sl);
        }
      }
    }
  }

  return configureTexture(cCol, anisotropy);
}

function createBuildingTrimTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 128;
  const rand = mulberry32(303);
  const [cCol, ctxCol] = makeCanvas(S);

  ctxCol.fillStyle = '#142428';
  ctxCol.fillRect(0, 0, S, S);

  for (let x = 0; x < S; x += 8) {
    ctxCol.fillStyle = x % 16 === 0 ? '#1d3439' : '#0f1c1f';
    ctxCol.fillRect(x, 0, 4, S);
  }

  for (let i = 0; i < 80; i++) {
    ctxCol.fillStyle = `rgba(60, 105, 102, ${0.12 + rand() * 0.15})`;
    ctxCol.fillRect(rand() * S, rand() * S, 2 + rand() * 6, 2 + rand() * 4);
  }

  return configureTexture(cCol, anisotropy);
}

function createRoadTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const rand = mulberry32(404);
  const [cCol, ctxCol] = makeCanvas(S);

  ctxCol.fillStyle = '#29474b';
  ctxCol.fillRect(0, 0, S, S);

  for (let i = 0; i < 900; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const sz = 1 + rand() * 2;
    const v = rand();
    ctxCol.fillStyle =
      v > 0.65
        ? 'rgba(84, 128, 128, 0.25)'
        : v < 0.25
        ? 'rgba(16, 31, 34, 0.35)'
        : 'rgba(52, 86, 90, 0.25)';
    ctxCol.fillRect(x, y, sz, sz);
  }

  ctxCol.strokeStyle = 'rgba(15, 29, 32, 0.72)';
  ctxCol.lineWidth = 2;
  for (const pos of [0, S * 0.5]) {
    ctxCol.beginPath();
    ctxCol.moveTo(0, pos);
    ctxCol.lineTo(S, pos);
    ctxCol.moveTo(pos, 0);
    ctxCol.lineTo(pos, S);
    ctxCol.stroke();
  }

  ctxCol.fillStyle = 'rgba(146, 186, 180, 0.34)';
  for (let y = 10; y < S; y += 32) {
    ctxCol.fillRect(S * 0.5 - 2, y, 4, 17);
  }
  ctxCol.fillStyle = 'rgba(122, 166, 162, 0.25)';
  ctxCol.fillRect(7, 0, 3, S);
  ctxCol.fillRect(S - 10, 0, 3, S);

  for (let i = 0; i < 40; i++) {
    ctxCol.fillStyle = 'rgba(38, 66, 70, 0.65)';
    ctxCol.fillRect(rand() * S, rand() * S, 4 + rand() * 8, 2 + rand() * 6);
  }

  for (let i = 0; i < 14; i++) {
    let x = rand() * S;
    let y = rand() * S;
    let angle = rand() * Math.PI * 2;
    ctxCol.strokeStyle = 'rgba(11, 22, 24, 0.75)';
    ctxCol.lineWidth = 1 + rand();
    ctxCol.beginPath();
    ctxCol.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      angle += (rand() - 0.5) * 1.1;
      x += Math.cos(angle) * (6 + rand() * 10);
      y += Math.sin(angle) * (6 + rand() * 10);
      ctxCol.lineTo(x, y);
    }
    ctxCol.stroke();
  }

  return configureTexture(cCol, anisotropy);
}

function createWallRunTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const rand = mulberry32(505);
  const [cCol, ctxCol] = makeCanvas(S);

  ctxCol.fillStyle = '#2d5357';
  ctxCol.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 16) {
    ctxCol.fillStyle = y % 32 === 0 ? '#376266' : '#244549';
    ctxCol.fillRect(0, y, S, 14);
    ctxCol.fillStyle = 'rgba(14, 28, 31, 0.65)';
    ctxCol.fillRect(0, y + 14, S, 2);
  }

  ctxCol.fillStyle = 'rgba(130, 178, 172, 0.35)';
  ctxCol.fillRect(0, S * 0.45, S, 9);
  ctxCol.fillStyle = 'rgba(214, 92, 42, 0.45)';
  ctxCol.fillRect(0, S * 0.45 + 11, S, 4);

  for (let i = 0; i < 100; i++) {
    ctxCol.fillStyle =
      rand() > 0.5
        ? `rgba(18, 36, 40, ${0.15 + rand() * 0.2})`
        : `rgba(80, 126, 124, ${0.12 + rand() * 0.16})`;
    ctxCol.fillRect(rand() * S, rand() * S, 4 + rand() * 10, 8 + rand() * 22);
  }

  return configureTexture(cCol, anisotropy);
}

function createSkyTexture(): THREE.CanvasTexture {
  const S = 256;
  const rand = mulberry32(707);
  const [canvas, ctx] = makeCanvas(S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0.0, '#1c2f34');
  grad.addColorStop(0.32, '#2f4c52');
  grad.addColorStop(0.52, '#537679');
  grad.addColorStop(0.62, '#6d8e8f');
  grad.addColorStop(1.0, '#2a4145');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 45; i++) {
    const x = rand() * S;
    const y = S * (0.14 + rand() * 0.42);
    const rx = 20 + rand() * 60;
    const ry = 4 + rand() * 12;
    const cg = ctx.createRadialGradient(x, y, 1, x, y, rx);
    cg.addColorStop(0, `rgba(166, 200, 198, ${0.05 + rand() * 0.07})`);
    cg.addColorStop(1, 'rgba(166, 200, 198, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, 1, false);
}

function createParticleTexture(): THREE.CanvasTexture {
  const S = 64;
  const [canvas, ctx] = makeCanvas(S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(205, 232, 228, 0.85)');
  g.addColorStop(0.45, 'rgba(155, 198, 194, 0.35)');
  g.addColorStop(1, 'rgba(155, 198, 194, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return configureTexture(canvas, 1, false);
}

export function createGameTextures(renderer: THREE.WebGLRenderer): GameTextureLibrary {
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const rock = createRockTexture(anisotropy);
  const building = createBuildingTexture(anisotropy);
  const buildingTrim = createBuildingTrimTexture(anisotropy);
  const road = createRoadTexture(anisotropy);
  const wallRun = createWallRunTexture(anisotropy);
  const sky = createSkyTexture();
  const particle = createParticleTexture();

  return {
    rock,
    building,
    buildingTrim,
    road,
    wallRun,
    sky,
    particle,
    dispose: () => {
      rock.dispose();
      building.dispose();
      buildingTrim.dispose();
      road.dispose();
      wallRun.dispose();
      sky.dispose();
      particle.dispose();
    },
  };
}
