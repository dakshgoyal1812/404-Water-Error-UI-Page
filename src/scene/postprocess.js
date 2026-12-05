import * as THREE from 'three';

/**
 * Lightweight screen-space vignette + subtle photographic film grain overlay
 * rendered as a final single-draw quad with zero extra offscreen render-target cost.
 */
export function createPostOverlay(scene) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uGrainAmount: { value: 0.011 },
      uVignetteAmount: { value: 0.30 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGrainAmount;
      uniform float uVignetteAmount;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
        float dist = length(centered);
        float vignette = smoothstep(0.48, 1.05, dist) * uVignetteAmount;

        // Subtle temporal monochrome film grain
        float n = hash12(gl_FragCoord.xy + fract(uTime * 19.7) * 120.0) - 0.5;
        float grainBright = max(n, 0.0) * uGrainAmount;
        float grainDark = max(-n, 0.0) * uGrainAmount;

        float outAlpha = clamp(vignette + grainDark + grainBright * 0.45, 0.0, 0.55);
        vec3 outCol = grainBright > 0.0 ? vec3(0.85, 0.96, 0.96) * (grainBright / max(outAlpha, 0.001)) : vec3(0.0);

        gl_FragColor = vec4(outCol, outAlpha);
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  scene.add(mesh);

  return {
    mesh,
    step(dt) {
      mat.uniforms.uTime.value += dt;
    },
    setGrainEnabled(enabled) {
      mat.uniforms.uGrainAmount.value = enabled ? 0.011 : 0.0;
    },
  };
}
