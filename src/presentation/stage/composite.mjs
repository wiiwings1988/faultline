import * as T from 'three'
import {coastalSurfaceSampling,stormSurfaceSampling} from './environment/index.mjs'

// Environment-03.3 filmFrag: the original twelve-tap depth occlusion,
// restrained bloom, metal-seam reconstruction and display-space grade.
// Orthographic world reconstruction replaces the archived perspective ray;
// the same stage camera, depth and visible scene feed both passes.
const filmFragment=storm=>`
uniform sampler2D imageMap,zMap;
uniform vec2 px;
uniform mat4 inverseProjection,cameraWorld,viewProjection;
uniform vec3 viewDirection;
uniform float depthRange;
varying vec2 screenUv;
${storm?stormSurfaceSampling:coastalSurfaceSampling}
float filmLum(vec3 c){return dot(c,vec3(.238,.654,.108));}
vec3 filmDisplay(vec3 v){v=max(v,vec3(0.));return mix(v*12.92,1.055*pow(v,vec3(.416666667))-.055,step(vec3(.0031308),v));}
vec3 filmLinear(vec3 v){v=max(v,vec3(0.));return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));}
vec3 filmSample(vec2 uv){return filmDisplay(texture2D(imageMap,clamp(uv,vec2(0.),vec2(1.))).rgb);}
vec3 filmWorld(vec2 uv,float z){vec4 p=inverseProjection*vec4(uv*2.-1.,z*2.-1.,1.);return (cameraWorld*vec4(p.xyz/p.w,1.)).xyz;}
vec3 filmPuddle(vec3 color,vec3 P,float mask){
 vec3 D=reflect(viewDirection,vec3(0.,1.,0.));
 float shift=.52+.21*sin(P.z*1.13+P.x*.25)+.26*cos(P.x*.41-P.z*.57);
 vec2 q=screenUv;float valid=0.;${storm?'P.y+=.24;':'P.y=.24;'}
 for(int j=0;j<10;j++){
  float n=float(j)+.72+shift*.16,t=1.65+2.6*n+.62*n*n;
  vec4 clip=viewProjection*vec4(P+D*t,1.);vec3 tc=.5+.5*clip.xyz/clip.w;
  if(tc.x<.002||tc.x>.998||tc.y<.002||tc.y>.998)break;
  float gap=(tc.z-texture2D(zMap,tc.xy).r)*depthRange;
  if(gap>.25&&gap<22.){float fade=smoothstep(0.,.035,min(min(tc.x,1.-tc.x),min(tc.y,1.-tc.y)));q=tc.xy+vec2(.43,1.1)*px*(shift-.5);valid=fade*(1.-smoothstep(42.,96.,t));break;}
 }
 vec2 v=vec2(1.5,2.3)*px;
 vec3 obj=.38*filmSample(q)+.155*(filmSample(q+v)+filmSample(q-v)+filmSample(q+vec2(-v.x,v.y))+filmSample(q+vec2(v.x,-v.y)));
 return mix(color,obj*vec3(.79,.84,.91)+vec3(.023,.032,.039),valid*mask*(.418+.154*shift));
}
void main(){
 vec3 raw=filmSample(screenUv),c=raw;
 float h=texture2D(zMap,screenUv).r,occ=0.;vec3 world=filmWorld(screenUv,h);
 if(${storm?'terrainWet>.01&&h<.9999':'terrainWet>.01&&abs(world.y)<1.3&&h<.9999'}){
  float wet=${storm?'stormWetMask(world)':'coastalWetMask(world.xz)'};
  if(wet>.07)c=filmPuddle(c,world,wet);
 }
 vec3 bloom=vec3(0.),soft=vec3(0.);
 for(int i=0;i<12;i++){
  float j=float(i),r=1.38+j*.89;vec2 a=vec2(cos(j*2.40),sin(j*2.40)),delta=a*px*r;
  float dz=(h-texture2D(zMap,screenUv+delta).r)*depthRange;
  occ+=smoothstep(1.4,4.7,dz)*(1.-smoothstep(21.,47.,dz));
  vec3 b=filmSample(screenUv+delta*1.12);
  bloom+=b*smoothstep(.72,.98,filmLum(b)*.54+.46*max(b.r,max(b.g,b.b)))*(.98-j*.053);
  if(i<4)soft+=filmSample(screenUv+px*a*.89);
 }
 c*=1.-.45*occ/12.;c+=.038*bloom;
 vec3 d=raw-.25*soft;
 c+=clamp(d*.12,vec3(-.026),vec3(.026))-d*smoothstep(.22,.61,abs(filmLum(d)))*.25;
 c=max(vec3(0.),(c-.193)*1.102+.193);c=mix(vec3(filmLum(c)),c,1.055);
 float v=dot(screenUv-.5,screenUv-.5);c*=1.-.56*v;c+=vec3(.011,.018,.023);
 gl_FragColor=vec4(filmLinear(c),1.);
 #include <colorspace_fragment>
}`

export class EnvironmentComposite {
 constructor(){
  this.uniforms={imageMap:{value:null},zMap:{value:null},px:{value:new T.Vector2()},inverseProjection:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},viewProjection:{value:new T.Matrix4()},viewDirection:{value:new T.Vector3()},depthRange:{value:1}}
  this.material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:'varying vec2 screenUv;void main(){screenUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:filmFragment(false),depthTest:false,depthWrite:false,toneMapped:false})
  this.scene=new T.Scene();this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);this.camera=new T.Camera();this.size=new T.Vector2()
 }
 render(renderer,scene,camera,surfaceUniforms){
  if(surfaceUniforms.stormField&&!this.stormMaterial){
   this.stormMaterial=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:this.material.vertexShader,
     fragmentShader:filmFragment(true),depthTest:false,depthWrite:false,toneMapped:false})
  }
  this.quad.material=surfaceUniforms.stormField?this.stormMaterial:this.material
  renderer.getDrawingBufferSize(this.size);const width=this.size.x,height=this.size.y
  if(!this.target){this.target=new T.WebGLRenderTarget(width,height,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType});this.target.samples=Math.min(4,renderer.capabilities.maxSamples);this.target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType)}
  else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
  Object.assign(this.uniforms,surfaceUniforms)
  this.uniforms.imageMap.value=this.target.texture;this.uniforms.zMap.value=this.target.depthTexture;this.uniforms.px.value.set(1/width,1/height)
  this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);this.uniforms.cameraWorld.value.copy(camera.matrixWorld);this.uniforms.viewProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);camera.getWorldDirection(this.uniforms.viewDirection.value);this.uniforms.depthRange.value=camera.far-camera.near
  const previous=renderer.getRenderTarget()
  try{renderer.setRenderTarget(this.target);renderer.clear();renderer.render(scene,camera);renderer.setRenderTarget(previous);renderer.render(this.scene,this.camera)}finally{renderer.setRenderTarget(previous)}
 }
 dispose(){this.target?.dispose();this.quad.geometry.dispose();this.material.dispose();this.stormMaterial?.dispose();this.scene.clear()}
}
