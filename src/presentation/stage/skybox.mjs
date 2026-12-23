import * as T from 'three'

const SKYBOX_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`

// Pure procedural fallback skybox (zero textures, zero PMREM/render-targets).
// Only visible on off-platform pixels (e.g. overview mode or depressed border cuts).
const SKYBOX_FRAG = `
uniform vec2 uResolution;
uniform vec2 uPan;
uniform float uZoomSpan;
uniform float uTime;
uniform float uMode;     // 0 = clear/orbital, 1 = rain, 2 = snow, 3 = sand
uniform float uWhitebox; // 1 = coordinate whitebox, 0 = formal terrain
uniform float uFlash;
uniform vec2 uWind;
varying vec2 vUv;

float skyHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 skyHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(skyHash21(i), skyHash21(i + vec2(1.0, 0.0)), u.x),
    mix(skyHash21(i + vec2(0.0, 1.0)), skyHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float skyFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    sum += amp * skyNoise(p);
    p = rot * p * 2.03 + vec2(13.7, 7.9);
    amp *= 0.50;
  }
  return sum;
}

vec3 starField(vec2 ang, float density, float sizeScale, float seed) {
  vec2 grid = ang * density + seed;
  vec2 id = floor(grid);
  vec2 local = fract(grid) - 0.5;
  float rnd = skyHash21(id + seed);
  if (rnd < 0.76) return vec3(0.0);

  vec2 jitter = (skyHash22(id + seed * 1.7) - 0.5) * 0.66;
  float dist = length(local - jitter);
  float px = max(length(fwidth(grid)), 0.0015);
  float mag = smoothstep(0.76, 0.998, rnd);
  float radius = max(px * 0.85, 0.013 * sizeScale * (0.65 + 0.70 * mag));
  float core = 1.0 - smoothstep(radius * 0.35, radius * 1.35, dist);
  float halo = exp(-dist / max(px * 2.0, 0.042 * sizeScale)) * 0.35 * mag;

  float temp = skyHash21(id + 29.3);
  vec3 tint = mix(
    vec3(0.66, 0.80, 1.00),
    mix(vec3(0.95, 0.97, 1.00), vec3(1.00, 0.82, 0.60), smoothstep(0.45, 0.95, temp)),
    smoothstep(0.10, 0.55, temp)
  );
  return tint * (core * (0.45 + 1.35 * mag) + halo);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 ndc = (vUv - 0.5) * 2.0;

  float yaw = uPan.x * 0.18;
  float pitch = -0.34 - uPan.y * 0.12;
  float cy = cos(yaw), sy = sin(yaw);
  float cp = cos(pitch), sp = sin(pitch);
  vec3 fwd = vec3(sy * cp, sp, -cy * cp);
  vec3 right = vec3(cy, 0.0, sy);
  vec3 up = cross(right, fwd);

  float span = uZoomSpan * 0.54;
  vec3 dir = normalize(fwd + right * (ndc.x * aspect * span) + up * (ndc.y * span));
  vec2 skyAng = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));

  vec3 sunDir = normalize(vec3(-0.56, 0.58, -0.59));
  float sunAlign = max(dot(dir, sunDir), 0.0);

  // Restraint-first deep orbital slate-blue gradient
  float horizonT = smoothstep(-0.60, 0.20, dir.y);
  float zenithT = smoothstep(-0.02, 0.56, dir.y);
  vec3 abyssCol = vec3(0.009, 0.016, 0.028);
  vec3 horizonCol = vec3(0.024, 0.048, 0.084);
  vec3 zenithCol = vec3(0.007, 0.012, 0.022);
  vec3 col = mix(mix(abyssCol, horizonCol, horizonT), zenithCol, zenithT);

  // Subtle curved atmospheric horizon scatter
  float limbCurve = dir.y + 0.14 + 0.10 * (dir.x * dir.x);
  float limbBand = exp(-abs(limbCurve) * 6.5);
  col += vec3(0.038, 0.095, 0.165) * limbBand * (0.55 + 0.45 * sunAlign);
  col += vec3(0.140, 0.082, 0.042) * limbBand * pow(sunAlign, 2.4) * 0.55;

  // Soft procedural mist & distant stars
  vec2 drift = uWind * (uTime * 0.003) + vec2(uTime * 0.0014, -uTime * 0.0009);
  float veil = skyFbm(skyAng * vec2(2.0, 2.6) + drift * 0.35);
  float veilMask = smoothstep(0.38, 0.86, veil);
  col += vec3(0.016, 0.042, 0.072) * veilMask * 0.75;

  vec3 stars = starField(skyAng, 28.0, 1.05, 4.1)
             + starField(skyAng, 58.0, 0.80, 21.7) * 0.65
             + starField(skyAng, 112.0, 0.58, 53.9) * 0.38;
  col += stars * (1.0 - veilMask * 0.45) * (1.0 - limbBand * 0.35);

  if (uWhitebox < 0.5) {
    if (uMode > 0.5 && uMode < 1.5) {
      float cloud = skyFbm(skyAng * vec2(2.5, 3.6) + drift * 2.2);
      vec3 rainSky = mix(vec3(0.012, 0.021, 0.030), vec3(0.034, 0.056, 0.076), cloud);
      col = mix(col * 0.45, rainSky, 0.78);
      if (uFlash > 0.001) col += vec3(0.30, 0.45, 0.64) * uFlash * (0.28 + 0.72 * smoothstep(0.4, 0.88, cloud));
    } else if (uMode > 1.5 && uMode < 2.5) {
      float mist = skyFbm(skyAng * vec2(2.1, 3.0) + drift * 1.1);
      col = mix(col, mix(vec3(0.062, 0.090, 0.125), vec3(0.145, 0.192, 0.248), mist * 0.6 + 0.4 * horizonT), 0.58);
    } else if (uMode > 2.5) {
      float dust = skyFbm(skyAng * vec2(2.3, 3.1) + drift * 2.6);
      col = mix(col, mix(vec3(0.090, 0.058, 0.034), vec3(0.230, 0.155, 0.088), dust), 0.68);
    }
  } else if (uFlash > 0.001) {
    col += vec3(0.16, 0.25, 0.38) * uFlash * 0.42;
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`

export class Skybox {
  constructor(scene) {
    this.uniforms = {
      uResolution: {value: new T.Vector2(1440, 900)},
      uPan: {value: new T.Vector2(0, 0)},
      uZoomSpan: {value: 1},
      uTime: {value: 0},
      uMode: {value: 0},
      uWhitebox: {value: 1},
      uFlash: {value: 0},
      uWind: {value: new T.Vector2(0.95, -0.31)},
    }
    this.geometry = new T.PlaneGeometry(2, 2)
    this.material = new T.ShaderMaterial({
      name: 'FaultlineFallbackSkybox',
      uniforms: this.uniforms,
      vertexShader: SKYBOX_VERT,
      fragmentShader: SKYBOX_FRAG,
      depthTest: true,
      depthFunc: T.LessEqualDepth,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    })
    this.mesh = new T.Mesh(this.geometry, this.material)
    this.mesh.name = 'stage.skybox'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1000
    scene.add(this.mesh)
  }

  update(fieldCamera, settings, time = 0, flash = 0) {
    const rect = fieldCamera?.rect
    if (rect && rect.width > 0 && rect.height > 0) {
      this.uniforms.uResolution.value.set(rect.width, rect.height)
    }
    const mapW = Math.max(1, fieldCamera?.size?.width ?? 4096)
    const mapH = Math.max(1, fieldCamera?.size?.height ?? 4096)
    const cx = fieldCamera?.center?.x ?? mapW * 0.5
    const cy = fieldCamera?.center?.y ?? mapH * 0.5
    this.uniforms.uPan.value.set(cx / mapW - 0.5, cy / mapH - 0.5)

    const normal = fieldCamera?.normal || 1
    const scale = fieldCamera?.scale || normal
    const zoomRatio = Math.max(0.45, Math.min(2.6, normal / Math.max(scale, 1e-4)))
    this.uniforms.uZoomSpan.value = 0.82 + 0.30 * (zoomRatio - 1)

    const whitebox = settings?.scene === 'whitebox'
    const weather = settings?.weather ?? 'clear'
    const mode = weather === 'rain' ? 1 : weather === 'snow' ? 2 : weather === 'sand' ? 3 : 0
    this.uniforms.uWhitebox.value = whitebox ? 1 : 0
    this.uniforms.uMode.value = mode
    this.uniforms.uTime.value = time
    this.uniforms.uFlash.value = flash

    const rad = ((settings?.windDirection ?? -18) * Math.PI) / 180
    const strength = Math.max(0.15, settings?.windStrength ?? 0.75)
    this.uniforms.uWind.value.set(Math.cos(rad) * strength, Math.sin(rad) * strength)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}
