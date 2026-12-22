/** The one material every sculpted thing uses. Adds packed textures, wounds, glow, flashes and burning away. */
import * as THREE from 'three';
import type { Model } from './model.ts';

export interface Skin extends THREE.MeshStandardMaterial {
  fx: {
    glow: { value: number };
    glowTint: { value: THREE.Color };
    /** 0 unhurt, 1 nearly dead: blood spreads along the wound mask. */
    wound: { value: number };
    blood: { value: THREE.Color };
    flash: { value: THREE.Color };
    /** 0 whole, 1 gone. */
    gone: { value: number };
    ember: { value: THREE.Color };
    rim: { value: THREE.Color };
  };
}

export const NOISE = /* glsl */ `
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + 1.), f.x), f.y); }
  float fbm3(vec2 p) { return (vnoise(p) * .5 + vnoise(mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1) * .25 + vnoise(mat2(1.6, 1.2, -1.2, 1.6) * p * 2. + 21.) * .125) * 1.12; }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; } return s; }
`;

export function skin(model: Model): Skin {
  const material = new THREE.MeshStandardMaterial({
    map: model.maps.color, normalMap: model.maps.normal, roughnessMap: model.maps.surface, metalnessMap: model.maps.surface, roughness: 1, metalness: 1,
  }) as Skin;
  const fx: Skin['fx'] = {
    glow: { value: 1 }, glowTint: { value: new THREE.Color(1, 1, 1) }, wound: { value: 0 }, blood: { value: new THREE.Color('#2e0405') },
    flash: { value: new THREE.Color(0, 0, 0) }, gone: { value: 0 }, ember: { value: new THREE.Color('#ff7a2a') }, rim: { value: new THREE.Color(0, 0, 0) },
  };
  material.fx = fx;
  material.onBeforeCompile = (shader) => {
    for (const [k, v] of Object.entries(fx)) shader.uniforms[`u_${k}`] = v;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float u_glow, u_wound, u_gone; uniform vec3 u_glowTint, u_blood, u_flash, u_ember, u_rim;
        float woundAt; vec4 packedNormal; float glowMask;`)
      .replace('#include <map_fragment>', `
        vec4 texel = texture2D(map, vMapUv);
        packedNormal = texture2D(normalMap, vNormalMapUv);
        glowMask = texel.a;
        if (u_gone > 0. && packedNormal.a * .8 + .1 < u_gone) discard;
        woundAt = smoothstep(1. - u_wound * .42, 1.14 - u_wound * .42, packedNormal.a + .16) * step(.001, u_wound);
        vec3 dye = min(pow(texel.rgb, vec3(2.0)) * 1.55, 1.);
        // Everything has been worn a long way: colors are pulled a little toward grey.
        dye = mix(vec3(dot(dye, vec3(.3, .55, .15))), dye, .84);
        diffuseColor.rgb *= mix(dye, u_blood, woundAt * .8);`)
      .replace('#include <roughnessmap_fragment>', `
        vec4 surfaceTexel = texture2D(roughnessMap, vRoughnessMapUv);
        float roughnessFactor = mix(surfaceTexel.g, .40, woundAt);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surfaceTexel.b * (1. - woundAt);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = vec3(packedNormal.xy * 2. - 1., 0.);
        mapN.z = sqrt(max(.02, 1. - dot(mapN.xy, mapN.xy)));
        normal = normalize(tbn * mapN);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += pow(texel.rgb, vec3(2.2)) * u_glowTint * glowMask * glowMask * u_glow * 7.;
        if (u_gone > 0.) totalEmissiveRadiance += u_ember * 9. * (1. - smoothstep(0., .09, packedNormal.a * .8 + .1 - u_gone));`)
      .replace('#include <aomap_fragment>', `
        float occlusion = packedNormal.b;
        reflectedLight.indirectDiffuse *= occlusion;
        reflectedLight.indirectSpecular *= clamp(pow(occlusion + saturate(dot(geometryNormal, geometryViewDir)), 2.) - 1. + occlusion, 0., 1.);
        reflectedLight.directSpecular *= smoothstep(0., .35, occlusion);
        reflectedLight.directDiffuse *= mix(1., occlusion, .45);
        float facing = 1. - saturate(dot(geometryNormal, geometryViewDir));
        totalEmissiveRadiance += u_rim * facing * facing * facing * occlusion + u_flash * (.10 + facing * facing * 1.6);`);
  };
  material.customProgramCacheKey = () => 'skin';
  return material;
}
