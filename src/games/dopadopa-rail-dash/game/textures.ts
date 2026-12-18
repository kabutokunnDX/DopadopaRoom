import * as THREE from 'three';
import GENERATED_CRATE_TEX from '../../../assets/images/tex_crate_wood_1797300123761.jpg';
import GENERATED_BALLAST_TEX from '../../../assets/images/tex_ballast_gravel_1797300124633.jpg';
import GENERATED_FACADE_TEX from '../../../assets/images/tex_building_facade_1797300125877.jpg';

export interface ProceduralTextures {
  sky: THREE.Texture;
  windowFacade: THREE.Texture;
  crateWood: THREE.Texture;
  hazardStripe: THREE.CanvasTexture;
  ballast: THREE.Texture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function upgradeWithGeneratedImage(
  targetTex: THREE.CanvasTexture,
  imageUrl: string,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 512, 512);
    targetTex.image = canvas;
    targetTex.colorSpace = THREE.SRGBColorSpace;
    targetTex.anisotropy = anisotropy;
    if (repeatX !== 1 || repeatY !== 1) {
      targetTex.wrapS = THREE.RepeatWrapping;
      targetTex.wrapT = THREE.RepeatWrapping;
      targetTex.repeat.set(repeatX, repeatY);
    }
    targetTex.needsUpdate = true;
  };
  img.src = imageUrl;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const created: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (repeatX !== 1 || repeatY !== 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. Sunset twilight sky gradient
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d')!;
  const grad = skyCtx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1e2866');
  grad.addColorStop(0.18, '#5a6ec0');
  grad.addColorStop(0.32, '#e8968a');
  grad.addColorStop(0.42, '#ffc98e');
  grad.addColorStop(1, '#ffd4a3');
  skyCtx.fillStyle = grad;
  skyCtx.fillRect(0, 0, 4, 256);
  const sky = register(new THREE.CanvasTexture(skyCanvas));

  // 2. Building window grid texture (instant fallback + AI-generated facade upgrade)
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 128;
  winCanvas.height = 128;
  const winCtx = winCanvas.getContext('2d')!;
  winCtx.fillStyle = '#363d58';
  winCtx.fillRect(0, 0, 128, 128);
  for (let y = 8; y < 128; y += 32) {
    for (let x = 8; x < 128; x += 32) {
      const lit = Math.random() < 0.48;
      winCtx.fillStyle = lit ? '#ffd97d' : '#1b2034';
      winCtx.fillRect(x, y, 16, 20);
      if (lit) {
        winCtx.fillStyle = 'rgba(255, 245, 200, 0.35)';
        winCtx.fillRect(x + 2, y + 2, 12, 6);
      }
    }
  }
  const windowFacade = register(new THREE.CanvasTexture(winCanvas));
  windowFacade.wrapS = THREE.RepeatWrapping;
  windowFacade.wrapT = THREE.RepeatWrapping;
  upgradeWithGeneratedImage(windowFacade, GENERATED_FACADE_TEX, maxAnisotropy);

  // 3. Wooden crate planks (instant fallback + AI-generated oak crate upgrade)
  const crateCanvas = document.createElement('canvas');
  crateCanvas.width = 128;
  crateCanvas.height = 128;
  const crateCtx = crateCanvas.getContext('2d')!;
  crateCtx.fillStyle = '#b47c3e';
  crateCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) {
    crateCtx.fillStyle = i % 2 === 0 ? '#a97236' : '#bc8344';
    crateCtx.fillRect(0, i * 32, 128, 30);
    crateCtx.fillStyle = '#6f481f';
    crateCtx.fillRect(0, i * 32 + 30, 128, 2);
  }
  crateCtx.strokeStyle = '#704920';
  crateCtx.lineWidth = 10;
  crateCtx.strokeRect(5, 5, 118, 118);
  const crateWood = register(new THREE.CanvasTexture(crateCanvas));
  upgradeWithGeneratedImage(crateWood, GENERATED_CRATE_TEX, maxAnisotropy);

  // 4. Railway hazard chevron stripe
  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 128;
  hazCanvas.height = 32;
  const hazCtx = hazCanvas.getContext('2d')!;
  hazCtx.fillStyle = '#ffc800';
  hazCtx.fillRect(0, 0, 128, 32);
  hazCtx.fillStyle = '#1d1f24';
  for (let x = -32; x < 160; x += 32) {
    hazCtx.beginPath();
    hazCtx.moveTo(x, 0);
    hazCtx.lineTo(x + 16, 0);
    hazCtx.lineTo(x + 32, 32);
    hazCtx.lineTo(x + 16, 32);
    hazCtx.closePath();
    hazCtx.fill();
  }
  const hazardStripe = register(new THREE.CanvasTexture(hazCanvas), 2, 1);

  // 5. Gravel ballast bed texture (instant fallback + AI-generated ballast upgrade)
  const balCanvas = document.createElement('canvas');
  balCanvas.width = 128;
  balCanvas.height = 128;
  const balCtx = balCanvas.getContext('2d')!;
  balCtx.fillStyle = '#615950';
  balCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    const shade = 72 + ((Math.random() * 48) | 0);
    balCtx.fillStyle = `rgb(${shade + 8}, ${shade + 2}, ${shade - 4})`;
    balCtx.fillRect(Math.random() * 126, Math.random() * 126, 3, 3);
  }
  const ballast = register(new THREE.CanvasTexture(balCanvas), 1, 60);
  upgradeWithGeneratedImage(ballast, GENERATED_BALLAST_TEX, maxAnisotropy, 1, 60);

  // 6. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(10, 12, 20, 0.55)');
  shGrad.addColorStop(0.55, 'rgba(10, 12, 20, 0.25)');
  shGrad.addColorStop(1, 'rgba(10, 12, 20, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;
  created.push(contactShadow);

  return {
    sky,
    windowFacade,
    crateWood,
    hazardStripe,
    ballast,
    contactShadow,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
