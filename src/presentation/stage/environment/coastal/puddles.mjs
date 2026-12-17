import * as T from 'three'
import {coastalSurfaceSampling} from './materials.mjs'
import {bayDepressions} from './depressions.mjs'

// Keep the water plane local to depressions. The same two-unit survey
// samples define its waterline, the damp bank, rain contacts and reflections.
function waterGeometry({data,width,height}){
 const p=[],indices=[]
 const step=8
 for(let j=0;j<height-1;j+=step)for(let i=0;i<width-1;i+=step){
  const endX=Math.min(i+step,width-1),endZ=Math.min(j+step,height-1)
  let occupied=false
  for(let z=j;z<=endZ&&!occupied;z++)for(let x=i;x<=endX;x++){
   if(data[z*width+x]){occupied=true;break}
  }
  if(!occupied)continue
  const n=p.length/3
  p.push(2*i,0,2*j,2*i,0,2*endZ,2*endX,0,2*endZ,2*endX,0,2*j)
  indices.push(n,n+1,n+2,n,n+2,n+3)
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
 geometry.setIndex(indices)
 geometry.computeVertexNormals()
 return geometry
}

const surface=`
 vec2 p=pondXZ;
 float rain=standingWater;
 float level=pitLevel(p,rain);
 // Integrate coverage over the projected pixel, including the foreshortened
 // far bank. Retain the smooth sub-texel line in close views.
 float aa=clamp(.93*fwidth(level)+.011,.017,.15);
 float fill=pitFill(rain)*smoothstep(-aa,aa,level);
 if(fill<.003)discard;
 float depth=smoothstep(.01,.47,level);
 // A darker cut on the far bank and only a broken glint on the near
 // bank. The direction comes from the surveyed shore, not the mesh UV.
 vec2 dx=vec2(2.,0.);
 vec2 gradient=vec2(pitAt(p+dx)-pitAt(p-dx),pitAt(p+dx.yx)-pitAt(p-dx.yx));
 vec2 inward=gradient/max(.018,length(gradient));
 float bank=dot(inward,vec2(-.42,-.91));
 float rim=1.-smoothstep(.01,.096+aa,level);
 float seam=1.-smoothstep(.0,.039+aa,level);
 vec2 wave=waterSlope(p);
 vec3 n=normalize(vec3(.065*wave.x,1.,.085*wave.y));
 vec3 eye=inverseTransformDirection(vec3(0.,0.,1.),viewMatrix);
 vec3 ray=reflect(-eye,n);
 float cloud=cN(p*.0062+ray.xz*3.5+vec2(.017*terrainTime,0.));
 float sky=smoothstep(.62,.69,ray.y+.042*(cloud-.5));
 float broken=cN(p*vec2(.064,.123)+wave*.54);
 float shine=smoothstep(.55,.81,broken)*smoothstep(.0,.8,bank);
 // Clear shallow water: allow the rendered stones and soil through the
 // surface, but suppress their grain in the middle of a deeper pool.
 vec3 tint=mix(vec3(.25,.345,.405),vec3(.42,.55,.635),.36*cloud+.64*sky);
 tint*=.93+.07*depth;
 tint+=vec3(.09,.118,.133)*smoothstep(.57,.92,sky)*broken;
 tint*=1.-.54*rim*smoothstep(-.05,.91,-bank);
 tint+=vec3(.20,.25,.27)*seam*shine;
 tint*=.31+.69*getShadowMask();
 outgoingLight=pow(max(vec3(.001),tint),vec3(2.2));
 #include <opaque_fragment>
 gl_FragColor.a=fill*(.45+.28*depth+.11*seam);
`

export function createPuddles(mats){
 const depth=bayDepressions()
 mats.uniforms.bayDepth.value=depth
 mats.textures.push(depth)
 const material=new T.MeshStandardMaterial({
  roughness:.32,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
  blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
 })
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,mats.uniforms)
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nvarying vec2 pondXZ;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\npondXZ=position.xz;')
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>','#include <common>\nvarying vec2 pondXZ;\n'+coastalSurfaceSampling)
   .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
   .replace('#include <opaque_fragment>',surface)
 }
 material.customProgramCacheKey=()=> 'coastal.standing-water.2'
 const mesh=new T.Mesh(waterGeometry(depth.image),material)
 mesh.name='coastal.shallow-puddles'
 mesh.receiveShadow=true
 mesh.visible=false
 mesh.renderOrder=1
 return mesh
}
