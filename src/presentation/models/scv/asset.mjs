import * as T from 'three'
import { attachBattleWeatherCoat } from '../weather-coat.mjs'

// Rigid shell batches share a single draw and texture set. The one transparent
// draw uses the same joint indices, even when the cab separates on death.
const palette={team:1,glow:2,beacon:3,ore:4,gas:5}
function collect(gltf){
  const rig=new T.Bone(),bones=[],parts=[],panes=[]
  rig.name='Crawler'
  function visit(obj,parent){
    if(obj.isMesh){
      const list=obj.material.name==='amber'?panes:parts
      list.push({mesh:obj,index:bones.indexOf(parent)})
      return
    }
    if(!obj.userData.scvJoint){
      for(const child of obj.children)visit(child,parent)
      return
    }
    const bone=new T.Bone()
    bone.copy(obj,false)
    bones.push(bone)
    parent.add(bone)
    for(const child of obj.children)visit(child,bone)
  }
  for(const obj of gltf.scene.children)visit(obj,rig)
  rig.updateMatrixWorld(true)
  return {rig,bones,parts,panes}
}

function pack(parts,bones,glass=false){
  const count=parts.reduce((n,{mesh})=>n+mesh.geometry.attributes.position.count,0)
  const g=new T.BufferGeometry()
  function attribute(name,n,Type=Float32Array){
    const buf=new Type(count*n)
    g.setAttribute(name,new T.BufferAttribute(buf,n))
    return buf
  }
  const positions=attribute('position',3),normals=attribute('normal',3)
  const uv=attribute('uv',2),skin=attribute('skinIndex',4,Uint16Array),weight=attribute('skinWeight',4)
  const color=glass?null:attribute('color',3),coat=glass?null:attribute('scvCoat',4)
  const bind=attribute('suitBind',3)
  const indices=[],p=new T.Vector3()
  let base=0
  for(const {mesh,index} of parts){
    const {geometry,material:m}=mesh,{attributes:a}=geometry,n=a.position.count
    positions.set(a.position.array,base*3)
    normals.set(a.normal.array,base*3)
    if(a.uv)uv.set(a.uv.array,base*2)
    if(geometry.index)for(const id of geometry.index.array)indices.push(base+id)
    else for(let i=0;i<n;i++)indices.push(base+i)
    const tint=m.name==='team'?[1,1,1]:m.color.toArray()
    const surface=[m.roughness,m.metalness,m.normalMap?m.normalScale.x:0,palette[m.name]??0]
    for(let j=0;j<n;j++){
      const i=base+j
      skin[i*4]=index
      weight[i*4]=1
      p.fromBufferAttribute(a.position,j).applyMatrix4(bones[index].matrixWorld).toArray(bind,i*3)
      if(!glass){
        for(let k=0;k<3;k++)color[3*i+k]=tint[k]*(a.color?.array[3*j+k]??1)
        coat.set(surface,4*i)
      }
    }
    base+=n
  }
  g.setIndex(indices)
  return g
}

function paint(maps,tint){
  const material=new T.MeshStandardMaterial({...maps,vertexColors:true,metalness:1,roughness:1,envMapIntensity:.78})
  material.customProgramCacheKey=()=>'scv-01b-enamel-v2'
  material.onBeforeCompile=shader=>{
    shader.uniforms.playerTint={value:new T.Color(tint)}
    shader.vertexShader='attribute vec4 scvCoat; varying vec4 scvPanel;\n'+shader.vertexShader
      .replace('#include <color_vertex>','#include <color_vertex>\nscvPanel=scvCoat;')
    shader.fragmentShader='uniform vec3 playerTint; varying vec4 scvPanel;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor*scvPanel.x,.16,.94);
        metalnessFactor*=scvPanel.y*.72;
        if(scvPanel.w>4.5)totalEmissiveRadiance=vec3(.08,1.1,.2);
        else if(scvPanel.w>3.5)totalEmissiveRadiance=vec3(.015,.64,1.35);
        else if(scvPanel.w>2.5)totalEmissiveRadiance=vec3(1.85,.32,.015);
        else if(scvPanel.w>1.5)totalEmissiveRadiance=vec3(1.6,1.18,.61);
        else if(scvPanel.w>.5){
          diffuseColor.rgb*=playerTint;
          totalEmissiveRadiance=.18*playerTint;
        }
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 bump=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        float suitPx=max(abs(dFdx(vViewPosition.x)),abs(dFdy(vViewPosition.y)));
        float crisp=mix(1.,.32,smoothstep(.16,.52,suitPx));
        normal=normalize(tbn*vec3(bump.xy*normalScale*scvPanel.z*crisp,bump.z));
      `)
  }
  return attachBattleWeatherCoat(material,{structure:false,snowWeight:.26,wetWeight:1.0})
}

export class ScvAsset {
  constructor(gltf){
    const {rig,bones,parts,panes}=collect(gltf)
    this.rig=rig
    this.clips=gltf.animations
    this.geometry=pack(parts,bones)
    this.windows=pack(panes,bones,true)
    const {map,normalMap,roughnessMap,metalnessMap}=parts.find(p=>p.mesh.material.map).mesh.material
    this.maps={map,normalMap,roughnessMap,metalnessMap}
    this.glass=panes[0].mesh.material
    this.glass.vertexColors=false
    this.glass.depthWrite=false
    this.glass.forceSinglePass=true
    this.shells=[paint(this.maps,0x1265ff),paint(this.maps,0xff3419)]
    for(const {mesh} of parts.concat(panes))mesh.geometry.dispose()
    for(const m of new Set(parts.map(p=>p.mesh.material)))m.dispose()
  }
  dispose(){
    this.geometry.dispose()
    this.windows.dispose()
    for(const m of [...this.shells,this.glass])m.dispose()
    for(const t of new Set(Object.values(this.maps))){
      t?.dispose()
      t?.image?.close?.()
    }
  }
}
