import * as THREE from 'three';
import petalAtlasUrl from './textures/tepal-tissue.png';
import leafMapUrl from './textures/leaf-tissue.png';
import pollenMapUrl from './textures/pollen-grains.png';

export type PaletteName = 'rose' | 'amber' | 'violet';

// sRGB swatches. Colors are mixed and lit in Three's linear working color space.
export const PALETTES = {
  rose:   { core: '#560d31', body: '#ad2b51', blush: '#de7090', edge: '#f8b6c4', spot: '#501029' },
  amber:  { core: '#71331c', body: '#ba6126', blush: '#df9549', edge: '#ffd38b', spot: '#683419' },
  violet: { core: '#3c1a52', body: '#82419c', blush: '#ac73c1', edge: '#dcb7ec', spot: '#40184f' },
};

// The linear tepal atlas packs mottling, papillae, height and bifurcating vein tracks (RGBA).
// Each of the three atlas panels has its own fiber drift and constellation of freckles.
// All surface coordinates are attached to the tepal, independent of its current pose.
const tissueNormal = /* glsl */ `
  vec3 raisedTissue(vec3 n, vec2 uv, float height, float relief) {
    // Sample a surface-locked height gradient. Direct screen-space height derivatives
    // can imprint fragment quads into a curved petal at macro magnification.
    vec2 gx = dFdx(uv), gy = dFdy(uv);
    vec2 interval = max(1.0 / vec2(textureSize(map, 0)), max(abs(gx), abs(gy)));
    vec2 neighbor = vec2(
      textureGrad(map, uv + vec2(interval.x, 0.0), gx, gy).b,
      textureGrad(map, uv + vec2(0.0, interval.y), gx, gy).b);
    vec2 gradient = (neighbor - height) * relief / interval;
    vec3 dpdx = dFdx(-vViewPosition);
    vec3 dpdy = dFdy(-vViewPosition);
    vec3 alongX = cross(dpdy, n);
    vec3 alongY = cross(n, dpdx);
    float det = dot(dpdx, alongX);
    vec3 slope = (dot(gradient, gx) * alongX + dot(gradient, gy) * alongY)
      * sign(det) / max(abs(det), 1e-10);
    // Grazing fragments can span many texels. Limit the micro-normal away from silhouettes.
    return normalize(n - slope / (1.0 + 1.8 * length(slope)));
  }
`;

const transmittedLight = /* glsl */ `
  vec3 transmittedIrradiance(vec3 n) {
    vec3 lightThrough = vec3(0.0);
    #if NUM_DIR_LIGHTS > 0
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        lightThrough += directionalLights[i].color *
          smoothstep(-0.10, 0.95, dot(-n, directionalLights[i].direction));
      }
      #pragma unroll_loop_end
    #endif
    return lightThrough;
  }
`;

const petalPigment = /* glsl */ `
  float panel = clamp(floor(vPetalVariant + 0.5), 0.0, 2.0);
  vec2 petalUV = clamp(vMapUv, 0.0, 1.0);
  vec2 tissueUV = vec2((panel + mix(0.0012, 0.9988, petalUV.x)) / 3.0, petalUV.y);
  vec4 tissue = texture2D(map, tissueUV);
  float signedWidth = 2.0 * petalUV.x - 1.0;
  float across = abs(signedWidth);
  float lengthwise = petalUV.y;
  float underside = clamp(-vSurfaceSide, 0.0, 1.0);
  float cutEdge = 1.0 - smoothstep(0.0, 0.65, abs(vSurfaceSide));
  float fiber = tissue.r - 0.47;
  float vein = max(0.0, (tissue.a - 0.502) * 2.0);
  float feathering = 0.043 * sin(signedWidth * 19.0 + lengthwise * 3.0 + panel)
    + 0.025 * sin(signedWidth * 39.0 - lengthwise * 7.0 + panel * 1.7);
  float flushing = smoothstep(0.17, 0.94, lengthwise + across * 0.11
    + fiber * 0.88 + feathering - 0.20 * vPigmentBias);
  vec3 pigment = mix(uCore, uBody, 0.24 + flushing * 0.76);
  float rippledEdge = across + fiber * 0.38 + feathering * 0.52;
  float outerWash = smoothstep(0.50, 1.04, rippledEdge + 0.11 * lengthwise - vPigmentBias * 0.15);
  pigment = mix(pigment, uBlush, outerWash * 0.72 + smoothstep(0.77, 1.0, lengthwise) * 0.14);
  float margin = smoothstep(0.90, 1.04, rippledEdge) * (0.25 + 0.75 * lengthwise);
  pigment = mix(pigment, uEdge, margin * 0.43);
  // The nectary climbs the central seam, where the blade's pigment thins into ochre and cream.
  float keel = exp(-abs(signedWidth + 0.010 * sin(13.0 * lengthwise + panel)) * 25.0);
  float nectarLength = 0.21 + 0.25 * exp(-across * 3.7) + fiber * 0.13;
  float nectar = 1.0 - smoothstep(0.068, nectarLength, lengthwise);
  vec3 livingGreen = mix(vec3(0.19, 0.32, 0.053), vec3(0.73, 0.62, 0.27),
    smoothstep(0.03, 0.32, lengthwise + keel * 0.065));
  pigment = mix(pigment, livingGreen, nectar);
  float midrib = keel * (1.0 - smoothstep(0.62, 1.0, lengthwise));
  pigment = mix(pigment, mix(uBlush, livingGreen, 1.0 - smoothstep(0.23, 0.51, lengthwise)),
    midrib * (0.25 + 0.30 * (1.0 - lengthwise)));
  // A softer, cooler epidermis and olive seam distinguish the reverse.
  vec3 reversePigment = mix(pigment, mix(uBody, uBlush, 0.58), 0.29);
  float dorsalRib = exp(-across * 21.0) * (1.0 - smoothstep(0.30, 0.98, lengthwise));
  reversePigment = mix(reversePigment, vec3(0.30, 0.30, 0.10), 0.75 * dorsalRib + 0.13 * nectar);
  pigment = mix(pigment, reversePigment, underside);
  float raisedSpot = tissue.g * (1.0 - 0.89 * underside);
  pigment = mix(pigment, uSpot * (0.59 + 0.47 * tissue.b), raisedSpot * 0.95);
  pigment *= 0.99 + 0.86 * fiber - vPigmentBias * 0.15;
  float fineRib = vein * (1.0 - 0.85 * raisedSpot);
  pigment = mix(pigment, mix(uBlush, uEdge, 0.33 + 0.28 * across),
    fineRib * (0.20 + 0.29 * across) * (1.0 - 0.33 * nectar));
  float litLip = max(cutEdge, smoothstep(0.979, 1.00, across))
    * smoothstep(0.09, 0.44, lengthwise);
  pigment = mix(pigment, uEdge, litLip * 0.45);
  diffuseColor.rgb = pigment;
`;

const petalBacklight = /* glsl */ `
  vec3 backlight = transmittedIrradiance(nonPerturbedNormal);
  float grazing = pow(1.0 - saturate(dot(normalize(vViewPosition), nonPerturbedNormal)), 1.7);
  float thinTissue = (0.09 + 0.30 * outerWash + 0.46 * margin + 0.16 * lengthwise)
    * (1.0 - nectar * 0.72) * (1.0 - 0.72 * raisedSpot);
  reflectedLight.indirectDiffuse += backlight * mix(pigment, uBlush, 0.22) *
    (0.10 + 0.055 * grazing) * thinTissue;
  // Only the epidermis catches this last narrow scattering band at grazing incidence.
  float rimFibers = litLip + fineRib * smoothstep(0.46, 0.97, across) * 0.70;
  totalEmissiveRadiance += uEdge * min(vec3(1.6), backlight)
    * rimFibers * (0.014 + 0.25 * grazing);
`;

export function makeMaterials(renderer: THREE.WebGLRenderer, initialPalette: PaletteName) {
  const manager = new THREE.LoadingManager();
  const ready = new Promise<void>((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = (url) => reject(new Error(`Unable to load floral texture ${url}`));
  });
  const loader = new THREE.TextureLoader(manager);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  function tissueTexture(url: string) {
    const texture = loader.load(url);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = anisotropy;
    return texture;
  }
  const tepalMap = tissueTexture(petalAtlasUrl);
  const bladeMap = tissueTexture(leafMapUrl);
  const grainMap = tissueTexture(pollenMapUrl);
  grainMap.wrapS = grainMap.wrapT = THREE.RepeatWrapping;
  grainMap.repeat.set(0.72, 0.58);

  const channels = ['core', 'body', 'blush', 'edge', 'spot'] as const;
  type Channel = typeof channels[number];
  const values = {} as Record<Channel, THREE.Color>;
  const targets = {} as Record<Channel, THREE.Color>;
  for (const key of channels) {
    values[key] = new THREE.Color(PALETTES[initialPalette][key]);
    targets[key] = values[key].clone();
  }

  const petal = new THREE.MeshPhysicalMaterial({
    name: 'Tepal epidermis', map: tepalMap, roughness: 0.68,
    metalness: 0, ior: 1.38, specularIntensity: 0.57,
    sheen: 0.17, sheenColor: '#e4bcc3', sheenRoughness: 0.81,
  });
  petal.onBeforeCompile = (shader) => {
    for (const key of channels) {
      shader.uniforms['u' + key[0].toUpperCase() + key.slice(1)] = { value: values[key] };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float surfaceSide;
        attribute float petalVariant;
        varying float vSurfaceSide;
        varying float vPetalVariant;
        varying float vPigmentBias;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vSurfaceSide = surfaceSide;
        vPetalVariant = petalVariant;
        // Head scale is fixed for the life of a flower, including during unfolding and sway.
        vPigmentBias = clamp((length(modelMatrix[0].xyz) - 0.94) * 1.6
          + (petalVariant - 1.0) * 0.085, -0.45, 0.45);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
        uniform vec3 uCore, uBody, uBlush, uEdge, uSpot;
        varying float vSurfaceSide;
        varying float vPetalVariant;
        varying float vPigmentBias;
        ${tissueNormal}
        ${transmittedLight}`)
      .replace('#include <map_fragment>', petalPigment)
      .replace('#include <normal_fragment_maps>', `
        normal = raisedTissue(normal, tissueUV, tissue.b, 0.0032 - 0.0014 * underside);
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${petalBacklight}`);
  };

  const leaf = new THREE.MeshStandardMaterial({
    name: 'Lanceolate blade', map: bladeMap, side: THREE.DoubleSide,
    roughness: 0.43, metalness: 0,
  });
  leaf.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
        ${tissueNormal}
        ${transmittedLight}`)
      .replace('#include <map_fragment>', `
        vec3 tissue = texture2D(map, vMapUv).rgb;
        float edge = abs(vMapUv.x * 2.0 - 1.0);
        float rib = exp(-edge * 45.0);
        vec3 blade = mix(vec3(0.037, 0.078, 0.046), vec3(0.14, 0.265, 0.10),
          clamp(tissue.r * 1.6 - 0.31 + 0.12 * vMapUv.y, 0.0, 1.0));
        blade = mix(blade, vec3(0.24, 0.32, 0.118), 0.48 * rib + 0.13 * tissue.g);
        if (!gl_FrontFacing) blade = mix(blade, vec3(0.129, 0.212, 0.104), 0.40);
        diffuseColor.rgb = blade;
      `)
      .replace('#include <normal_fragment_maps>', 'normal = raisedTissue(normal, vMapUv, tissue.b, 0.0015);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += blade * transmittedIrradiance(normal) *
          (0.11 + 0.06 * edge) * (1.0 - 0.62 * rib);`);
  };

  const stem = new THREE.MeshStandardMaterial({
    name: 'Stem cuticle', color: '#647b4c', map: bladeMap, roughness: 0.48,
  });
  const calyx = new THREE.MeshStandardMaterial({
    name: 'Receptacle and bud folds', color: '#839461', map: bladeMap, roughness: 0.58,
  });
  for (const green of [stem, calyx]) {
    green.onBeforeCompile = (shader) => {
      shader.uniforms.basalShade = { value: green === stem ? 0.87 : 0 };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
          uniform float basalShade;
          ${tissueNormal}`)
        .replace('#include <map_fragment>', `
          // Wrap longitudinal vascular striations smoothly around the tube's UV seam.
          vec2 barkUV = vec2(0.5 - 0.49 * cos(vMapUv.x * 6.283185), vMapUv.y);
          vec3 veins = texture2D(map, barkUV).rgb;
          diffuseColor.rgb *= (0.76 + 0.54 * veins.r) * (0.86 + 0.14 * vMapUv.y);
          diffuseColor.rgb *= 1.0 - basalShade * (1.0 - smoothstep(0.0, 0.3, vMapUv.y));
        `)
        .replace('#include <normal_fragment_maps>', 'normal = raisedTissue(normal, barkUV, veins.b, 0.0007);');
    };
  }
  const filament = new THREE.MeshStandardMaterial({
    name: 'Filament ivory', color: '#d7ce91', roughness: 0.53,
  });
  const stigma = new THREE.MeshStandardMaterial({
    name: 'Stigma', color: '#c1ad63', roughness: 0.55,
  });
  const pollen = new THREE.MeshStandardMaterial({
    name: 'Pollen grains', map: grainMap, roughness: 0.92, metalness: 0,
  });
  pollen.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
        ${tissueNormal}`)
      .replace('#include <map_fragment>', `
        vec3 grain = texture2D(map, vMapUv).rgb;
        diffuseColor.rgb = mix(vec3(0.22, 0.071, 0.019), vec3(0.87, 0.43, 0.090), grain.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.65, 0.20),
          smoothstep(0.74, 0.98, grain.r) * 0.73);
      `)
      .replace('#include <normal_fragment_maps>', 'normal = raisedTissue(normal, vMapUv, grain.b, 0.0015);');
  };

  let transitionRemaining = 0;
  return {
    petal, leaf, stem, calyx, filament, pollen, stigma, ready,
    setPalette(name: PaletteName) {
      for (const key of channels) targets[key].set(PALETTES[name][key]);
      transitionRemaining = 0.72;
    },
    update(dt: number) {
      if (transitionRemaining <= 0) return false;
      transitionRemaining = Math.max(0, transitionRemaining - dt);
      const mix = transitionRemaining > 0 ? 1 - Math.exp(-6.8 * dt) : 1;
      for (const key of channels) values[key].lerp(targets[key], mix);
      return true;
    },
    dispose() {
      for (const texture of [tepalMap, bladeMap, grainMap]) texture.dispose();
      for (const material of [petal, leaf, stem, calyx, filament, pollen, stigma]) material.dispose();
    },
  };
}

export type BotanicalMaterials = ReturnType<typeof makeMaterials>;
