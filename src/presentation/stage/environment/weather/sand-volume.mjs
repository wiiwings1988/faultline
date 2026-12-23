import * as T from 'three'
import {windShader} from './wind-shader.mjs'
const vs=`varying vec3 worldEntry;void main(){vec4 p=modelMatrix*vec4(position,1.);worldEntry=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`
const fs=`precision highp sampler3D;
${windShader}
uniform sampler3D noiseMap;uniform sampler2D sceneDepth,reliefMap;uniform vec2 reliefSize;
uniform mat4 inverseProjection,cameraWorld;uniform vec2 viewport,extent;
uniform vec3 rayDirection,sunDirection,sunColor;uniform float intensity,snowMode,hasDepth;
varying vec3 worldEntry;
float noiseAt(vec3 p){return texture(noiseMap,p).r;}
float density(vec3 p){
 if(reliefSize.x>0.)p.y-=texture2D(reliefMap,(p.xz+8.)/(reliefSize+16.)).b*320.-64.;
 vec3 local=envParticle(envTime,p.xz,0.,-10000.,vec3(1.35,1.35,.18));vec2 q=p.xz-local.xz;
 vec2 direction=envWind.xy,across=vec2(-direction.y,direction.x);vec2 relative=q-extent*.5;
 float along=dot(relative,direction),crosswind=dot(relative,across);
 float travel=envTravel*2.3;
 float span=max(extent.x,extent.y)+900.;float front=mod(travel+span*.5,span)-span*.5;
 if(reliefSize.x>0.)along=mod(along-travel+1360.,2720.)-1360.+front;
 if(snowMode>.5){
  float gain=smoothstep(1.,2.3,envWind.z)*smoothstep(.60,.98,intensity);
  if(gain<=0.||p.y<-140.||p.y>380.)return 0.;
  float a=(along-mod(travel,1500.)+750.+35.*sin(crosswind*.013))/155.;
  float b=(along-mod(travel*.87+700.,1500.)+750.+23.*sin(crosswind*.024))/185.;
  float band=exp(-a*a)*exp(-pow((p.y-42.)/43.,2.))+exp(-b*b)*exp(-pow((p.y-135.)/57.,2.))*.55;
  if(band*gain<.0008)return 0.;
  vec3 uv=vec3(q.x*.0024,p.y*.007,q.y*.0024)-vec3(direction.x,0.,direction.y)*travel*.0024;
  float n=noiseAt(uv),fine=noiseAt(uv*2.7+vec3(.12,envTime*.013,.07));
  float curl=smoothstep(.22,.70,.65*n+.35*fine);
  return max(0.,band*(.22+curl*.8)*gain);
 }
 float height=(155.+190.*intensity)*(1.+.10*sin(crosswind*.011-front*.001));
 if(p.y<=0.||p.y>=height+35.)return 0.;
 float wave=62.*sin(crosswind*.008+front*.001)+30.*sin(crosswind*.021-front*.0008);
 float s=along-front-wave-p.y*.22;
 float thickness=250.+200.*intensity+48.*sin(crosswind*.007+front*.0008);
 float wall=smoothstep(-thickness,-thickness+130.,s)*(1.-smoothstep(-15.,95.,s));
 wall*=1.-smoothstep(height*.62,height,p.y);
 float crown=exp(-pow((s-20.)/80.,2.)-pow((p.y-height*.76)/64.,2.))*.6;
 float ground=exp(-p.y/22.)*(.22+.18*sin(along*.023-travel*.045+crosswind*.007));
 if(wall+crown+max(0.,ground)<.0005)return 0.;
 float holes=.5+.5*sin(crosswind*.019+1.2*sin(crosswind*.006)+front*.002);
 float broken=1.-.75*smoothstep(.79,.97,holes);
 vec3 uv=vec3(q.x*.0024,p.y*.007,q.y*.0024)-vec3(direction.x,0.,direction.y)*travel*.0024;
 float n=noiseAt(uv),fine=noiseAt(uv*2.7+vec3(.12,envTime*.013,.07));
 float curl=smoothstep(.22,.70,.65*n+.35*fine);
 float rho=(wall*.77+crown)*broken*(.20+curl*.95)+max(0.,ground)*curl;
 rho*=smoothstep(0.,4.,p.y)*(1.-smoothstep(height,height+35.,p.y));
 return max(0.,rho);
}
void main(){
 vec3 dir=normalize(rayDirection),origin=worldEntry;
 vec3 lo=vec3(-120.,0.,-120.),hi=vec3(extent.x+120.,440.,extent.y+120.);
 if(reliefSize.x>0.){lo.y=-50.;hi.y=650.;}
 vec3 safe=vec3(dir.x<0.?-1.:1.,dir.y<0.?-1.:1.,dir.z<0.?-1.:1.)*max(abs(dir),vec3(.00001));vec3 ts=(mix(lo,hi,step(vec3(0.),dir))-origin)/safe;
 float stop=min(ts.x,min(ts.y,ts.z));if(stop<=0.)discard;
 if(hasDepth>.5){
  float depth=texture2D(sceneDepth,gl_FragCoord.xy/viewport).r;
  vec4 point=inverseProjection*vec4(gl_FragCoord.xy/viewport*2.-1.,depth*2.-1.,1.);point/=point.w;
  vec3 opaque=(cameraWorld*point).xyz;stop=min(stop,dot(opaque-origin,dir)-.5);
 }
 if(stop<=0.)discard;
 float ds=stop/30.;vec3 p=origin+dir*(ds*.5);float trans=1.;vec3 colour=vec3(0.);
 for(int i=0;i<30;i++,p+=dir*ds){
  float d=density(p);if(d<.001)continue;
  float alpha=1.-exp(-d*ds*(snowMode>.5?.0024:.0032)*intensity);
  float lit=exp(-density(p+sunDirection*34.)*.68);
  vec3 earth=mix(vec3(.24,.20,.15),vec3(.73,.58,.37),lit);
  vec3 ice=mix(vec3(.38,.47,.56),vec3(.83,.91,.97),lit);
  vec3 tone=mix(earth,ice,snowMode)*(.76+.24*clamp(sunColor,vec3(0.),vec3(1.5)));
  colour+=tone*alpha*trans;trans*=1.-alpha;
  if(trans<.01)break;
 }
 float opacity=1.-trans;if(opacity<.003)discard;
 gl_FragColor=vec4(colour/max(opacity,.00001),min(.87,opacity));
 #include <colorspace_fragment>
}`
function noiseTexture(){
 const n=32,data=new Uint8Array(n*n*n);let seed=73113
 for(let i=0;i<data.length;i++){seed=Math.imul(seed,1664525)+1013904223|0;data[i]=(seed>>>24)}
 const map=new T.Data3DTexture(data,n,n,n);map.format=T.RedFormat;map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;return map
}
export class SandVolume {
 constructor(root,windUniforms,width,height){
  const uniforms={...windUniforms,noiseMap:{value:noiseTexture()},sceneDepth:{value:null},inverseProjection:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},viewport:{value:new T.Vector2(1920,1080)},extent:{value:new T.Vector2(width,height)},rayDirection:{value:new T.Vector3(0,-.64,-.76)},sunDirection:{value:new T.Vector3(-.4,.8,-.3)},sunColor:{value:new T.Color(1,1,1)},intensity:{value:.72},snowMode:{value:0},hasDepth:{value:0}}
  this.material=new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,depthTest:false,toneMapped:false})
  uniforms.reliefSize={value:new T.Vector2()};uniforms.reliefMap={value:null}
  this.mesh=new T.Mesh(new T.BoxGeometry(width+240,440,height+240),this.material);this.mesh.position.set(width*.5,220,height*.5);this.mesh.renderOrder=25;this.mesh.name='environment.weather.volume';root.add(this.mesh)
  this.sunLight=null
 }
 update(kind,intensity,camera,scene){
  const u=this.material.uniforms
  const visible=kind==='sand'&&intensity>0||kind==='snow'&&intensity>.6&&u.envWind.value.z>1
  this.mesh.visible=visible
  u.intensity.value=intensity;u.snowMode.value=kind==='snow'?1:0
  if(!visible)return
  if(camera){u.inverseProjection.value.copy(camera.projectionMatrixInverse);u.cameraWorld.value.copy(camera.matrixWorld);camera.getWorldDirection(u.rayDirection.value)}
  let sun=this.sunLight
  if(sun){
   let root=sun
   while(root.parent)root=root.parent
   if(root!==scene||!sun.castShadow)sun=null
  }
  if(!sun){
   scene.traverse(node=>{if(!sun&&node.isDirectionalLight&&node.castShadow)sun=node})
   this.sunLight=sun
  }
  if(sun){
   u.sunDirection.value.copy(sun.position).sub(sun.target.position).normalize()
   u.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity)
  }
 }
 setDepth(texture,width,height){const u=this.material.uniforms;u.sceneDepth.value=texture;u.hasDepth.value=1;u.viewport.value.set(width,height)}
 dispose(){this.sunLight=null;this.material.uniforms.noiseMap.value.dispose();this.mesh.geometry.dispose();this.material.dispose();this.mesh.removeFromParent()}
}
