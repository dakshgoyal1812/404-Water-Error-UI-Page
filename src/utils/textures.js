import * as THREE from 'three';

/**
 * Generates a seamless tileable 512x512 multi-octave water normal map combining
 * directional river/wind ripples with fine capillary cross-chop.
 */
export function createWaterNormalTexture(size = 512, maxAnisotropy = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heights = new Float32Array(size * size);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * tau;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * tau;
      // Directional swells + skewed wind-chop + fine capillary micro-facets
      const warp = Math.sin(u * 2.0 + v * 1.0) * 0.35 + Math.cos(u * 1.0 - v * 3.0) * 0.25;
      const h =
        Math.sin(u * 2.0 + v * 2.0 + warp) * 0.36 +
        Math.cos(u * 3.0 - v * 2.0 - warp * 0.8) * 0.27 +
        Math.sin(u * 5.0 + v * 4.0 + 1.3) * 0.16 +
        Math.cos(u * 8.0 - v * 7.0 + 2.4) * 0.095 +
        Math.sin(u * 13.0 + v * 11.0 + 0.7) * 0.055 +
        Math.cos(u * 19.0 - v * 17.0) * 0.032;
      heights[y * size + x] = h;
    }
  }

  const strength = 2.85;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
