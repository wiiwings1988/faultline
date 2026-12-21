import {ShaderMaterial} from 'three'

// Vertex displacement is tied to the muscle insertions of the sculpt. The
// border of every instrument and all hit areas stay where they were laid out.
const vertexShader = /* glsl */`
  uniform float uTime;
  uniform float uPulse;
  uniform float uScale;
  attribute float tissue;
  varying vec2 vAtlas;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vContraction;

  void main() {
    vec3 p = position;
    float breath = sin(uTime * 1.83 - uv.x * 6.3 + uv.y * 1.4);
    float contraction = tissue * (breath + 1.6 * uPulse * smoothstep(.43, .72, uv.x));
    float gain = contraction * uScale;
    p.z += 3.9 * gain;
    p.y += (uv.y < .35 ? -.42 : uv.y > .84 ? -1.75 : 1.85) * gain;
    vContraction = contraction;
    vPosition = p;
    vAtlas = uv;
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`

const fragmentShader = /* glsl */`
  uniform sampler2D uPlate;
  uniform float uTime;
  uniform float uPulse;
  uniform vec3 uGlass;
  varying vec2 vAtlas;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vContraction;

  // Head and trailing wake have different widths. Each sweep lives in the
  // local coordinates of its metal band and never illuminates empty glass.
  float sweep(float positionAlong, float phase) {
    float d = fract(positionAlong - phase + .5) - .5;
    return .72 * exp(-abs(d)*100.) + .35 * exp(-abs(d)*(d>0. ? 55. : 12.));
  }

  void main() {
    vec4 texel = texture2D(uPlate, vAtlas);
    vec3 face = normalize(cross(dFdx(vPosition),dFdy(vPosition)));
    vec3 n = normalize(mix(vNormal,face,.20));
    if (texel.a < .04) discard;
    vec3 paint = texel.rgb;
    float x = vAtlas.x;
    float y = vAtlas.y;
    float intensity = max(paint.r,max(paint.g,paint.b));
    float raised = smoothstep(.04,.22,intensity);
    float cap = y < .30 ? 1. : 0.;
    float wash = .5 + .5*sin(1.1*uTime-7.*x);
    vec3 key = normalize(vec3(-.38+.22*wash,.6,.88));
    float diffuse = max(dot(n,key),0.);
    float spec = pow(max(dot(n,normalize(key+vec3(0.,0.,1.))),0.),24.);
    vec3 tint = uGlass * (.57 + .50*smoothstep(.36,.56,y) + .26*cap);
    vec3 col = mix(tint,paint * (.87+.18*diffuse),raised);
    col += vec3(1.,.91,.81)*spec*raised*.07;

    #ifdef PSIONIC
      float gold = smoothstep(.035,.24,paint.r-paint.b) * smoothstep(.26,.78,paint.r);
      float porcelain = smoothstep(.48,.85, min(paint.g,paint.r));
      float metal = max(gold,porcelain*.28);
      float path = (y > .78 ? 1.-x : x) + .009*n.y;
      float flare = sweep(2.95*path,(.27+.09*cap)*uTime+.39*cap);
      float local = uPulse * smoothstep(.40,.78,x)*(1.-cap);
      col += vec3(1.,.68,.24) * metal * (flare*(.65+spec)+local*.57);
      col += vec3(.12,.54,.92) * max(0.,paint.b-paint.r) * (.28*wash+local);
    #elif defined(BROOD)
      float amber = smoothstep(.10,.45,paint.r-paint.b)*smoothstep(.30,.60,paint.g);
      float tissue = smoothstep(.02,.21,paint.r-paint.g);
      col += vec3(.21,.064,.052) * tissue * vContraction * (.44+spec);
      col += vec3(1.,.48,.105)*amber*(.25*wash+.48*uPulse*smoothstep(.40,.78,x));
    #else
      float lamp = smoothstep(.60,.95,paint.r)*smoothstep(.29,.64,paint.g-paint.b);
      float cycle = sweep(3.6*x,.60*uTime);
      col += vec3(1.,.72,.30) * lamp * (.32*cycle+.38*uPulse*smoothstep(.4,.62,x));
      col += vec3(.34,.54,.72)*spec*raised*.08;
    #endif
    // The photographic colour atlas and UI palette are both display-referred.
    gl_FragColor = vec4(col,texel.a);
  }
`

export function surface(race, atlas) {
  const psionic = race==='protoss', brood = race==='zerg'
  return new ShaderMaterial({
    vertexShader,fragmentShader,
    defines: psionic ? {PSIONIC:1} : brood ? {BROOD:1} : {},
    uniforms:{
      uPlate:{value:atlas},uTime:{value:0},uPulse:{value:0},uScale:{value:1},
      uGlass:{value:psionic ? [.027,.077,.122] : brood ? [.093,.047,.066] : [.055,.074,.075]},
    },
    transparent:true,
  })
}
