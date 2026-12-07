/**
 * GLSL animated dual-layer Voronoi caustic projection injected into floor & rock materials.
 * Uses bounded 3x3 cellular distance differences so caustic light webs are always crisp and stable.
 */
export const CAUSTICS_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;

  vec2 causticHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float causticVoronoi(vec2 uv, float t) {
    vec2 n = floor(uv);
    vec2 f = fract(uv);
    float d1 = 8.0;
    float d2 = 8.0;

    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = causticHash22(n + g);
        o = 0.5 + 0.42 * sin(t + 6.2831853 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
    // Sharp bright filaments where two Voronoi cells meet (d2 - d1 near 0)
    float edge = sqrt(d2) - sqrt(d1);
    return pow(clamp(1.0 - edge * 2.6, 0.0, 1.0), 3.4);
  }
`;

export const causticUniforms = {
  uSimpleCaustics: { value: 0.0 },
};

export function setSimpleCaustics(enabled) {
  causticUniforms.uSimpleCaustics.value = enabled ? 1.0 : 0.0;
}

export function injectCausticsMaterial(material, waveSim, options = {}) {
  const intensity = options.intensity ?? 0.65;
  const scale = options.scale ?? 0.42;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waveSim.uniforms.uTime;
    shader.uniforms.uWaveAmp = waveSim.uniforms.uWaveAmp;
    shader.uniforms.uCausticIntensity = { value: intensity };
    shader.uniforms.uCausticScale = { value: scale };
    shader.uniforms.uSimpleCaustics = causticUniforms.uSimpleCaustics;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 causticWp = modelMatrix * vec4(transformed, 1.0);
        vCausticWorldPos = causticWp.xyz;
        vCausticWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        ${CAUSTICS_GLSL}
        uniform float uCausticIntensity;
        uniform float uCausticScale;
        uniform float uSimpleCaustics;
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;
        `
      )
      .replace(
        '#include <tonemapping_fragment>',
        /* glsl */ `
        float upFacing = smoothstep(0.05, 0.85, vCausticWorldNormal.y);
        vec2 baseUv = vCausticWorldPos.xz * uCausticScale * 1.75 + vec2(vCausticWorldPos.y * 0.08, 0.0);
        // Sinuous refraction warp so Voronoi edges curve organically like water caustics
        vec2 cUv = baseUv + 0.24 * vec2(
          sin(baseUv.y * 2.2 + uTime * 1.15),
          cos(baseUv.x * 2.0 - uTime * 0.95)
        );
        float c1 = causticVoronoi(cUv + vec2(uTime * 0.14, uTime * 0.08), uTime * 1.15);
        float c2 = uSimpleCaustics > 0.5
          ? 0.0
          : pow(0.5 + 0.5 * sin(cUv.x * 5.2 - uTime * 1.3) * cos(cUv.y * 5.2 + uTime * 1.1), 2.5) * 0.55;
        float cDisp = uSimpleCaustics > 0.5 ? c1 : causticVoronoi(cUv + vec2(uTime * 0.14 + 0.025, uTime * 0.08 - 0.02), uTime * 1.15);
        float cMixG = clamp(c1 * 0.72 + c2 * 0.55, 0.0, 1.0) * (0.85 + 0.3 * clamp(uWaveAmp, 0.0, 2.0));
        float cMixR = clamp(cDisp * 0.72 + c2 * 0.52, 0.0, 1.0) * (0.85 + 0.3 * clamp(uWaveAmp, 0.0, 2.0));
        float xFade = exp(-pow(vCausticWorldPos.x * 0.085, 2.0));
        vec3 causticRGB = vec3(cMixR * 0.42, cMixG * 0.96, cMixG * 0.88);
        vec3 causticLight = causticRGB * upFacing * uCausticIntensity * (0.45 + 0.55 * xFade);
        gl_FragColor.rgb += causticLight;
        #include <tonemapping_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => `caustics-voronoi-${intensity}-${scale}`;
  return material;
}
