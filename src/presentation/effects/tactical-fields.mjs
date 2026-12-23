import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {RENDER_ORDER} from '../render-order.mjs'

const MAX_DISCS = 40
const MAX_DOMES = 16
const MAX_PILLARS = 28

const discVertexShader = `
attribute vec4 aFieldState; // x: mode, y: progress [0..1], z: team (0/1), w: seedPhase
varying vec2 vCentered;
varying vec4 vState;
void main() {
  vCentered = uv * 2.0 - 1.0;
  vState = aFieldState;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`

const discFragmentShader = `
uniform float uTfTime;
varying vec2 vCentered;
varying vec4 vState;

float tfHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float tfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(tfHash21(i), tfHash21(i + vec2(1.0, 0.0)), f.x),
    mix(tfHash21(i + vec2(0.0, 1.0)), tfHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  float r = length(vCentered);
  if (r > 1.02) discard;
  float mode = vState.x;
  float prog = clamp(vState.y, 0.0, 1.0);
  float team = vState.z;
  float phase = vState.w;
  float fw = max(fwidth(r), 0.0045);
  float ang = atan(vCentered.y, vCentered.x);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (mode < 1.5) {
    // 1.0: Psi Storm — deep cosmic cobalt-indigo storm cloud vortex + razor-sharp Lichtenberg plasma arcs
    float env = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.86, 1.0, prog));
    float swirl = tfNoise(vCentered * 3.8 + vec2(cos(uTfTime * 2.4), sin(uTfTime * 2.4)) * 1.3 + phase);
    float swirl2 = tfNoise(vCentered * 7.5 - vec2(sin(uTfTime * 3.7), cos(uTfTime * 3.7)) * 1.9);
    float moat = (1.0 - smoothstep(0.24, 0.99, r)) * (0.68 + 0.22 * swirl) +
                 (1.0 - smoothstep(0.0, 0.08, abs(r - 0.94))) * 0.56;
    float outerRim = 1.0 - smoothstep(fw * 0.8, fw * 2.5, abs(r - 0.94));
    float arcWave = abs(r - (0.26 + 0.48 * fract(uTfTime * 1.45 + phase) + (swirl2 - 0.5) * 0.18));
    float arcBolt = (1.0 - smoothstep(0.0, fw * 2.6, arcWave)) * smoothstep(0.30, 0.76, swirl2);
    float spokes = pow(0.5 + 0.5 * sin(ang * 7.0 + swirl2 * 9.5 - uTfTime * 8.5), 4.8) * (1.0 - smoothstep(0.10, 0.96, r));
    float glow = outerRim * 0.95 + arcBolt * 1.35 + spokes * 1.05;
    vec3 voidIndigo = mix(vec3(0.008, 0.028, 0.16), vec3(0.018, 0.085, 0.36), swirl);
    vec3 stormCyan = mix(vec3(0.08, 0.62, 1.0), vec3(0.72, 0.97, 1.0), clamp(arcBolt * 0.9 + spokes * 0.7, 0.0, 1.0));
    col = mix(voidIndigo, stormCyan, clamp(glow * 0.92 / max(0.05, moat * 0.72 + glow), 0.0, 1.0));
    alpha = clamp((moat + glow * 0.90) * env, 0.0, 0.96);
  } else if (mode < 2.5) {
    // 2.0: Guardian Shield ground perimeter conduit ring (high contrast on bright Whitebox & dark terrain)
    float rimMoat = (1.0 - smoothstep(0.0, 0.065, abs(r - 0.96))) * 0.74 +
                    (1.0 - smoothstep(0.55, 0.99, r)) * 0.14;
    float outerLine = 1.0 - smoothstep(fw * 0.7, fw * 2.4, abs(r - 0.96));
    float seg = smoothstep(-0.2, 0.25, cos(ang * 6.0 - uTfTime * 1.8));
    float innerHarm = (1.0 - smoothstep(fw * 0.7, fw * 2.2, abs(r - 0.90))) * 0.68;
    float hexNodes = pow(0.5 + 0.5 * cos(ang * 6.0 - uTfTime * 1.8), 10.0) *
                     (1.0 - smoothstep(0.0, 0.045, abs(r - 0.96)));
    float lineE = outerLine * (0.58 + 0.42 * seg) + innerHarm + hexNodes * 0.95;
    vec3 lineCol = mix(vec3(0.05, 0.68, 1.0), vec3(0.62, 0.97, 1.0), clamp(hexNodes + outerLine * 0.45, 0.0, 1.0));
    col = mix(vec3(0.008, 0.042, 0.20), lineCol, clamp(lineE * 0.96 / max(0.05, rimMoat * 0.65 + lineE), 0.0, 1.0));
    alpha = clamp(rimMoat + lineE * 0.92, 0.0, 0.96);
  } else if (mode < 3.5) {
    // 3.0: Chrono Boost golden-cyan Khalai temporal astrolabe ground ring
    float moat = (1.0 - smoothstep(0.0, 0.11, abs(r - 0.84))) * 0.48;
    float rOuter = 1.0 - smoothstep(fw * 0.7, fw * 2.2, abs(r - 0.90));
    float rInner = 1.0 - smoothstep(fw * 0.7, fw * 2.2, abs(r - 0.74));
    float seg1 = smoothstep(-0.1, 0.25, cos(ang * 8.0 - uTfTime * 3.4));
    float seg2 = smoothstep(-0.15, 0.25, cos(ang * 6.0 + uTfTime * 4.2));
    float dial = (1.0 - smoothstep(0.0, 0.045, abs(sin(ang * 6.0 - uTfTime * 1.6)))) *
                 smoothstep(0.74, 0.78, r) * (1.0 - smoothstep(0.88, 0.92, r));
    float cyanPart = rOuter * (0.4 + 0.6 * seg1) + dial * 0.75;
    float goldPart = rInner * (0.4 + 0.6 * seg2);
    float tot = cyanPart + goldPart;
    vec3 runeCol = mix(vec3(0.06, 0.62, 1.0), vec3(0.95, 0.62, 0.08), clamp(goldPart / max(0.04, tot), 0.0, 1.0));
    col = mix(vec3(0.010, 0.040, 0.14), runeCol, clamp(tot * 1.1 / max(0.05, moat + tot), 0.0, 1.0));
    alpha = clamp(moat + tot * 0.92, 0.0, 0.94);
  } else if (mode < 4.5) {
    // 4.0: Purification Nova contracting solar-cyan detonation lock
    float contractR = mix(0.92, 0.18, prog);
    float outerRing = 1.0 - smoothstep(fw * 0.7, fw * 2.3, abs(r - 0.94));
    float lockRing = 1.0 - smoothstep(fw * 0.8, fw * 2.6, abs(r - contractR));
    float coreGlow = exp(-r * 4.2) * (0.55 + 0.45 * prog);
    float moat = (1.0 - smoothstep(0.15, 0.96, r)) * 0.34;
    vec3 novaCol = mix(vec3(0.08, 0.64, 1.0), vec3(0.98, 0.56, 0.06), clamp(lockRing + coreGlow * 0.7, 0.0, 1.0));
    float glow = outerRing * 0.72 + lockRing * 1.15 + coreGlow;
    col = mix(vec3(0.012, 0.042, 0.14), novaCol, clamp(glow / max(0.05, moat + glow), 0.0, 1.0));
    alpha = clamp(moat + glow * 0.92, 0.0, 0.95);
  } else if (mode < 5.5) {
    // 5.0: Corrosive Bile molten-amber impact countdown reticle
    float countR = mix(0.92, 0.14, prog);
    float outerLine = 1.0 - smoothstep(fw * 0.7, fw * 2.4, abs(r - 0.93));
    float sweepLine = 1.0 - smoothstep(fw * 0.8, fw * 2.9, abs(r - countR));
    float cross = (1.0 - smoothstep(0.0, 0.05, min(abs(vCentered.x), abs(vCentered.y)))) *
                  smoothstep(0.26, 0.34, r) * (1.0 - smoothstep(0.84, 0.92, r));
    float moat = (1.0 - smoothstep(0.14, 0.98, r)) * (0.64 + 0.20 * prog);
    float glow = outerLine * 0.95 + sweepLine * 1.3 + cross * 0.82;
    vec3 bileCol = mix(vec3(0.96, 0.28, 0.02), vec3(1.0, 0.80, 0.16), clamp(sweepLine, 0.0, 1.0));
    col = mix(vec3(0.16, 0.028, 0.004), bileCol, clamp(glow / max(0.05, moat * 0.72 + glow), 0.0, 1.0));
    alpha = clamp(moat + glow * 0.92, 0.0, 0.96);
  } else if (mode < 6.5) {
    // 6.0: Viper Blinding Cloud — churning volumetric emerald-chartreuse spore miasma
    float env = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.88, 1.0, prog));
    vec2 rotUv = mat2(cos(uTfTime * 0.7), -sin(uTfTime * 0.7), sin(uTfTime * 0.7), cos(uTfTime * 0.7)) * vCentered;
    float n1 = tfNoise(rotUv * 3.6 + phase);
    float n2 = tfNoise(rotUv * 7.2 - uTfTime * 0.9);
    float cloud = smoothstep(0.14, 0.74, 0.60 * n1 + 0.40 * n2) * (1.0 - smoothstep(0.46, 0.99, r));
    float moat = (1.0 - smoothstep(0.32, 0.98, r)) * 0.58;
    float rim = (1.0 - smoothstep(fw * 0.8, fw * 3.0, abs(r - 0.93))) * 0.78;
    col = mix(vec3(0.016, 0.12, 0.018), vec3(0.30, 0.88, 0.05), clamp(n2 * 0.82 + rim * 0.7, 0.0, 1.0));
    alpha = clamp((max(moat, cloud * 0.88) + rim * 0.7) * env, 0.0, 0.95);
  } else if (mode < 7.5) {
    // 7.0: Orbital Scanner Sweep — crisp fwidth radar rings + rotating sweep fan wedge
    float moat = (1.0 - smoothstep(0.0, 0.065, abs(r - 0.96))) * 0.68 +
                 (1.0 - smoothstep(0.25, 0.98, r)) * 0.18;
    float outerR = 1.0 - smoothstep(fw * 0.7, fw * 2.2, abs(r - 0.96));
    float midR = (1.0 - smoothstep(fw * 0.7, fw * 2.1, abs(r - 0.56))) * 0.68;
    float ticks = pow(0.5 + 0.5 * cos(ang * 24.0), 12.0) * smoothstep(0.89, 0.92, r) * (1.0 - smoothstep(0.96, 0.98, r));
    float sweepAng = uTfTime * 3.2;
    float dAng = mod(ang - sweepAng + 6.2831853, 6.2831853);
    float leadArm = (1.0 - smoothstep(0.0, 0.042, dAng)) * (1.0 - smoothstep(0.94, 0.98, r));
    float fanTrail = smoothstep(1.25, 0.0, dAng) * 0.54 * (1.0 - smoothstep(0.90, 0.97, r));
    float glow = outerR * 0.98 + midR + ticks * 0.85 + leadArm * 1.25 + fanTrail;
    col = mix(vec3(0.008, 0.14, 0.10), vec3(0.06, 0.92, 0.62), clamp(outerR * 0.85 + midR * 0.7 + ticks + leadArm + fanTrail * 0.55, 0.0, 1.0));
    alpha = clamp(moat + glow * 0.90, 0.0, 0.95);
  } else {
    // 8.0: Liberator Defender Mode Tactical Artillery Zone
    vec3 teamHi = team < 0.5 ? vec3(0.06, 0.64, 1.0) : vec3(0.96, 0.16, 0.06);
    vec3 teamLo = team < 0.5 ? vec3(0.008, 0.045, 0.18) : vec3(0.18, 0.02, 0.01);
    float moat = (1.0 - smoothstep(0.0, 0.065, abs(r - 0.95))) * 0.68 +
                 (1.0 - smoothstep(0.25, 0.97, r)) * 0.24;
    float outerR = 1.0 - smoothstep(fw * 0.7, fw * 2.3, abs(r - 0.95));
    float dash = smoothstep(-0.1, 0.15, cos(ang * 12.0 + uTfTime * 1.2));
    float bracket = (1.0 - smoothstep(fw * 0.7, fw * 2.3, abs(r - 0.84))) *
                    smoothstep(0.48, 0.70, cos(ang * 4.0 - uTfTime * 0.9));
    float reticle = (1.0 - smoothstep(fw * 0.7, fw * 2.1, abs(r - 0.24))) * 0.65;
    float glow = outerR * (0.56 + 0.44 * dash) + bracket * 1.05 + reticle;
    col = mix(teamLo, teamHi, clamp(glow * 1.05 / max(0.05, moat * 0.6 + glow), 0.0, 1.0));
    alpha = clamp(moat + glow * 0.90, 0.0, 0.95);
  }

  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`

const domeVertexShader = `
attribute vec4 aDomeState; // x: mode (1=guardian, 2=nova), y: progress, z: team, w: phase
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalPos;
varying vec4 vState;
void main() {
  vLocalPos = position;
  vState = aDomeState;
  vec4 worldPos = instanceMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * worldPos;
  mat3 instMat3 = mat3(instanceMatrix);
  vec3 invScale2 = 1.0 / max(vec3(1e-4), vec3(
    dot(instMat3[0], instMat3[0]),
    dot(instMat3[1], instMat3[1]),
    dot(instMat3[2], instMat3[2])
  ));
  vNormalV = normalize(normalMatrix * normalize(instMat3 * (normal * invScale2)));
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`

const domeFragmentShader = `
uniform float uTfTime;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalPos;
varying vec4 vState;

float domeHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float domeNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(domeHash21(i), domeHash21(i + vec2(1.0, 0.0)), f.x),
    mix(domeHash21(i + vec2(0.0, 1.0)), domeHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float hexGridDist(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  vec2 nearest = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
  nearest = abs(nearest);
  return 0.5 - max(dot(nearest, s * 0.5), nearest.x);
}

void main() {
  float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
  float mode = vState.x;
  float prog = vState.y;
  float phase = vState.w;

  if (mode < 1.5) {
    // 1.0: Sentry Guardian Shield 3D Hexagonal Force Dome (4.5-grid radius, royal-sapphire sheath + electric-cyan honeycomb)
    float fresnel = pow(1.0 - ndv, 1.68);
    float groundFade = smoothstep(0.0, 0.08, vLocalPos.y);
    float hexD = hexGridDist(vLocalPos.xz * 7.2 + vec2(0.0, uTfTime * 0.14));
    float hexFw = max(fwidth(hexD), 0.014);
    float hexSheath = (1.0 - smoothstep(0.0, hexFw * 3.4, hexD)) * (0.58 + 0.42 * fresnel);
    float hexCore = (1.0 - smoothstep(0.0, hexFw * 1.45, hexD)) * (0.64 + 0.36 * fresnel);
    float pulseBand = exp(-pow((vLocalPos.y - fract(uTfTime * 0.48 + phase * 0.1)) / 0.075, 2.0)) * 0.58;
    float crownRing = (1.0 - smoothstep(0.0, 0.035, abs(length(vLocalPos.xz) - 0.22))) * smoothstep(0.75, 0.96, vLocalPos.y) * 0.85;

    float veil = (0.20 + 0.64 * fresnel + hexSheath * 0.42) * groundFade;
    float glow = (hexCore * 1.10 + pulseBand * 0.72 + crownRing + fresnel * 0.52) * groundFade;
    float alpha = clamp(veil + glow * 0.54, 0.0, 0.92);
    if (alpha < 0.006) discard;

    vec3 darkSapphire = vec3(0.008, 0.052, 0.26);
    vec3 electricCyan = mix(vec3(0.04, 0.62, 1.0), vec3(0.64, 0.97, 1.0), clamp(hexCore * 0.85 + crownRing, 0.0, 1.0));
    vec3 col = mix(darkSapphire, electricCyan, clamp(glow * 0.88 / max(0.05, veil * 0.75 + glow), 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  } else if (mode < 2.5) {
    // 2.0: Disruptor Purification Nova 3D Solar-Cyan Singularity Sphere
    float coreAlpha = pow(ndv, 1.1) * 0.92;
    float rim = pow(1.0 - ndv, 2.2) * 0.95;
    float swirl = sin(vLocalPos.y * 12.0 - uTfTime * 8.0 + atan(vLocalPos.z, vLocalPos.x) * 3.0) * 0.5 + 0.5;
    vec3 col = mix(vec3(0.96, 0.48, 0.04), vec3(0.32, 0.88, 1.0), clamp(rim + swirl * 0.42, 0.0, 1.0));
    float alpha = clamp(coreAlpha + rim * 0.6, 0.0, 0.95);
    if (alpha < 0.006) discard;
    gl_FragColor = vec4(col, alpha);
  } else {
    // 3.0: Viper Blinding Cloud 3D Volumetric Spore Canopy
    float env = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.88, 1.0, prog));
    float n1 = domeNoise(vLocalPos.xz * 3.8 + vec2(uTfTime * 0.45, -uTfTime * 0.35) + phase);
    float n2 = domeNoise(vLocalPos.xz * 7.6 - vec2(uTfTime * 0.7, uTfTime * 0.5));
    float billow = smoothstep(0.18, 0.76, 0.6 * n1 + 0.4 * n2);
    float groundFade = smoothstep(0.0, 0.14, vLocalPos.y);
    float fresnel = pow(1.0 - ndv, 1.8);
    float alpha = clamp((0.28 + billow * 0.52 + fresnel * 0.28) * groundFade * env, 0.0, 0.88);
    if (alpha < 0.006) discard;
    vec3 col = mix(vec3(0.014, 0.13, 0.018), vec3(0.34, 0.90, 0.06), clamp(billow * 0.78 + fresnel * 0.4, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
}
`

const pillarVertexShader = `
attribute vec4 aPillarState; // x: mode (1=chrono, 2=psi_storm, 3=fungal_or_prismatic), y: progress, z: variant, w: phase
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vAzimuth;
varying vec4 vState;
void main() {
  vUv = uv;
  vAzimuth = atan(position.z, position.x);
  vState = aPillarState;
  vec4 worldPos = instanceMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * worldPos;
  mat3 instMat3 = mat3(instanceMatrix);
  vNormalV = normalize(normalMatrix * normalize(instMat3 * normal));
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`

const pillarFragmentShader = `
uniform float uTfTime;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vAzimuth;
varying vec4 vState;

void main() {
  float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
  float edgeFade = smoothstep(0.04, 0.45, ndv);
  float vertFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.48, 1.0, vUv.y));
  float mode = vState.x;
  float prog = vState.y;
  float variant = vState.z;
  float phase = vState.w;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (mode < 1.5) {
    // 1.0: Chrono Boost upward-streaming golden & electric-cyan temporal ribbons
    float hCyan = pow(sin(vAzimuth * 4.0 - vUv.y * 8.0 + uTfTime * 5.6 + phase) * 0.5 + 0.5, 3.4);
    float hGold = pow(sin(vAzimuth * 3.0 + vUv.y * 10.0 - uTfTime * 4.8 + phase) * 0.5 + 0.5, 3.8);
    float ringY = fract(uTfTime * 0.85 + phase);
    float timeBand = exp(-pow((vUv.y - ringY) / 0.055, 2.0)) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
    float glow = (hCyan * 0.76 + hGold * 0.72) * vertFade + timeBand * 0.65;
    float veil = 0.16 * vertFade;
    vec3 ribbonCol = mix(vec3(0.06, 0.62, 1.0), vec3(0.95, 0.62, 0.08), clamp(hGold / max(0.04, hCyan + hGold), 0.0, 1.0));
    col = mix(vec3(0.010, 0.042, 0.15), ribbonCol, clamp(glow * 1.15 / max(0.04, veil + glow), 0.0, 1.0));
    alpha = clamp((veil + glow * 0.84) * edgeFade, 0.0, 0.90);
  } else if (mode < 2.5) {
    // 2.0: Psi Storm crackling vertical lightning vortex column
    float env = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.86, 1.0, prog));
    float jag = sin(vUv.y * 26.0 + uTfTime * 19.0 + phase * 6.0) * 0.34 + cos(vUv.y * 43.0 - uTfTime * 23.0) * 0.20;
    float bolt1 = exp(-pow(sin(vAzimuth * 2.0 + jag - uTfTime * 4.5) * 4.2, 2.0));
    float bolt2 = exp(-pow(sin(vAzimuth * 3.0 - jag * 1.2 + uTfTime * 6.0) * 4.8, 2.0));
    float glow = (bolt1 * 1.15 + bolt2 * 0.92) * vertFade;
    float veil = 0.38 * vertFade;
    col = mix(vec3(0.010, 0.038, 0.22), mix(vec3(0.08, 0.62, 1.0), vec3(0.78, 0.98, 1.0), bolt1), clamp(glow * 1.05 / max(0.05, veil * 0.8 + glow), 0.0, 1.0));
    alpha = clamp((veil + glow * 0.92) * edgeFade * env, 0.0, 0.96);
  } else {
    // 3.0: Fungal Growth bio-snare (variant < 0.5) OR Void Ray Prismatic Alignment aura (variant >= 0.5)
    float h1 = pow(sin(vAzimuth * 5.0 - vUv.y * 9.0 + uTfTime * 5.0 + phase) * 0.5 + 0.5, 2.6);
    float veil = 0.22 * vertFade;
    float glow = h1 * 0.92 * vertFade;
    col = variant < 0.5
      ? mix(vec3(0.02, 0.16, 0.015), vec3(0.32, 0.90, 0.06), clamp(glow * 1.2, 0.0, 1.0))
      : mix(vec3(0.02, 0.22, 0.58), vec3(0.56, 0.96, 1.0), clamp(glow * 1.2, 0.0, 1.0));
    alpha = clamp((veil + glow) * edgeFade, 0.0, 0.90);
  }

  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`

/**
 * Zero-allocation 3-draw-call GPU Instanced 3D Tactical & Persistent Ability Field Renderer:
 *   - Sentry Guardian Shield (`guardianShield`: 3D hexagonal Fresnel dome + ground conduit ring)
 *   - Nexus Chrono Boost (`chronoBoosted`: 3D golden-cyan temporal vortex + Khalai astrolabe ground ring)
 *   - High Templar Psi Storm (`psi_storm`: dark-indigo contrast storm moat + crackling lightning column)
 *   - Disruptor Purification Nova (`purification_nova`: contracting solar-cyan lock + 3D core orb)
 *   - Ravager Corrosive Bile (`corrosive_bile`: molten-amber impact countdown reticle)
 *   - Viper Blinding Cloud (`blinding_cloud`: volumetric churning emerald bio-miasma)
 *   - Orbital Command Scanner Sweep (`sweeps`: `fwidth` radar sweep sector fan + range rings)
 *   - Liberator Defender Zone (`liberatorZone`: `fwidth` team-colored artillery lock reticle)
 *   - Infestor Fungal Snare & Void Ray Prismatic Overcharge (`fungalSlowed` / `prismatic`)
 */
export class TacticalFieldVfx {
  #timeUniform = {value: 0}
  #discGeo
  #discMat
  #discMesh
  #discStates = new Float32Array(MAX_DISCS * 4)
  #discStateAttr

  #domeGeo
  #domeMat
  #domeMesh
  #domeStates = new Float32Array(MAX_DOMES * 4)
  #domeStateAttr

  #pillarGeo
  #pillarMat
  #pillarMesh
  #pillarStates = new Float32Array(MAX_PILLARS * 4)
  #pillarStateAttr

  #tmpMat = new T.Matrix4()
  #tmpPos = new T.Vector3()
  #tmpQuat = new T.Quaternion()
  #tmpScale = new T.Vector3()
  #prewarmed = false
  #surfaceHeightAt

  constructor(scene, surfaceHeightAt = () => 0) {
    this.#surfaceHeightAt = surfaceHeightAt

    // 1. Ground Tactical & Psionic Discs
    this.#discGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.#discStateAttr = new T.InstancedBufferAttribute(this.#discStates, 4)
    this.#discStateAttr.setUsage(T.DynamicDrawUsage)
    this.#discGeo.setAttribute('aFieldState', this.#discStateAttr)
    this.#discMat = new T.ShaderMaterial({
      uniforms: {uTfTime: this.#timeUniform},
      vertexShader: discVertexShader,
      fragmentShader: discFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
    this.#discMesh = new T.InstancedMesh(this.#discGeo, this.#discMat, MAX_DISCS)
    this.#discMesh.count = 0
    this.#discMesh.frustumCulled = false
    this.#discMesh.castShadow = false
    this.#discMesh.receiveShadow = false
    this.#discMesh.renderOrder = RENDER_ORDER.GROUND_GUIDE + 1
    this.#discMesh.name = 'vfx.tactical.discs'
    scene.add(this.#discMesh)

    // 2. 3D Protective & Singularity Domes
    this.#domeGeo = new T.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.#domeStateAttr = new T.InstancedBufferAttribute(this.#domeStates, 4)
    this.#domeStateAttr.setUsage(T.DynamicDrawUsage)
    this.#domeGeo.setAttribute('aDomeState', this.#domeStateAttr)
    this.#domeMat = new T.ShaderMaterial({
      uniforms: {uTfTime: this.#timeUniform},
      vertexShader: domeVertexShader,
      fragmentShader: domeFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
    })
    this.#domeMesh = new T.InstancedMesh(this.#domeGeo, this.#domeMat, MAX_DOMES)
    this.#domeMesh.count = 0
    this.#domeMesh.frustumCulled = false
    this.#domeMesh.castShadow = false
    this.#domeMesh.receiveShadow = false
    this.#domeMesh.renderOrder = RENDER_ORDER.MODEL_TRANSPARENT + 1
    this.#domeMesh.name = 'vfx.tactical.domes'
    scene.add(this.#domeMesh)

    // 3. 3D Vertical Temporal / Storm / Snare Pillars
    this.#pillarGeo = new T.CylinderGeometry(1, 1, 1, 24, 1, true)
    this.#pillarGeo.translate(0, 0.5, 0)
    this.#pillarStateAttr = new T.InstancedBufferAttribute(this.#pillarStates, 4)
    this.#pillarStateAttr.setUsage(T.DynamicDrawUsage)
    this.#pillarGeo.setAttribute('aPillarState', this.#pillarStateAttr)
    this.#pillarMat = new T.ShaderMaterial({
      uniforms: {uTfTime: this.#timeUniform},
      vertexShader: pillarVertexShader,
      fragmentShader: pillarFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
    })
    this.#pillarMesh = new T.InstancedMesh(this.#pillarGeo, this.#pillarMat, MAX_PILLARS)
    this.#pillarMesh.count = 0
    this.#pillarMesh.frustumCulled = false
    this.#pillarMesh.castShadow = false
    this.#pillarMesh.receiveShadow = false
    this.#pillarMesh.renderOrder = RENDER_ORDER.VFX_FLAME
    this.#pillarMesh.name = 'vfx.tactical.pillars'
    scene.add(this.#pillarMesh)
  }

  setSurfaceHeightAt(fn) {
    if (typeof fn === 'function') this.#surfaceHeightAt = fn
  }

  prewarm(renderer, camera, scene, fieldTarget = null) {
    if (this.#prewarmed || !renderer || !camera || !scene) return
    this.#prewarmed = true
    const tiny = this.#tmpMat.makeScale(0.0001, 0.0001, 0.0001)
    const discProxy = new T.InstancedMesh(this.#discGeo, this.#discMat, 1)
    const domeProxy = new T.InstancedMesh(this.#domeGeo, this.#domeMat, 1)
    const pillarProxy = new T.InstancedMesh(this.#pillarGeo, this.#pillarMat, 1)
    for (const p of [discProxy, domeProxy, pillarProxy]) {
      p.frustumCulled = false
      p.setMatrixAt(0, tiny)
    }
    const holder = new T.Group()
    holder.add(discProxy, domeProxy, pillarProxy)
    const done = () => {
      holder.clear()
      discProxy.dispose()
      domeProxy.dispose()
      pillarProxy.dispose()
    }

    const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
    try {
      if (fieldTarget) renderer.setRenderTarget(fieldTarget)
      if (typeof renderer.compileAsync === 'function') {
        renderer.compileAsync(holder, camera, scene).then(done, done)
      } else {
        renderer.compile(holder, camera, scene)
        done()
      }
    } finally {
      if (fieldTarget) renderer.setRenderTarget(prevTarget)
    }
  }

  update(frame, timeSeconds, poses = null, battleLights = null) {
    this.#timeUniform.value = timeSeconds
    let discIdx = 0
    let domeIdx = 0
    let pillarIdx = 0

    const pushDisc = (x, y, z, radius, mode, progress, team, phase) => {
      if (discIdx >= MAX_DISCS) return
      this.#tmpPos.set(x, y + 0.65, z)
      this.#tmpScale.set(radius, 1, radius)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#discMesh.setMatrixAt(discIdx, this.#tmpMat)
      const o = discIdx * 4
      this.#discStates[o] = mode
      this.#discStates[o + 1] = progress
      this.#discStates[o + 2] = team
      this.#discStates[o + 3] = phase
      discIdx++
    }

    const pushDome = (x, y, z, rx, ry, mode, progress, team, phase) => {
      if (domeIdx >= MAX_DOMES) return
      this.#tmpPos.set(x, y, z)
      this.#tmpScale.set(rx, ry, rx)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#domeMesh.setMatrixAt(domeIdx, this.#tmpMat)
      const o = domeIdx * 4
      this.#domeStates[o] = mode
      this.#domeStates[o + 1] = progress
      this.#domeStates[o + 2] = team
      this.#domeStates[o + 3] = phase
      domeIdx++
    }

    const pushPillar = (x, y, z, radius, height, mode, progress, variant, phase) => {
      if (pillarIdx >= MAX_PILLARS) return
      this.#tmpPos.set(x, y, z)
      this.#tmpScale.set(radius, height, radius)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#pillarMesh.setMatrixAt(pillarIdx, this.#tmpMat)
      const o = pillarIdx * 4
      this.#pillarStates[o] = mode
      this.#pillarStates[o + 1] = progress
      this.#pillarStates[o + 2] = variant
      this.#pillarStates[o + 3] = phase
      pillarIdx++
    }

    // 1. Active Ground/Air AoE Hazard Zones (`psi_storm`, `purification_nova`, `corrosive_bile`, `blinding_cloud`)
    if (frame?.hazardZones) {
      for (let i = 0; i < frame.hazardZones.length; i++) {
        const hz = frame.hazardZones[i]
        const gy = this.#surfaceHeightAt(hz.x, hz.y)
        const phase = ((Math.round(hz.x * 0.13 + hz.y * 0.17) & 255) / 255) * 6.28
        if (hz.kind === 'psi_storm') {
          pushDisc(hz.x, gy, hz.y, hz.r * 1.06, 1.0, hz.progress, hz.team, phase)
          pushPillar(hz.x, gy, hz.y, hz.r * 0.88, hz.r * 1.65, 2.0, hz.progress, 0, phase)
          battleLights?.pulse?.(`psi_${i}`, hz.x, gy + 26, hz.y, 0x2ca8ff, 0.65, hz.r * 2.2, 0.12)
        } else if (hz.kind === 'purification_nova') {
          pushDisc(hz.x, gy, hz.y, hz.r, 4.0, hz.progress, hz.team, phase)
          pushDome(hz.x, gy + 12, hz.y, 11, 11, 2.0, hz.progress, hz.team, phase)
          battleLights?.pulse?.(`nova_${i}`, hz.x, gy + 20, hz.y, 0xffaa28, 0.85, hz.r * 2.2, 0.12)
        } else if (hz.kind === 'corrosive_bile') {
          pushDisc(hz.x, gy, hz.y, hz.r, 5.0, hz.progress, hz.team, phase)
        } else if (hz.kind === 'blinding_cloud') {
          pushDisc(hz.x, gy, hz.y, hz.r * 1.05, 6.0, hz.progress, hz.team, phase)
          pushDome(hz.x, gy, hz.y, hz.r * 1.02, hz.r * 0.58, 3.0, hz.progress, hz.team, phase)
        }
      }
    }

    // 2. Orbital Command Scanner Sweeps (`frame.sweeps`)
    if (frame?.sweeps) {
      for (let i = 0; i < frame.sweeps.length; i++) {
        const s = frame.sweeps[i]
        if (s.team === 0) {
          const gy = this.#surfaceHeightAt(s.x, s.y)
          pushDisc(s.x, gy, s.y, s.r, 7.0, 0.5, 0, i * 1.1)
        }
      }
    }

    // 3. Entity-Anchored Persistent Fields (`guardianShield`, `chronoBoosted`, `liberatorZone`, `fungalSlowed`, `prismatic`)
    const entities = Array.isArray(poses) ? poses : frame?.entities
    if (entities) {
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (e.hp <= 0) continue
        const ex = e.x
        const ez = e.y
        const gy = this.#surfaceHeightAt(ex, ez)
        const phase = (e.id % 19) * 0.33

        if (e.guardianShield) {
          const shieldR = 4.5 * SC2_SCALE // 144 world units — matches `gridToWorld(4.5)` in `sc2-data/effects.ts`
          pushDisc(ex, gy, ez, shieldR, 2.0, 0.5, e.team, phase)
          pushDome(ex, gy, ez, shieldR, shieldR * 0.72, 1.0, 0.5, e.team, phase)
        }
        if (e.chronoBoosted) {
          const br = Math.max(28, (D[e.kind]?.r ?? 38) * 1.24)
          pushDisc(ex, gy, ez, br, 3.0, 0.5, e.team, phase)
          pushPillar(ex, gy, ez, br * 0.86, Math.max(58, br * 1.55), 1.0, 0.5, 0, phase)
        }
        if (e.liberatorZone) {
          const lz = e.liberatorZone
          const lgy = this.#surfaceHeightAt(lz.x, lz.y)
          pushDisc(lz.x, lgy, lz.y, lz.r, 8.0, 0.5, e.team, phase)
        }
        if (e.prismatic) {
          const ur = Math.max(16, (D[e.kind]?.r ?? 20) * 0.92)
          const flyY = gy + (e.flying ? 62 : 0)
          pushPillar(ex, flyY - 10, ez, ur, 28, 3.0, 0.5, 1.0, phase)
        } else if (e.fungalSlowed) {
          const ur = Math.max(11, (D[e.kind]?.r ?? 14) * 0.95)
          pushPillar(ex, gy, ez, ur, Math.max(22, ur * 1.6), 3.0, 0.5, 0.0, phase)
        }
      }
    }

    this.#discMesh.count = discIdx
    if (discIdx > 0) {
      this.#discMesh.instanceMatrix.needsUpdate = true
      this.#discStateAttr.needsUpdate = true
    }
    this.#domeMesh.count = domeIdx
    if (domeIdx > 0) {
      this.#domeMesh.instanceMatrix.needsUpdate = true
      this.#domeStateAttr.needsUpdate = true
    }
    this.#pillarMesh.count = pillarIdx
    if (pillarIdx > 0) {
      this.#pillarMesh.instanceMatrix.needsUpdate = true
      this.#pillarStateAttr.needsUpdate = true
    }
  }

  reset() {
    this.#discMesh.count = 0
    this.#domeMesh.count = 0
    this.#pillarMesh.count = 0
  }

  dispose() {
    this.reset()
    this.#discMesh.removeFromParent()
    this.#domeMesh.removeFromParent()
    this.#pillarMesh.removeFromParent()
    this.#discGeo.dispose()
    this.#domeGeo.dispose()
    this.#pillarGeo.dispose()
    this.#discMat.dispose()
    this.#domeMat.dispose()
    this.#pillarMat.dispose()
  }
}
