import * as THREE from 'three';

/**
 * Generates a bright icy studio + underwater PMREM environment map so frosted
 * physical glass reflects crisp icy highlights above water and luminous teal below.
 */
export function createGlassEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#203a43');

  // Bright overhead & front-angled studio softboxes + crisp sun highlight for icy bevels
  const topStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 5.4, 5.7) });
  const topStrip = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), topStripMat);
  topStrip.position.set(0, 9, 4);
  topStrip.rotation.x = Math.PI * 0.45;
  envScene.add(topStrip);

  const sunGlintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 5.3, 5.5) });
  const sunGlint = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), sunGlintMat);
  sunGlint.position.set(4.5, 8.2, -5.5);
  sunGlint.lookAt(0, 0, 0);
  envScene.add(sunGlint);

  const frontSoftMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 2.8, 3.0) });
  const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), frontSoftMat);
  frontPanel.position.set(0, 3.5, 11);
  frontPanel.lookAt(0, 0, 0);
  envScene.add(frontPanel);

  const sideStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.6, 3.8) });
  const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(6, 14), sideStripMat);
  leftStrip.position.set(-10, 2, 5);
  leftStrip.lookAt(0, 0, 0);
  envScene.add(leftStrip);

  const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(6, 14), sideStripMat);
  rightStrip.position.set(10, 2, 5);
  rightStrip.lookAt(0, 0, 0);
  envScene.add(rightStrip);

  // Bright cyan underwater horizon & golden-teal seabed bounce
  const aquaRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 2.35, 2.35) });
  const horizonBand = new THREE.Mesh(new THREE.PlaneGeometry(28, 4.5), aquaRimMat);
  horizonBand.position.set(0, 0, -9);
  envScene.add(horizonBand);

  const lowerBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 0.92) });
  const floorBounce = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), lowerBounceMat);
  floorBounce.position.set(0, -8, 0);
  floorBounce.rotation.x = -Math.PI * 0.5;
  envScene.add(floorBounce);

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  return renderTarget.texture;
}
