import * as THREE from 'three';
import { createFrostedGlassMaterial } from './glassMaterial.js';

/**
 * Bold geometric "4" Shape (~1.62w x 2.15h) sized to ~38-45% of the water zone height.
 */
function createShapeFour() {
  const s = 0.80;
  const shape = new THREE.Shape();
  shape.moveTo(1.18 * s, 0.0 * s);
  shape.lineTo(1.58 * s, 0.0 * s);
  shape.lineTo(1.58 * s, 0.56 * s);
  shape.lineTo(1.92 * s, 0.56 * s);
  shape.lineTo(1.92 * s, 0.94 * s);
  shape.lineTo(1.58 * s, 0.94 * s);
  shape.lineTo(1.58 * s, 2.65 * s);
  shape.lineTo(1.06 * s, 2.65 * s);
  shape.lineTo(0.0 * s, 0.96 * s);
  shape.lineTo(0.0 * s, 0.56 * s);
  shape.lineTo(1.18 * s, 0.56 * s);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(1.18 * s, 0.94 * s);
  hole.lineTo(0.44 * s, 0.94 * s);
  hole.lineTo(1.18 * s, 2.12 * s);
  hole.closePath();
  shape.holes.push(hole);

  return shape;
}

/**
 * Bold superellipse "0" Shape (~1.60w x 2.16h) matching "4".
 */
function createShapeZero() {
  const s = 0.80;
  const shape = new THREE.Shape();
  const steps = 128;
  const rx = 0.96 * s;
  const ry = 1.34 * s;
  const exp = 2 / 2.6;

  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const x = Math.sign(c) * Math.pow(Math.abs(c), exp) * rx;
    const y = Math.sign(sn) * Math.pow(Math.abs(sn), exp) * ry;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const hole = new THREE.Path();
  const rxIn = 0.52 * s;
  const ryIn = 0.88 * s;
  for (let i = 0; i <= steps; i++) {
    const a = -(i / steps) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const x = Math.sign(c) * Math.pow(Math.abs(c), exp) * rxIn;
    const y = Math.sign(sn) * Math.pow(Math.abs(sn), exp) * ryIn;
    if (i === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  shape.holes.push(hole);

  return shape;
}

/**
 * Creates the three thick bevelled icy-frosted "4", "0", "4" digits placed at
 * ~22%, ~50%, and ~78% of viewport width with natural leaning poses.
 */
export function createGlassDigits(scene, waveSim, maxAnisotropy = 16) {
  const extrudeSettings = {
    depth: 0.40,
    bevelEnabled: true,
    bevelThickness: 0.115,
    bevelSize: 0.088,
    bevelSegments: 12,
    curveSegments: 40,
  };

  const matFourLeft = createFrostedGlassMaterial({
    color: '#dff8fc',
    emissive: '#47c0ce',
    emissiveIntensity: 0.04,
    roughness: 0.06,
    opacity: 0.68,
    maxAnisotropy,
    waveSim,
  });

  const matZero = createFrostedGlassMaterial({
    color: '#d9f5fa',
    emissive: '#42b8c7',
    emissiveIntensity: 0.04,
    roughness: 0.065,
    opacity: 0.70,
    maxAnisotropy,
    waveSim,
  });

  const matFourRight = createFrostedGlassMaterial({
    color: '#e1f9fc',
    emissive: '#47c0ce',
    emissiveIntensity: 0.04,
    roughness: 0.06,
    opacity: 0.68,
    maxAnisotropy,
    waveSim,
  });

  const geoFour = new THREE.ExtrudeGeometry(createShapeFour(), extrudeSettings);
  geoFour.center();
  geoFour.computeVertexNormals();
  geoFour.computeBoundingBox();

  const geoZero = new THREE.ExtrudeGeometry(createShapeZero(), extrudeSettings);
  geoZero.center();
  geoZero.computeVertexNormals();
  geoZero.computeBoundingBox();

  const digit4Left = new THREE.Mesh(geoFour, matFourLeft);
  digit4Left.name = 'digit-4-left';
  digit4Left.castShadow = true;
  digit4Left.receiveShadow = true;
  digit4Left.renderOrder = 16;

  const digit0 = new THREE.Mesh(geoZero, matZero);
  digit0.name = 'digit-0';
  digit0.castShadow = true;
  digit0.receiveShadow = true;
  digit0.renderOrder = 16;

  const digit4Right = new THREE.Mesh(geoFour.clone(), matFourRight);
  digit4Right.name = 'digit-4-right';
  digit4Right.castShadow = true;
  digit4Right.receiveShadow = true;
  digit4Right.renderOrder = 16;

  const specs = [
    {
      id: 'digit-4-left',
      kind: 'digit',
      label: '4',
      mesh: digit4Left,
      density: 0.62,
      viewportXFrac: 0.24, // ~22-24% across viewport width
      restYOffset: -0.45,
      restZ: 0.08,
      restEuler: new THREE.Euler(0.05, 0.14, 0.22), // leaning right/left playfully like reference
      bobPhase: 0.4,
      bobAmp: 0.09,
    },
    {
      id: 'digit-0',
      kind: 'digit',
      label: '0',
      mesh: digit0,
      density: 0.86, // heavier so "0" rests low right near the sand floor like reference
      viewportXFrac: 0.50, // centered at 50%
      restYOffset: -1.75,
      restZ: -0.05,
      restEuler: new THREE.Euler(-0.04, -0.08, 0.14),
      bobPhase: 2.1,
      bobAmp: 0.08,
    },
    {
      id: 'digit-4-right',
      kind: 'digit',
      label: '4',
      mesh: digit4Right,
      density: 0.61,
      viewportXFrac: 0.76, // ~76-78% across viewport width
      restYOffset: -0.42,
      restZ: 0.10,
      restEuler: new THREE.Euler(0.05, -0.14, -0.10),
      bobPhase: 3.8,
      bobAmp: 0.09,
    },
  ];

  for (const item of specs) {
    item.mesh.rotation.copy(item.restEuler);
    item.mesh.userData.floatingId = item.id;
    scene.add(item.mesh);
  }

  return specs;
}
