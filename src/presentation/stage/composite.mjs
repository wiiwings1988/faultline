import * as T from 'three'
import {coastalSurfaceSampling,stormSurfaceSampling} from './environment/index.mjs'
import {PuddleReflection} from './puddle-reflection.mjs'
import {lolFogShaderChunk} from './visibility.mjs'

// Main-Menu (`faultline-03-diorama.js` / Environment-03.3 `filmFrag`) aligned
// battlefield post-processing:
// - Single-pass `0.654 / 0.34 / 2.83` highlight soft-knee matching `monsoonFrag`
// - Resolution-normalized 12-tap contact depth AO (`0.45` grounded weight, halo-guarded)
// - 3-pass half/quarter-res true HDR Kawase emissive bloom + 12-tap display shimmer
// - Main-Menu strength rain puddle mirror/SSR reflections & far-horizon aerial perspective
// - Metal-seam micro-contrast reconstruction (silhouette-edge guarded) + Main-Menu film grade

const FULLSCREEN_VS='varying vec2 screenUv;void main(){screenUv=uv;gl_Position=vec4(position.xy,0.,1.);}'

const BLOOM_PREFILTER_FS=`
uniform sampler2D srcMap;
uniform vec2 texel;
varying vec2 screenUv;
vec3 extractHdr(vec2 uv){
 vec3 c=max(texture2D(srcMap,clamp(uv,vec2(0.),vec2(1.))).rgb,vec3(0.));
 // Threshold strictly above diffuse terrain/snow/armor albedo (1.02 linear) so only
 // hot emissives, flames, plasma, shields, lamps & sharp HDR specular glints bloom.
 vec3 excess=max(vec3(0.),c-vec3(1.02));
 float peak=max(excess.r,max(excess.g,excess.b));
 float soft=smoothstep(0.,.32,peak);
 return excess*soft/(1.+peak*.35);
}
void main(){
 vec2 d=texel*.75;
 vec3 s=.25*(
  extractHdr(screenUv+vec2(-d.x,-d.y))+
  extractHdr(screenUv+vec2( d.x,-d.y))+
  extractHdr(screenUv+vec2(-d.x, d.y))+
  extractHdr(screenUv+vec2( d.x, d.y))
 );
 gl_FragColor=vec4(s,1.);
}
`

const BLOOM_BLUR_FS=`
uniform sampler2D srcMap;
uniform vec2 texel;
uniform float spread;
varying vec2 screenUv;
void main(){
 vec2 d=texel*spread;
 vec3 s=.25*(
  texture2D(srcMap,clamp(screenUv+vec2(-d.x,-d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(srcMap,clamp(screenUv+vec2( d.x,-d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(srcMap,clamp(screenUv+vec2(-d.x, d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(srcMap,clamp(screenUv+vec2( d.x, d.y),vec2(0.),vec2(1.))).rgb
 );
 gl_FragColor=vec4(s,1.);
}
`

const BLOOM_COMBINE_FS=`
uniform sampler2D wideMap,tightMap;
uniform vec2 texel;
varying vec2 screenUv;
void main(){
 vec2 d=texel*1.25;
 vec3 wide=.25*texture2D(wideMap,screenUv).rgb+.125*(
  texture2D(wideMap,clamp(screenUv+vec2(-d.x,0.),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2( d.x,0.),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2(0.,-d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2(0., d.y),vec2(0.),vec2(1.))).rgb
 )+.0625*(
  texture2D(wideMap,clamp(screenUv+vec2(-d.x,-d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2( d.x,-d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2(-d.x, d.y),vec2(0.),vec2(1.))).rgb+
  texture2D(wideMap,clamp(screenUv+vec2( d.x, d.y),vec2(0.),vec2(1.))).rgb
 );
 vec3 tight=texture2D(tightMap,screenUv).rgb;
 gl_FragColor=vec4(tight*.34+wide*.66,1.);
}
`

const ATMOSPHERE_PALETTES=Object.freeze({
 default:  [0.184,0.315,0.414], // Main Menu cool sea-spray horizon haze
 volcanic: [0.340,0.215,0.165],
 desert:   [0.455,0.375,0.275],
 twilight: [0.165,0.205,0.335],
 glacier:  [0.520,0.635,0.745],
 jungle:   [0.195,0.305,0.295],
 badlands: [0.365,0.320,0.265],
 orbital:  [0.175,0.250,0.345],
 facility: [0.165,0.225,0.305],
 tree:     [0.195,0.305,0.295],
 road:     [0.210,0.275,0.340],
})

const filmFragment=mode=>{
 const storm=mode==='storm',base=mode==='base'
 return `
uniform sampler2D imageMap,zMap,hdrBloomMap;
${base?'':`uniform sampler2D mirrorMap;
uniform mat4 mirrorProjection;
uniform bool mirrorActive;`}
uniform vec2 px;
uniform float pxScale,hdrBloomStrength;
uniform vec3 atmosphereColor;
uniform float atmosphereStrength,edgeFrameStrength;
uniform mat4 inverseProjection,cameraWorld,viewProjection;
uniform vec3 viewDirection;
uniform float depthRange,vignetteStrength;
varying vec2 screenUv;
${base?'':(storm?stormSurfaceSampling:coastalSurfaceSampling)}
float filmLum(vec3 c){return dot(c,vec3(.238,.654,.108));}
vec3 filmDisplay(vec3 v){v=max(v,vec3(0.));return mix(v*12.92,1.055*pow(v,vec3(.416666667))-.055,step(vec3(.0031308),v));}
vec3 filmLinear(vec3 v){v=max(v,vec3(0.));return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));}
// Exact Main-Menu monsoonFrag single-pass highlight roll-off (identity below 0.654).
vec3 filmSoftKnee(vec3 d){return min(d,vec3(.654))+.34*(1.-exp(-max(vec3(0.),d-.654)*2.83));}
vec3 filmSample(vec2 uv){return filmSoftKnee(filmDisplay(texture2D(imageMap,clamp(uv,vec2(0.),vec2(1.))).rgb));}
vec3 filmWorld(vec2 uv,float z){vec4 p=inverseProjection*vec4(uv*2.-1.,z*2.-1.,1.);return (cameraWorld*vec4(p.xyz/p.w,1.)).xyz;}
${lolFogShaderChunk}
${base?'':`vec3 filmPuddle(vec3 color,vec3 P,float mask){
 vec2 chop=waterSlope(P.xz);
 if(mirrorActive){
  vec4 clip=mirrorProjection*vec4(P.x,0.,P.z,1.);
  vec2 uv=.5+.5*clip.xy/clip.w;
  vec2 texel=1./vec2(textureSize(mirrorMap,0));
  uv+=chop*vec2(1.45,2.1)*texel;
  vec2 span=texel*vec2(.65,1.08);
  if(any(lessThan(uv,span))||any(greaterThan(uv,1.-span)))return color;
  // Clear texels are transparent black. Filter premultiplied colour and
  // coverage together to avoid a black outline around each reflected body.
  vec4 hit=.48*texture2D(mirrorMap,uv)+.13*(
   texture2D(mirrorMap,uv+span)+texture2D(mirrorMap,uv-span)
   +texture2D(mirrorMap,uv+vec2(span.x,-span.y))+texture2D(mirrorMap,uv-vec2(span.x,-span.y)));
  if(hit.a<.01)return color;
  vec3 image=filmSoftKnee(filmDisplay(hit.rgb/max(hit.a,.01)));
  vec3 reflected=image*vec3(.81,.87,.94)+vec3(.021,.031,.040);
  return mix(color,reflected,hit.a*mask*(.42+.085*chop.y));
 }
 vec2 tilt=chop*mix(.083,.041,mask);
 vec3 D=reflect(viewDirection,normalize(vec3(tilt.x,1.,tilt.y)));
 float shift=.5+chop.y;
 vec2 q=screenUv;float valid=0.;${storm?'P.y+=.24;':'P.y=.24;'}
 // Orthographic projection keeps the ray linear in depth space. Refine
 // the first crossing to avoid skipping narrow legs and chassis edges.
 vec3 start=.5+.5*(viewProjection*vec4(P,1.)).xyz;
 vec3 stepUV=.5*(viewProjection*vec4(D,0.)).xyz;
 float previous=0.;
 for(int j=0;j<12;j++){
  float n=float(j)+.67+shift*.2,t=1.45+2.64*n+.69*n*n;
  vec3 tc=start+stepUV*t;
  if(tc.x<.002||tc.x>.998||tc.y<.002||tc.y>.998)break;
  float gap=(tc.z-textureLod(zMap,tc.xy,0.).r)*depthRange;
  if(gap>.24){
   float lo=previous,hi=t;
   for(int k=0;k<2;k++){
    float mid=(lo+hi)*.5;
    vec3 probe=start+stepUV*mid;
    float delta=(probe.z-textureLod(zMap,probe.xy,0.).r)*depthRange;
    if(delta>.24){hi=mid;tc=probe;gap=delta;}else lo=mid;
   }
   float fade=smoothstep(0.,.035,min(min(tc.x,1.-tc.x),min(tc.y,1.-tc.y)));
   valid=fade*(1.-smoothstep(68.,132.,hi))*(1.-smoothstep(19.,42.,gap));
   q=tc.xy+px*chop*vec2(1.35,2.5);
   break;
  }
  previous=t;
 }
 // Missing or occluded rays retain the sky reflection from the material.
 if(valid<.001)return color;
 vec2 v=vec2(1.45,2.65)*px*(1.35-.57*mask);
 vec3 obj=.38*filmSample(q)+.155*(filmSample(q+v)+filmSample(q-v)+filmSample(q+vec2(-v.x,v.y))+filmSample(q+vec2(v.x,-v.y)));
 return mix(color,obj*vec3(.80,.86,.93)+vec3(.023,.032,.039),valid*mask*(.36+.12*shift));
}
bool filmSurface(vec3 world,float h,float terrainWet){
 return ${storm?'terrainWet>.01&&h<.9999':'terrainWet>.01&&abs(world.y)<1.3&&h<.9999'};
}`}
void main(){
 vec3 raw=filmSample(screenUv),c=raw;
 float h=texture2D(zMap,screenUv).r,occ=0.;
 vec3 world=vec3(0.);
 bool hasWorld=false;
 ${base?'':`if(h<.9999){
  world=filmWorld(screenUv,h);
  hasWorld=true;
  if(filmSurface(world,h,standingWater)){
   float wet=${storm?'stormWetMask(world)':'coastalWetMask(world.xz)'};
   if(wet>.14)c=filmPuddle(c,world,wet);
  }
 }`}
 vec2 kPx=px*pxScale;
 vec3 bloom=vec3(0.),soft=vec3(0.);
 float maxEdgeDz=0.;
 for(int i=0;i<12;i++){
  float j=float(i),r=1.38+j*.89;vec2 a=vec2(cos(j*2.40),sin(j*2.40)),delta=a*kPx*r;
  if(h<.9998){
   float sampleD=texture2D(zMap,clamp(screenUv+delta,vec2(0.),vec2(1.))).r;
   if(sampleD<.9998){
    float dz=(h-sampleD)*depthRange;
    // Match Main-Menu contact ramp (1.4..4.7, 0.45 weight) with tightened upper cutoff
    // so grounded units/structures hold depth without tall banners/foliage casting halos.
    occ+=smoothstep(1.4,4.7,dz)*(1.-smoothstep(11.,26.,dz));
   }
  }
  vec3 b=filmSample(screenUv+delta*1.12);
  bloom+=b*smoothstep(.72,.98,filmLum(b)*.54+.46*max(b.r,max(b.g,b.b)))*(.98-j*.053);
  if(i<4){
   vec2 sUv=clamp(screenUv+px*a*.89,vec2(0.),vec2(1.));
   soft+=filmSample(sUv);
   float sD=texture2D(zMap,sUv).r;
   maxEdgeDz=max(maxEdgeDz,abs(h-sD)*depthRange);
  }
 }
 c*=1.-.45*occ/12.;
 vec3 hdrGlow=texture2D(hdrBloomMap,screenUv).rgb*hdrBloomStrength;
 c+=.038*bloom+(hdrGlow/(1.+hdrGlow*.65))*.55;
 vec3 d=raw-.25*soft;
 // Suppress unsharp-mask ringing across sharp silhouette depth edges.
 float edgeGuard=1.-smoothstep(2.4,9.5,maxEdgeDz);
 c+=(clamp(d*.12,vec3(-.026),vec3(.026))-d*smoothstep(.22,.61,abs(filmLum(d)))*.25)*edgeGuard;
 // Subtle far-horizon aerial perspective veil matching Main Menu monsoonFrag (zero in foreground/center).
 if(atmosphereStrength>.001&&h<.9998){
  float farBand=smoothstep(.54,1.,screenUv.y);
  c=mix(c,atmosphereColor,clamp(farBand*farBand*atmosphereStrength,0.,.26));
 }
 c=max(vec3(0.),(c-.193)*1.102+.193);c=mix(vec3(filmLum(c)),c,1.055);
 float v=dot(screenUv-.5,screenUv-.5);c*=1.-vignetteStrength*v;c+=vec3(.011,.018,.023);
 if(fogActive&&h<.9998)c=applyLoLFogWorld(c,screenUv,h,hasWorld?world:filmWorld(screenUv,h));
 if(edgeFrameStrength>.001){
  vec2 edgeD=abs(screenUv-.5)*2.;
  float topT=smoothstep(.68,1.,screenUv.y);
  float botT=smoothstep(.72,1.,1.-screenUv.y);
  float sideT=smoothstep(.64,1.,edgeD.x);
  float cornerT=smoothstep(.56,1.38,length(edgeD*vec2(.96,1.02)));
  float topBand=topT*sqrt(topT)*.56;
  float botBand=botT*sqrt(botT)*.64;
  float sideBand=sideT*sideT*.48;
  float cornerOval=cornerT*cornerT*.58;
  float rim=clamp(max(max(topBand,botBand),max(sideBand,cornerOval))+cornerOval*.22,0.,.82)*edgeFrameStrength;
  c=mix(c,vec3(filmLum(c))*vec3(.84,.94,1.02),rim*.28);
  c=mix(c,vec3(.014,.021,.022),rim);
 }
 gl_FragColor=vec4(filmLinear(c),1.);
 #include <colorspace_fragment>
}`
}

function makeBlackPixel(){
 const tex=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1,T.RGBAFormat)
 tex.needsUpdate=true
 return tex
}

export class EnvironmentComposite {
 #bloomScene=null
 #bloomCamera=null
 #bloomQuad=null
 #prefilterMat=null
 #blurMat=null
 #combineMat=null
 #bloomHalf=null
 #bloomQuarter=null
 #bloomUp=null
 #blackTex=null
 #tmpColor=new T.Color()

 constructor(){
  this.mirror=new PuddleReflection()
  this.#blackTex=makeBlackPixel()
  this.uniforms={
   imageMap:{value:null},
   zMap:{value:null},
   hdrBloomMap:{value:this.#blackTex},
   px:{value:new T.Vector2()},
   pxScale:{value:1},
   hdrBloomStrength:{value:0},
   atmosphereColor:{value:new T.Color(0.184,0.315,0.414)},
   atmosphereStrength:{value:0},
   edgeFrameStrength:{value:0},
   inverseProjection:{value:new T.Matrix4()},
   cameraWorld:{value:new T.Matrix4()},
   viewProjection:{value:new T.Matrix4()},
   viewDirection:{value:new T.Vector3()},
   depthRange:{value:1},
   vignetteStrength:{value:.56},
  }
  this.uniforms.mirrorMap={value:null}
  this.uniforms.mirrorProjection={value:this.mirror.matrix}
  this.uniforms.mirrorActive={value:false}
  this.uniforms.fogActive={value:false}
  this.uniforms.fogMap={value:null}
  this.uniforms.fogTexSize={value:new T.Vector2(640,416)}
  this.uniforms.fogMapSize={value:new T.Vector2(2560,1664)}
  this.uniforms.fogTime={value:0}
  this.material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:FULLSCREEN_VS,fragmentShader:filmFragment('coastal'),depthTest:false,depthWrite:false,toneMapped:false})
  this.baseMaterial=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:FULLSCREEN_VS,fragmentShader:filmFragment('base'),depthTest:false,depthWrite:false,toneMapped:false})
  this.scene=new T.Scene();this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);this.camera=new T.Camera();this.size=new T.Vector2()

  this.#prefilterMat=new T.ShaderMaterial({
   uniforms:{srcMap:{value:null},texel:{value:new T.Vector2()}},
   vertexShader:FULLSCREEN_VS,fragmentShader:BLOOM_PREFILTER_FS,depthTest:false,depthWrite:false,toneMapped:false,
  })
  this.#blurMat=new T.ShaderMaterial({
   uniforms:{srcMap:{value:null},texel:{value:new T.Vector2()},spread:{value:1.5}},
   vertexShader:FULLSCREEN_VS,fragmentShader:BLOOM_BLUR_FS,depthTest:false,depthWrite:false,toneMapped:false,
  })
  this.#combineMat=new T.ShaderMaterial({
   uniforms:{wideMap:{value:null},tightMap:{value:null},texel:{value:new T.Vector2()}},
   vertexShader:FULLSCREEN_VS,fragmentShader:BLOOM_COMBINE_FS,depthTest:false,depthWrite:false,toneMapped:false,
  })
  this.#bloomScene=new T.Scene()
  this.#bloomCamera=new T.Camera()
  this.#bloomQuad=new T.Mesh(new T.PlaneGeometry(2,2),this.#prefilterMat)
  this.#bloomQuad.frustumCulled=false
  this.#bloomScene.add(this.#bloomQuad)
 }

 ensureTarget(renderer){
  renderer.getDrawingBufferSize(this.size);const width=Math.max(1,this.size.x),height=Math.max(1,this.size.y)
  const useFloat=renderer.extensions.has('EXT_color_buffer_float')
  const rtType=useFloat?T.HalfFloatType:T.UnsignedByteType
  if(!this.target){
   this.target=new T.WebGLRenderTarget(width,height,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,type:rtType})
   this.target.samples=Math.min(4,renderer.capabilities.maxSamples)
   this.target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType)
  }else if(this.target.width!==width||this.target.height!==height){
   this.target.setSize(width,height)
  }
  if(useFloat){
   const hw=Math.max(2,width>>1),hh=Math.max(2,height>>1)
   const qw=Math.max(2,width>>2),qh=Math.max(2,height>>2)
   const opts={minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false,type:T.HalfFloatType}
   if(!this.#bloomHalf){
    this.#bloomHalf=new T.WebGLRenderTarget(hw,hh,opts)
    this.#bloomQuarter=new T.WebGLRenderTarget(qw,qh,opts)
    this.#bloomUp=new T.WebGLRenderTarget(hw,hh,opts)
   }else if(this.#bloomHalf.width!==hw||this.#bloomHalf.height!==hh){
    this.#bloomHalf.setSize(hw,hh)
    this.#bloomQuarter.setSize(qw,qh)
    this.#bloomUp.setSize(hw,hh)
   }
  }
  return this.target
 }

 #runHdrBloom(renderer,width,height){
  if(!this.#bloomHalf||!this.#bloomQuarter||!this.#bloomUp)return this.#blackTex
  const hw=this.#bloomHalf.width,hh=this.#bloomHalf.height
  const qw=this.#bloomQuarter.width,qh=this.#bloomQuarter.height

  // 1. Half-res HDR threshold & 4-tap downsample
  this.#prefilterMat.uniforms.srcMap.value=this.target.texture
  this.#prefilterMat.uniforms.texel.value.set(1/width,1/height)
  this.#bloomQuad.material=this.#prefilterMat
  renderer.setRenderTarget(this.#bloomHalf)
  renderer.render(this.#bloomScene,this.#bloomCamera)

  // 2. Quarter-res wide Kawase blur
  this.#blurMat.uniforms.srcMap.value=this.#bloomHalf.texture
  this.#blurMat.uniforms.texel.value.set(1/hw,1/hh)
  this.#blurMat.uniforms.spread.value=1.5
  this.#bloomQuad.material=this.#blurMat
  renderer.setRenderTarget(this.#bloomQuarter)
  renderer.render(this.#bloomScene,this.#bloomCamera)

  // 3. Half-res tent upsample + tight core merge
  this.#combineMat.uniforms.wideMap.value=this.#bloomQuarter.texture
  this.#combineMat.uniforms.tightMap.value=this.#bloomHalf.texture
  this.#combineMat.uniforms.texel.value.set(1/qw,1/qh)
  this.#bloomQuad.material=this.#combineMat
  renderer.setRenderTarget(this.#bloomUp)
  renderer.render(this.#bloomScene,this.#bloomCamera)
  return this.#bloomUp.texture
 }

 #updateAtmosphere(whitebox,envSettings){
  if(whitebox||!envSettings){
   this.uniforms.atmosphereStrength.value=0
   this.uniforms.hdrBloomStrength.value=whitebox?.48:.72
   this.uniforms.edgeFrameStrength.value=whitebox?.55:.45
   return
  }
  const style=envSettings.style
  const pal=ATMOSPHERE_PALETTES[style]??ATMOSPHERE_PALETTES.default
  this.uniforms.atmosphereColor.value.setRGB(pal[0],pal[1],pal[2])
  const weather=envSettings.weather??'clear'
  const intensity=Math.max(0,Math.min(1,envSettings.intensity??0.75))
  let strength=.095
  let frame=1.0
  if(weather==='rain'){
   this.uniforms.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.184,.315,.414),.55)
   strength=.10+.085*intensity
   frame=1.06
  }else if(weather==='snow'){
   this.uniforms.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.54,.65,.76),.62)
   strength=.09+.065*intensity
  }else if(weather==='sand'){
   this.uniforms.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.50,.36,.20),.68)
   strength=.11+.10*intensity
   frame=1.06
  }
  if(style==='volcanic'||style==='twilight')frame=Math.max(frame,1.06)
  this.uniforms.atmosphereStrength.value=strength
  this.uniforms.hdrBloomStrength.value=.76
  this.uniforms.edgeFrameStrength.value=frame
 }

 render(renderer,scene,camera,surfaceUniforms=null,casters=null,actors=[],whitebox=false,fog=null,envSettings=null){
  if(surfaceUniforms?.stormField&&!this.stormMaterial){
   this.stormMaterial=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:FULLSCREEN_VS,
     fragmentShader:filmFragment('storm'),depthTest:false,depthWrite:false,toneMapped:false})
  }
  this.quad.material=!surfaceUniforms?this.baseMaterial:surfaceUniforms.stormField?this.stormMaterial:this.material
  this.ensureTarget(renderer);const width=this.target.width,height=this.target.height
  if(surfaceUniforms)Object.assign(this.uniforms,surfaceUniforms)
  this.uniforms.vignetteStrength.value=whitebox?.34:.64
  this.uniforms.pxScale.value=Math.max(.85,Math.min(1.85,height/1080))
  this.#updateAtmosphere(whitebox,envSettings)
  this.uniforms.fogActive.value=Boolean(fog?.active&&fog.map)
  if(fog?.active&&fog.map){
   this.uniforms.fogMap.value=fog.map
   this.uniforms.fogTexSize.value.copy(fog.texSize)
   this.uniforms.fogMapSize.value.copy(fog.mapSize)
   this.uniforms.fogTime.value=fog.time
  }
  this.uniforms.imageMap.value=this.target.texture;this.uniforms.zMap.value=this.target.depthTexture;this.uniforms.px.value.set(1/width,1/height)
  this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);this.uniforms.cameraWorld.value.copy(camera.matrixWorld);this.uniforms.viewProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);camera.getWorldDirection(this.uniforms.viewDirection.value);this.uniforms.depthRange.value=camera.far-camera.near
  const previous=renderer.getRenderTarget(),prevTone=renderer.toneMapping
  renderer.toneMapping=T.NoToneMapping
  try{
   renderer.setRenderTarget(this.target);renderer.clear();renderer.render(scene,camera)
   this.uniforms.hdrBloomMap.value=this.#runHdrBloom(renderer,width,height)
   this.uniforms.mirrorActive.value=Boolean(surfaceUniforms&&casters)
   if(surfaceUniforms&&casters)this.uniforms.mirrorMap.value=this.mirror.capture(renderer,scene,camera,casters,actors,this.size)
   renderer.setRenderTarget(previous);renderer.render(this.scene,this.camera)
  }finally{renderer.setRenderTarget(previous);renderer.toneMapping=prevTone}
 }

 dispose(){
  this.mirror.dispose()
  this.target?.dispose()
  this.#bloomHalf?.dispose()
  this.#bloomQuarter?.dispose()
  this.#bloomUp?.dispose()
  this.#blackTex?.dispose()
  this.#bloomQuad?.geometry.dispose()
  this.#prefilterMat?.dispose()
  this.#blurMat?.dispose()
  this.#combineMat?.dispose()
  this.#bloomScene?.clear()
  this.quad.geometry.dispose()
  this.material.dispose()
  this.baseMaterial.dispose()
  this.stormMaterial?.dispose()
  this.scene.clear()
 }
}
