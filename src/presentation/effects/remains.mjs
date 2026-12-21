import {MeshDepthMaterial, RGBADepthPacking, Vector3} from 'three'

// Alpha hashing provides vPosition in bind space. The fissures follow each
// plate as it folds, without UV dependencies or screen-space noise.
const field = `
uniform vec3 wreckState; // age in seconds, inverse size, fire damage
vec4 coalCorners(float cell) {
  vec4 p=fract((cell+vec4(0.,1.,37.,38.))*.1031);
  p*=p+33.33;
  return fract(p*(p+p));
}
float coalNoise(vec3 p) {
  float cell=dot(floor(p),vec3(1.,37.,113.));
  vec3 u=fract(p);
  u=u*u*(3.-2.*u);
  vec4 xy=mix(coalCorners(cell),coalCorners(cell+113.),u.z);
  vec2 y=mix(xy.xz,xy.yw,u.x);
  return mix(y.x,y.y,u.y);
}
`

const finish = `
  float wreckAge=wreckState.x;
  float unpowered=max(wreckState.z,smoothstep(.015,.19,wreckAge));
  #ifdef STANDARD
    // Includes custom emissive channels supplied by the original material.
    float lamp=smoothstep(.24,.95,length(totalEmissiveRadiance));
    outgoingLight=max(vec3(0.),outgoingLight-unpowered*totalEmissiveRadiance);
    outgoingLight*=mix(1.,mix(.58,.045,lamp),unpowered);
  #else
    // Unlit emitters are a separate batch on industrial units.
    outgoingLight*=mix(1.,.035,unpowered);
  #endif
  if(wreckState.z>.5) {
    vec3 p=vPosition*wreckState.y+vec3(4.1,13.7,9.3);
    float grain=coalNoise(p*4.9);
    float patchiness=coalNoise(p*1.35+grain*.32);
    // A lethal flame leaves fully carbonised material on the first frame.
    // Preserve illumination on ridges, never the old paint or player lights.
    float ridges=sqrt(clamp(dot(outgoingLight,vec3(.26,.64,.10)),0.,1.));
    float coal=.004+.007*grain+.036*ridges*(.35+.65*patchiness);
    float crack=1.-smoothstep(.003,.035,abs(patchiness-.48+.09*(grain-.5)));
    float ember=crack*grain*grain*(1.-smoothstep(.06,1.22,wreckAge));
    outgoingLight=vec3(1.,.965,.94)*coal+vec3(.38,.031,.006)*ember;
  }
  #include <opaque_fragment>
`

// One instance per casualty. Geometry, texture maps and the live palette
// remain with the factory. Only this body receives the replacement materials.
export class Remains {
  surfaces=new Map()
  bindings=[]
  coverage={value:1}

  constructor(root,charred,surface,keepLighting=false) {
    this.surface=surface
    this.keepLighting=Boolean(keepLighting && !charred)
    this.depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,alphaHash:true})
    this.depth.customProgramCacheKey=()=>'remains-depth-v2|'+(surface?.key??'standard')
    this.depth.onBeforeCompile=shader=>{
      shader.uniforms.wreckCoverage=this.coverage
      shader.fragmentShader='uniform float wreckCoverage;\n'+shader.fragmentShader.replace(
        '#include <alphahash_fragment>','diffuseColor.a *= wreckCoverage;\n#include <alphahash_fragment>')
      if(surface){
        shader.fragmentShader=field+shader.fragmentShader
        surface.compile(shader,true)
      }
    }
    let radius=0
    root.traverse(mesh=>{
      if(!mesh.isMesh || mesh.isInstancedMesh) return
      const live=mesh.material
      if(!live.isMeshStandardMaterial && !live.isMeshBasicMaterial) return
      radius=Math.max(radius,(mesh.boundingSphere??mesh.geometry.boundingSphere)?.radius??0)
      this.bindings.push({mesh,live,depth:mesh.customDepthMaterial})
      if(!this.surfaces.has(live)) this.surfaces.set(live,this.copy(live))
      mesh.material=this.surfaces.get(live)
      if(mesh.castShadow && !mesh.customDepthMaterial) mesh.customDepthMaterial=this.depth
    })
    this.state={value:new Vector3(0,4/(radius||1),charred?1:0)}
  }

  copy(live) {
    const mat=live.clone()
    mat.alphaHash=true
    if(this.keepLighting) {
      mat.customProgramCacheKey=()=>(live.customProgramCacheKey?.()??'std')+'|remains-lit-v2'
      mat.onBeforeCompile=(shader,renderer)=>{
        live.onBeforeCompile?.(shader,renderer)
        shader.uniforms.wreckCoverage=this.coverage
        shader.fragmentShader='uniform float wreckCoverage;\n'+shader.fragmentShader.replace(
          '#include <alphahash_fragment>','diffuseColor.a *= wreckCoverage;\n#include <alphahash_fragment>')
      }
      return mat
    }
    mat.customProgramCacheKey=()=>live.customProgramCacheKey()+'|remains-v2|'+(this.surface?.key??'standard')
    mat.onBeforeCompile=(shader,renderer)=>{
      live.onBeforeCompile(shader,renderer)
      shader.uniforms.wreckState=this.state
      shader.fragmentShader=field+shader.fragmentShader.replace('#include <opaque_fragment>',finish)
      this.surface?.compile(shader,false)
    }
    return mat
  }

  update(age,opacity) {
    this.state.value.x=age
    if(this.surface)this.surface.age.value=age
    this.coverage.value=opacity
    for(const [live,mat] of this.surfaces) mat.opacity=live.opacity*opacity
    for(const {mesh,depth} of this.bindings) {
      if(depth?.userData?.wreckCoverage) depth.userData.wreckCoverage.value=opacity
      else if(this.keepLighting && opacity<0.985 && mesh.castShadow && depth && mesh.customDepthMaterial===depth) {
        mesh.customDepthMaterial=this.depth
      }
    }
  }

  dispose() {
    for(const {mesh,live,depth} of this.bindings) {
      mesh.material=live
      mesh.customDepthMaterial=depth
    }
    this.bindings.length=0
    for(const mat of this.surfaces.values()) mat.dispose()
    this.surfaces.clear()
    this.depth.dispose()
  }
}
