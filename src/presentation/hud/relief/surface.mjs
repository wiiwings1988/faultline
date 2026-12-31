import {ShaderMaterial} from 'three'
import {bindCryptField,cryptFire} from './crypt-fire.mjs'
import {groveEyes} from './grove-eyes.mjs'
import {jewels} from './jewels.mjs'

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

const fragmentShader = (lighting) => /* glsl */`
  uniform sampler2D uPlate;
  uniform sampler2D uRail;
  uniform vec2 uPlateSize;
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

  ${lighting}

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

    #ifdef CITADEL
      // A warm glint travels over the relief, never over text or glass.
      float gilt = smoothstep(.16,.54,paint.r-paint.b)*smoothstep(.36,.88,paint.g);
      float enamel = smoothstep(.18,.61,paint.b-paint.r);
      col += vec3(.80,.58,.28)*gilt*(.25*spec+.54*sweep(.0014*vPosition.x,.21*uTime));
      col += vec3(.07,.23,.50)*enamel*(.32*wash+uPulse);
    #elif defined(WARBAND)
      float ember=smoothstep(.26,.72,paint.r-paint.b)*smoothstep(.34,.80,paint.g);
      float coal=.40+.14*sin(3.3*uTime+27.*x)+.07*sin(6.7*uTime-38.*x);
      col+=vec3(.92,.39,.055)*ember*(coal+uPulse*.55);
    #elif defined(CRYPT)
      float soul=smoothstep(.16,.58,min(paint.g,paint.b)-paint.r);
      float drift=.47+.23*sin(2.4*uTime+23.*y+10.*x);
      col+=vec3(.045,.52,.69)*soul*(drift+.7*uPulse);
      col+=vec3(.02,.048,.074)*raised*spec;
      if (!rail) col=illuminateCrypt(col,paint,n,raised);
    #elif defined(GROVE)
      float spirit=smoothstep(.13,.46,paint.b-paint.g)*smoothstep(.45,.88,paint.b);
      float tide=.36+.18*cos(1.45*uTime-13.*x);
      col+=vec3(.33,.17,.59)*spirit*(tide+.56*uPulse);
      col+=vec3(.11,.19,.28)*raised*spec*wash;
    #elif defined(PSIONIC)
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
    #if defined(CITADEL) || defined(WARBAND) || defined(GROVE)
      if (!rail) {
        vec2 p=vAtlas*uPlateSize;
        #if defined(GROVE)
          if (p.x>170. && p.x<280. && p.y>378. && p.y<408.) col=owlEye(col,p);
        #endif
        col=polishJewels(col,paint,p);
      }
    #endif
    // The photographic colour atlas and UI palette are both display-referred.
    gl_FragColor = vec4(col,texel.a);
  }
`

export function surface(race, atlas, field, die) {
  const [feature,glass]=({
    terran:['STEEL',[.055,.074,.075]], zerg:['BROOD',[.093,.047,.066]],
    protoss:['PSIONIC',[.027,.077,.122]],
    wc_human:['CITADEL',[.036,.065,.116]], wc_orc:['WARBAND',[.095,.052,.032]],
    wc_undead:['CRYPT',[.034,.061,.076]], wc_nightelf:['GROVE',[.064,.043,.103]],
  })[race]
  const lighting = {CRYPT:cryptFire, GROVE:groveEyes+jewels, CITADEL:jewels, WARBAND:jewels}
  const material = new ShaderMaterial({
    vertexShader,fragmentShader:fragmentShader(lighting[feature] ?? ''),
    defines:{[feature]:1},
    uniforms:{
      uPlate:{value:atlas},uRail:{value:atlas},uPlateSize:{value:[die.width,die.height]},
      uPortraitShiftDx:{value:die.portraitShiftDx},
      uTime:{value:0},uPulse:{value:0},uScale:{value:1},
      uGlass:{value:glass},
    },
    transparent:true,
  })
  material.defaultAttributeValues.railUv=[-1,-1]
  if (feature==='CRYPT') bindCryptField(material,field,die)
  return material
}
