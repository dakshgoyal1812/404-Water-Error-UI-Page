import * as THREE from 'three';
import { createFrostedGlassMaterial } from './glassMaterial.js';

function createRoundedRectShape(width, height, radius) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);
  const shape = new THREE.Shape();

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();
  return shape;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function applyCrispMipBias(mat, bias = -0.75) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
      `vec4 sampledDiffuseColor = texture2D( map, vMapUv, ${bias.toFixed(2)} );`
    );
  };
  mat.customProgramCacheKey = () => `crisp-label-${bias}`;
}

/**
 * High-DPI 960x288 (~3x-4x on-screen density) texture for the "Take me home (→)" pill.
 */
function createPillLabelTexture(maxAnisotropy = 16) {
  const vw = 1280;
  const vh = 384;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / vw, canvas.height / vh);

  ctx.clearRect(0, 0, vw, vh);

  drawRoundedRectPath(ctx, 20, 20, vw - 40, vh - 40, 172);
  const bg = ctx.createLinearGradient(0, 0, 0, vh);
  bg.addColorStop(0, 'rgba(244, 253, 255, 0.84)');
  bg.addColorStop(1, 'rgba(195, 238, 242, 0.72)');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.stroke();

  ctx.fillStyle = '#09111d';
  ctx.font = '700 92px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Take me home', 138, vh * 0.5 + 4);

  const cx = vw - 172;
  const cy = vh * 0.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 82, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 28, cy);
  ctx.lineTo(cx + 28, cy);
  ctx.moveTo(cx + 6, cy - 22);
  ctx.lineTo(cx + 28, cy);
  ctx.lineTo(cx + 6, cy + 22);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-DPI 1024x640 (~3x-4x on-screen density) texture for the "Liquid Glass Kit" card.
 */
function createKitCardTexture(maxAnisotropy = 16) {
  const vw = 1440;
  const vh = 900;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / vw, canvas.height / vh);

  ctx.clearRect(0, 0, vw, vh);

  drawRoundedRectPath(ctx, 20, 20, vw - 40, vh - 40, 80);
  const slabGrad = ctx.createLinearGradient(0, 0, 0, vh);
  slabGrad.addColorStop(0, 'rgba(13, 25, 34, 0.84)');
  slabGrad.addColorStop(1, 'rgba(6, 19, 25, 0.92)');
  ctx.fillStyle = slabGrad;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.stroke();

  // Scenic twilight mountain-lake thumbnail
  ctx.save();
  drawRoundedRectPath(ctx, 56, 56, vw - 112, 456, 48);
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(0, 56, 0, 390);
  skyGrad.addColorStop(0, '#334155');
  skyGrad.addColorStop(0.55, '#64748b');
  skyGrad.addColorStop(0.82, '#fb923c');
  skyGrad.addColorStop(1, '#fdba74');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(56, 56, vw - 112, 350);

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(56, 350);
  ctx.lineTo(310, 184);
  ctx.lineTo(550, 296);
  ctx.lineTo(840, 148);
  ctx.lineTo(1130, 268);
  ctx.lineTo(vw - 56, 192);
  ctx.lineTo(vw - 56, 370);
  ctx.lineTo(56, 370);
  ctx.closePath();
  ctx.fill();

  const lakeGrad = ctx.createLinearGradient(0, 350, 0, 512);
  lakeGrad.addColorStop(0, '#475569');
  lakeGrad.addColorStop(0.5, '#1e3a4c');
  lakeGrad.addColorStop(1, '#0f2732');
  ctx.fillStyle = lakeGrad;
  ctx.fillRect(56, 350, vw - 112, 168);
  ctx.restore();

  // "NEW" pill badge (crisp high-contrast label)
  drawRoundedRectPath(ctx, 96, 94, 192, 80, 40);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.fillStyle = '#09111d';
  ctx.font = '800 44px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEW', 192, 136);

  // Title & Metadata
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 92px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Liquid Glass Kit', 72, 628);

  ctx.fillStyle = '#eef4fa';
  ctx.font = '600 58px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('24 components · Living UI', 72, 744);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 58px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('View →', vw - 74, 744);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the "Take me home" glass pill slab and "Liquid Glass Kit" card slab
 * with crisp high-DPI textures and high-quality physical glass bezels.
 */
export function createGlassCards(scene, waveSim, maxAnisotropy = 16) {
  const pillW = 2.02;
  const pillH = 0.60;
  const pillDepth = 0.14;
  const pillBevel = 0.04;

  const pillGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(pillW, pillH, pillH * 0.5),
    {
      depth: pillDepth,
      bevelEnabled: true,
      bevelThickness: pillBevel,
      bevelSize: 0.036,
      bevelSegments: 10,
      curveSegments: 32,
    }
  );
  pillGeo.center();
  pillGeo.computeVertexNormals();

  const pillMat = createFrostedGlassMaterial({
    color: '#e8fcfd',
    emissive: '#6ad8e2',
    emissiveIntensity: 0.08,
    roughness: 0.065,
    opacity: 0.84,
    clearcoat: 1.0,
    disableFrostNormal: true,
    digitEdgeStyle: true,
    maxAnisotropy,
  });

  const pillGroup = new THREE.Group();
  pillGroup.name = 'take-me-home-pill';
  const pillSlab = new THREE.Mesh(pillGeo, pillMat);
  pillSlab.castShadow = true;
  pillSlab.receiveShadow = true;
  pillSlab.renderOrder = 16;
  pillSlab.userData.floatingId = 'pill-home';
  pillGroup.add(pillSlab);

  const pillLabelTex = createPillLabelTexture(maxAnisotropy);
  const pillLabelMat = new THREE.MeshBasicMaterial({
    map: pillLabelTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  applyCrispMipBias(pillLabelMat, -0.75);
  const pillFrontZ = pillDepth * 0.5 + pillBevel + 0.01;
  const pillLabelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(pillW + 0.02, pillH + 0.02),
    pillLabelMat
  );
  pillLabelMesh.position.z = pillFrontZ;
  pillLabelMesh.renderOrder = 18;
  pillLabelMesh.userData.floatingId = 'pill-home';
  pillGroup.add(pillLabelMesh);

  const cardW = 2.15;
  const cardH = 1.36;
  const cardDepth = 0.15;
  const cardBevel = 0.04;

  const cardGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(cardW, cardH, 0.20),
    {
      depth: cardDepth,
      bevelEnabled: true,
      bevelThickness: cardBevel,
      bevelSize: 0.036,
      bevelSegments: 10,
      curveSegments: 28,
    }
  );
  cardGeo.center();
  cardGeo.computeVertexNormals();

  const cardMat = createFrostedGlassMaterial({
    color: '#d4f2f6',
    emissive: '#38848c',
    emissiveIntensity: 0.06,
    roughness: 0.065,
    opacity: 0.82,
    clearcoat: 1.0,
    disableFrostNormal: true,
    digitEdgeStyle: true,
    maxAnisotropy,
    waveSim,
  });

  const cardGroup = new THREE.Group();
  cardGroup.name = 'liquid-glass-kit-card';
  const cardSlab = new THREE.Mesh(cardGeo, cardMat);
  cardSlab.castShadow = true;
  cardSlab.receiveShadow = true;
  cardSlab.renderOrder = 16;
  cardSlab.userData.floatingId = 'card-kit';
  cardGroup.add(cardSlab);

  const cardLabelTex = createKitCardTexture(maxAnisotropy);
  const cardLabelMat = new THREE.MeshBasicMaterial({
    map: cardLabelTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  applyCrispMipBias(cardLabelMat, -0.75);
  const cardFrontZ = cardDepth * 0.5 + cardBevel + 0.01;
  const cardLabelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(cardW + 0.02, cardH + 0.02),
    cardLabelMat
  );
  cardLabelMesh.position.z = cardFrontZ;
  cardLabelMesh.renderOrder = 18;
  cardLabelMesh.userData.floatingId = 'card-kit';
  cardGroup.add(cardLabelMesh);

  const specs = [
    {
      id: 'pill-home',
      kind: 'pill',
      label: 'Take me home',
      mesh: pillGroup,
      colliderMesh: pillSlab,
      density: 0.28,
      viewportXFrac: 0.635,
      restYOffset: 0.25,
      restZ: 0.35,
      restEuler: new THREE.Euler(0.03, -0.06, 0.08),
      bobPhase: 1.2,
      bobAmp: 0.08,
    },
    {
      id: 'card-kit',
      kind: 'card',
      label: 'Liquid Glass Kit',
      mesh: cardGroup,
      colliderMesh: cardSlab,
      density: 0.72,
      viewportXFrac: 0.365,
      restYOffset: -1.10,
      restZ: -0.25,
      restEuler: new THREE.Euler(-0.03, 0.10, -0.03),
      bobPhase: 4.6,
      bobAmp: 0.08,
    },
  ];

  for (const item of specs) {
    item.mesh.rotation.copy(item.restEuler);
    item.mesh.userData.floatingId = item.id;
    scene.add(item.mesh);
  }

  return specs;
}
