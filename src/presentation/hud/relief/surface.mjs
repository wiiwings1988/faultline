import {ShaderMaterial} from 'three'

// Only the soft parts of the brood sacs pulse out of the shell. The
// border of every instrument and all hit areas stay where they were laid out.
const vertexShader = /* glsl */`
  uniform float uTime;
  uniform float uPulse;
  uniform float uScale;
  attribute float tissue;
  attribute vec2 seam;
  attribute vec2 railUv;
  varying vec2 vSeam;
  varying vec2 vAtlas;
  varying vec2 vRail;
  flat out int vUseRail;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vPulse;

  void main() {
    vec3 p = position;
    // Asynchronous filling and release. Keep the base silhouette stationary
    // in screen space, and move the lobes along their own surface normals.
    float cycle = .5+.5*sin(1.51*uTime+position.x*.014+uv.y*9.);
    float wave = .5+.5*sin(2.77*uTime-uv.x*19.);
    float swell = cycle*cycle*.78+wave*.22;
    vPulse = tissue*(swell+uPulse*smoothstep(.45,.78,uv.x));
    p += vec3(normal.xy*.45,1.) * (vPulse*uScale*4.5);
    vPosition = p;
    vAtlas = uv;
    vRail = railUv;
    // The rail and caps have separate vertices. Decide once per triangle:
    // helper fragments outside its top/left edge can have negative UVs.
    vUseRail = railUv.x < 0. ? 0 : 1;
    vSeam = seam;
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`

const fragmentShader = /* glsl */`
  uniform sampler2D uPlate;
  uniform sampler2D uRail;
  uniform float uTime;
  uniform float uPulse;
  uniform vec3 uGlass;
  varying vec2 vSeam;
  varying vec2 vAtlas;
  varying vec2 vRail;
  flat in int vUseRail;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vPulse;

  // Head and trailing wake have different widths. Each sweep lives in the
  // local coordinates of its metal band and never illuminates empty glass.
  float sweep(float positionAlong, float phase) {
    float d = fract(positionAlong - phase + .5) - .5;
    return .72 * exp(-abs(d)*100.) + .35 * exp(-abs(d)*(d>0. ? 55. : 12.));
  }

  void main() {
    // Compute derivatives before branching so edge pixels never sample
    // a coarse mip that bleeds the opaque well into the transparent trim.
    vec2 atlasDx = dFdx(vAtlas), atlasDy = dFdy(vAtlas);
    vec2 railDx = dFdx(vRail), railDy = dFdy(vRail);
    bool rail = vUseRail != 0;
    vec4 texel = rail ? textureGrad(uRail, vRail, railDx, railDy)
                      : textureGrad(uPlate, vAtlas, atlasDx, atlasDy);
    if (!rail && vSeam.y>0.) {
      vec4 neighbor=textureGrad(uPlate,vAtlas+vec2(vSeam.x,0.),atlasDx,atlasDy);
      float a=mix(texel.a,neighbor.a,vSeam.y);
      texel=vec4(mix(texel.rgb*texel.a,neighbor.rgb*neighbor.a,vSeam.y)/max(a,.001),a);
    }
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

    #if defined(PSIONIC)
      float gold = smoothstep(.035,.24,paint.r-paint.b) * smoothstep(.26,.78,paint.r);
      float porcelain = smoothstep(.48,.85, min(paint.g,paint.r));
      float metal = max(gold,porcelain*.28);
      float travel = gl_FragCoord.x * .00029;
      float path = (y > .78 ? -travel : travel) + .009*n.y;
      float flare = sweep(2.95*path,(.27+.09*cap)*uTime+.39*cap);
      float local = uPulse * smoothstep(.40,.78,x)*(1.-cap);
      col += vec3(1.,.68,.24) * metal * (flare*(.65+spec)+local*.57);
      col += vec3(.12,.54,.92) * max(0.,paint.b-paint.r) * (.28*wash+local);
    #elif defined(BROOD)
      float amber = smoothstep(.10,.45,paint.r-paint.b)*smoothstep(.30,.60,paint.g);
      col += vec3(.18,.075,.014) * vPulse * (.45 + spec + amber);
      col += vec3(.038,.012,.052) * vPulse * (1.-n.z);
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
  const [feature, glass] = ({
    terran: ['STEEL', [.055, .074, .075]],
    zerg: ['BROOD', [.093, .047, .066]],
    protoss: ['PSIONIC', [.027, .077, .122]],
  })[race] ?? ['STEEL', [.055, .074, .075]]
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines: {[feature]: 1},
    uniforms: {
      uPlate: {value: atlas},
      uRail: {value: atlas},
      uTime: {value: 0},
      uPulse: {value: 0},
      uScale: {value: 1},
      uGlass: {value: glass},
    },
    transparent: true,
  })
  material.defaultAttributeValues.railUv = [-1, -1]
  return material
}
