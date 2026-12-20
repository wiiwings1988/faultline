import * as T from 'three'
import {coastalSurfaceSampling,stormSurfaceSampling} from './environment/index.mjs'
import {PuddleReflection} from './puddle-reflection.mjs'
import {lolFogShaderChunk} from './visibility.mjs'

// Environment-03.3 / Main-Menu benchmark filmFrag: twelve-tap depth occlusion,
// soft-knee highlight compression, restrained bloom, metal-seam reconstruction,
// and display-space grade across all battle maps (coastal, storm, training & whitebox).
const filmFragment=mode=>{
 const storm=mode==='storm',base=mode==='base'
 return `
uniform sampler2D imageMap,zMap;
${base?'':`uniform sampler2D mirrorMap;
uniform mat4 mirrorProjection;
uniform bool mirrorActive;`}
uniform vec2 px;
uniform mat4 inverseProjection,cameraWorld,viewProjection;
uniform vec3 viewDirection;
uniform float depthRange,vignetteStrength;
varying vec2 screenUv;
${base?'':(storm?stormSurfaceSampling:coastalSurfaceSampling)}
float filmLum(vec3 c){return dot(c,vec3(.238,.654,.108));}
vec3 filmDisplay(vec3 v){v=max(v,vec3(0.));return mix(v*12.92,1.055*pow(v,vec3(.416666667))-.055,step(vec3(.0031308),v));}
vec3 filmLinear(vec3 v){v=max(v,vec3(0.));return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));}
vec3 filmSoftKnee(vec3 d){return min(d,vec3(.68))+.32*(1.-exp(-max(vec3(0.),d-.68)*2.75));}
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
  vec3 reflected=image*vec3(.84,.92,.97)+vec3(.017,.03,.04);
  return mix(color,reflected,hit.a*mask*(.39+.075*chop.y));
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
 return mix(color,obj*vec3(.82,.88,.94)+vec3(.036,.051,.064),valid*mask*(.18+.065*shift));
}
bool filmSurface(vec3 world,float h,float terrainWet){
 return ${storm?'terrainWet>.01&&h<.9999':'terrainWet>.01&&abs(world.y)<1.3&&h<.9999'};
}`}
void main(){
 vec3 raw=filmSample(screenUv),c=raw;
 float h=texture2D(zMap,screenUv).r,occ=0.;
 ${base?'':`vec3 world=filmWorld(screenUv,h);
 if(filmSurface(world,h,standingWater)){
  float wet=${storm?'stormWetMask(world)':'coastalWetMask(world.xz)'};
  if(wet>.14)c=filmPuddle(c,world,wet);
 }`}
 vec3 bloom=vec3(0.),soft=vec3(0.);
 for(int i=0;i<12;i++){
  float j=float(i),r=1.38+j*.89;vec2 a=vec2(cos(j*2.40),sin(j*2.40)),delta=a*px*r;
  if(h<.9998){
   float sampleD=texture2D(zMap,screenUv+delta).r;
   if(sampleD<.9998){
    float dz=(h-sampleD)*depthRange;
    occ+=smoothstep(1.4,4.7,dz)*(1.-smoothstep(21.,47.,dz));
   }
  }
  vec3 b=filmSample(screenUv+delta*1.12);
  bloom+=b*smoothstep(.72,.98,filmLum(b)*.54+.46*max(b.r,max(b.g,b.b)))*(.98-j*.053);
  if(i<4)soft+=filmSample(screenUv+px*a*.89);
 }
 c*=1.-.45*occ/12.;c+=.038*bloom;
 vec3 d=raw-.25*soft;
 c+=clamp(d*.12,vec3(-.026),vec3(.026))-d*smoothstep(.22,.61,abs(filmLum(d)))*.25;
 c=max(vec3(0.),(c-.193)*1.102+.193);c=mix(vec3(filmLum(c)),c,1.055);
 float v=dot(screenUv-.5,screenUv-.5);c*=1.-vignetteStrength*v;c+=vec3(.011,.018,.023);
 if(fogActive)c=applyLoLFog(c,screenUv,h);
 gl_FragColor=vec4(filmLinear(c),1.);
 #include <colorspace_fragment>
}`
}

export class EnvironmentComposite {
 constructor(){
  this.mirror=new PuddleReflection()
  this.uniforms={imageMap:{value:null},zMap:{value:null},px:{value:new T.Vector2()},inverseProjection:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},viewProjection:{value:new T.Matrix4()},viewDirection:{value:new T.Vector3()},depthRange:{value:1},vignetteStrength:{value:.56}}
  this.uniforms.mirrorMap={value:null}
  this.uniforms.mirrorProjection={value:this.mirror.matrix}
  this.uniforms.mirrorActive={value:false}
  this.uniforms.fogActive={value:false}
  this.uniforms.fogMap={value:null}
  this.uniforms.fogTexSize={value:new T.Vector2(640,416)}
  this.uniforms.fogMapSize={value:new T.Vector2(2560,1664)}
  this.uniforms.fogTime={value:0}
  const vs='varying vec2 screenUv;void main(){screenUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
  this.material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vs,fragmentShader:filmFragment('coastal'),depthTest:false,depthWrite:false,toneMapped:false})
  this.baseMaterial=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vs,fragmentShader:filmFragment('base'),depthTest:false,depthWrite:false,toneMapped:false})
  this.scene=new T.Scene();this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);this.camera=new T.Camera();this.size=new T.Vector2()
 }
 render(renderer,scene,camera,surfaceUniforms=null,casters=null,actors=[],whitebox=false,fog=null){
  if(surfaceUniforms?.stormField&&!this.stormMaterial){
   this.stormMaterial=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:this.material.vertexShader,
     fragmentShader:filmFragment('storm'),depthTest:false,depthWrite:false,toneMapped:false})
  }
  this.quad.material=!surfaceUniforms?this.baseMaterial:surfaceUniforms.stormField?this.stormMaterial:this.material
  renderer.getDrawingBufferSize(this.size);const width=Math.max(1,this.size.x),height=Math.max(1,this.size.y)
  if(!this.target){this.target=new T.WebGLRenderTarget(width,height,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType});this.target.samples=Math.min(4,renderer.capabilities.maxSamples);this.target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType)}
  else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
  if(surfaceUniforms)Object.assign(this.uniforms,surfaceUniforms)
  this.uniforms.vignetteStrength.value=whitebox?.22:.56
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
   this.uniforms.mirrorActive.value=Boolean(surfaceUniforms&&casters)
   if(surfaceUniforms&&casters)this.uniforms.mirrorMap.value=this.mirror.capture(renderer,scene,camera,casters,actors,this.size)
   renderer.setRenderTarget(previous);renderer.render(this.scene,this.camera)
  }finally{renderer.setRenderTarget(previous);renderer.toneMapping=prevTone}
 }
 dispose(){this.mirror.dispose();this.target?.dispose();this.quad.geometry.dispose();this.material.dispose();this.baseMaterial.dispose();this.stormMaterial?.dispose();this.scene.clear()}
}
