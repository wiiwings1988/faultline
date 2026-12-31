import {DataTexture, LinearFilter, RGFormat} from 'three'

// The relief lattice has elevation in R and tissue weight in G. Keep it at
// its baked resolution. The extra sampler only exists on the undead material.
export function bindCryptField(material,field,die) {
  const map=new DataTexture(field,die.width/4,die.height/4,RGFormat)
  map.minFilter=map.magFilter=LinearFilter
  map.needsUpdate=true
  material.uniforms.uCryptHeight={value:map}
  material.uniforms.uCryptDepth={value:12/die.pitch}
  material.uniforms.uSkullEyes={value:new Float32Array(die.skullEyes.flat())}
  material.uniforms.uLanternWicks={value:new Float32Array(die.lanternWicks.flat())}
  material.defines.CRYPT_WICK_COUNT=die.lanternWicks.length
  material.addEventListener('dispose',()=>map.dispose())
}

export const cryptFire = /* glsl */`
  uniform sampler2D uCryptHeight;
  uniform float uCryptDepth;
  // Coordinates include the separation gap and the portrait translation.
  uniform vec2 uSkullEyes[2];
  uniform vec2 uLanternWicks[CRYPT_WICK_COUNT];

  float cryptZ(vec2 p) {
    return texture2D(uCryptHeight,p/uPlateSize).r*uCryptDepth;
  }

  // Trace each receiver towards a moving flame through the relief. Short
  // steps at the receiver preserve the shadows of thin ribs and eye sockets.
  vec3 fireLight(vec2 p, vec3 n, vec2 source, float z, float reach, float power, float solid) {
    vec2 d=source-p;
    float d2=dot(d,d);
    if (solid<.01 || d2>=reach*reach) return vec3(0.);
    float baseZ=cryptZ(p);
    float cover=0.;
    for (int i=1; i<=5; ++i) {
      float t=float(i)/6.;
      t*=.42+.58*t;
      float obstacle=cryptZ(p+d*t)-mix(baseZ,z,t);
      cover=max(cover,smoothstep(.65,1.9+3.*t,obstacle));
    }
    vec3 L=normalize(vec3(d.x,-d.y,z-baseZ));
    float lambert=max(dot(L,n),0.);
    vec3 halfV=normalize(L+vec3(0.,0.,1.));
    float glint=pow(max(dot(n,halfV),0.),19.);
    float falloff=1.-d2/(reach*reach);
    float energy=power*solid*falloff*falloff*(1.-.90*cover);
    return energy*(vec3(.022,.26,.34)*(.16+.84*lambert)+vec3(.27,.70,.78)*glint);
  }

  float emberHash(vec2 cell) {
    vec3 q=fract(cell.xyx*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }

  // Continuous signed noise in the rising gas, never sampled in screen space.
  float eddy(vec2 p) {
    vec2 k=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    float a=mix(emberHash(k),emberHash(k+vec2(1.,0.)),f.x);
    float b=mix(emberHash(k+vec2(0.,1.)),emberHash(k+vec2(1.)),f.x);
    return mix(a,b,f.y)*2.-1.;
  }

  vec3 burn(vec2 p, vec2 wick, float side, float seed, vec3 n, float solid) {
    bool eye=side!=0.;
    float t=uTime*(eye ? 1. : .86);
    float breath=eddy(vec2(seed,3.5*t))+.40*eddy(vec2(seed+7.,7.9*t));
    float wind=eddy(vec2(seed,1.38*t));
    float power=1.+.25*breath+.14*uPulse;
    float wide=eye ? 10.5 : 5.1;
    float high=eye ? 60. : 23.;
    vec2 d=vec2(p.x-wick.x,wick.y-p.y);
    vec2 source=wick+vec2(wide*(.44*side+.24*wind),-high*(.24+.045*breath));
    vec3 light=fireLight(p,n,source,eye ? 23. : 17.,eye ? 96. : 69.,power,solid);
    if (abs(d.x)>3.6*wide || d.y< -wide || d.y>1.26*high) return light;

    float h=d.y/high;
    float rise=clamp(h,0.,1.);
    // Accelerate away from a steady root. The tips inherit the flow from
    // below, instead of scaling or rotating the entire flame with a gust.
    float lift=3.6*h/(1.+.44*rise)-3.35*t;
    float curl=eddy(vec2(seed+.38*t,lift));
    float spread=smoothstep(.01,.31,rise);
    float bend=.52*side*spread*(1.-smoothstep(.34,1.,rise))
               +rise*(.57*wind+(eye ? .91 : .52)*curl);
    float x=(d.x/wide-bend)/(.61+.39*spread);
    vec2 flow=vec2(x*1.23+seed,lift+.25*curl);
    float roll=eddy(flow);
    float fine=eddy(flow*2.13+vec2(.31*t,seed)+.48*roll);
    float turbulence=(eye ? 1. : .56)*(.10+.41*rise);
    // Erode the sides and occasionally pinch off a translucent wisp.
    float heat=1.-h-.80*abs(x)+turbulence*(roll+.52*fine);
    float envelope=smoothstep(-.105,.025,h)*(1.-smoothstep(.91,1.24,h));
    float body=smoothstep(-.09,.30,heat);
    float core=smoothstep(.31,.93,heat-.48*h);
    float haze=exp(-1.75*x*x)*(1.-rise);
    vec3 flame=vec3(.004,.23,.54)*haze+vec3(.016,1.44,2.3)*body
              +vec3(1.46,1.82,1.28)*core;
    return light+flame*envelope*(.91+.09*power);
  }

  // Combine overlapping lights in radiance before compressing the bright
  // core, so there is still colour separation in the blue-green penumbra.
  vec3 emitFire(vec3 col,vec3 radiance) {
    return col+(1.-min(col,vec3(1.)))*(1.-exp(-radiance));
  }

  vec3 illuminateCrypt(vec3 col, vec3 paint, vec3 n, float raised) {
    vec2 p=vAtlas*uPlateSize;
    vec2 skull=(uSkullEyes[0]+uSkullEyes[1])*.5;
    vec2 offset=p-skull;
    float cyan=smoothstep(.06,.37,min(paint.g,paint.b)-paint.r);
    // Extinguish the printed flame tips before adding the moving cores.
    // Preserve the bone highlights and the openings onto the live portrait.
    vec3 unlit=vec3(.016,.034,.045)+.23*paint.r;
    if (abs(offset.x)<126. && offset.y> -128. && offset.y<96.) {
      float printed=cyan*(1.-smoothstep(3.,10.,offset.y))*(1.-smoothstep(34.,48.,abs(offset.x)));
      col=mix(col,unlit,printed);
      float solid=raised*(1.-printed);
      vec3 fire=burn(p,uSkullEyes[0],-1.,.7,n,solid)
               +burn(p,uSkullEyes[1], 1.,4.3,n,solid);
      col=emitFire(col,fire);
    } else if (p.y>489. && p.y<657.) {
      // A plate may have one or two columns flanking the portrait.
      // The minimap button post never receives a synthetic flame.
      for (int i=0; i<CRYPT_WICK_COUNT; ++i) {
        vec2 wick=uLanternWicks[i];
        vec2 d=p-wick;
        if (abs(d.x)>=77.) continue;
        float seed=wick.x*.073;
        float glass=cyan*(1.-smoothstep(6.,10.,abs(d.x)));
        float printed=glass*(1.-smoothstep(-2.,3.,d.y));
        col=mix(col,unlit,printed);
        // Light carried through the fixed translucent shaft to its foot.
        float flicker=eddy(vec2(seed,uTime*3.01-.012*d.y));
        col*=1.-glass*(.22-.10*flicker);
        col=emitFire(col,burn(p,wick,0.,seed,n,raised*(1.-printed)));
        break;
      }
    }
    return col;
  }
`
