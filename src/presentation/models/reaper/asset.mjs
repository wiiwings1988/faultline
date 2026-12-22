import * as T from 'three'
import {prepareDeathSurface} from '../firebat/death-surface.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {optimizedClip,polishedNames} from './optimized.mjs'
import {makeGlide} from './glide.mjs'
import {ThrusterKit} from './thrusters.mjs'

// Static hardware has already been expressed in its parent bone's coordinates.
// Both skeletons drive the same vertex/index buffers. A separate mesh copy for
// every nut and feather would dominate draw calls at battlefield scale.
function batch(parts){
  const g=new T.BufferGeometry()
  const count=parts.reduce((n,p)=>n+p.mesh.geometry.attributes.position.count,0)
  function add(name,n,ArrayType=Float32Array){
    const data=new ArrayType(n*count)
    g.setAttribute(name,new T.BufferAttribute(data,n))
    return data
  }
  const position=add('position',3),normal=add('normal',3),uv=add('uv',2),color=add('color',3)
  const coat=add('reaperCoat',4),joint=add('skinIndex',4,Uint16Array),weight=add('skinWeight',4)
  const indices=[]
  let base=0
  for(const {mesh,slot} of parts){
    const {geometry,material:m}=mesh
    const a=geometry.attributes
    const group={team:1,teamDark:2,amber:3}[m.name]??0
    const pigment=group===1||group===2?[1,1,1]:m.color.toArray()
    const metal=[m.roughness,m.metalness,group,({iron:1,steel:.52,team:.8,teamDark:.8,white:.28})[m.name]??.54]
    position.set(a.position.array,base*3)
    normal.set(a.normal.array,base*3)
    uv.set(a.uv.array,base*2)
    for(const i of geometry.index.array)indices.push(base+i)
    for(let i=0;i<a.position.count;i++){
      const v=base+i
      joint[4*v]=slot;weight[4*v]=1
      for(let k=0;k<3;k++)color[3*v+k]=pigment[k]*(.24+.76*a.color.array[i*3+k])
      coat.set(metal,4*v)
    }
    base+=a.position.count
  }
  g.setIndex(indices)
  return g
}
const tints=[0x1265ff,0xff3419]
function enamel(maps,team){
  const paint=new T.MeshStandardMaterial({...maps,vertexColors:true,roughness:1,metalness:1,envMapIntensity:.78,side:T.DoubleSide})
  paint.customProgramCacheKey=()=>'reaper-01x-enamel-v2'
  paint.onBeforeCompile=shader=>{
    shader.uniforms.reaperTint={value:new T.Color(tints[team])}
    shader.uniforms.reaperDeep={value:new T.Color(team===1?0xa3190c:0x123699)}
    shader.vertexShader='attribute vec4 reaperCoat; varying vec4 vCoat;\n'+shader.vertexShader
      .replace('#include <color_vertex>','#include <color_vertex>\n vCoat=reaperCoat;')
    shader.fragmentShader='varying vec4 vCoat; uniform vec3 reaperTint, reaperDeep;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor*vCoat.x,.15,.95);
        metalnessFactor*=vCoat.y*.72;
        if(vCoat.z>2.5)totalEmissiveRadiance=vec3(2.3,.61,.028);
        else if(vCoat.z>.5){
          vec3 tint=vCoat.z>1.5?reaperDeep:reaperTint;
          diffuseColor.rgb*=tint;
          totalEmissiveRadiance=.16*tint;
        }`)
      .replace('#include <normal_fragment_maps>',`
        vec3 relief=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        float suitPx=max(abs(dFdx(vViewPosition.x)),abs(dFdy(vViewPosition.y)));
        float crisp=mix(1.,.32,smoothstep(.16,.52,suitPx));
        normal=normalize(tbn*vec3(relief.xy*normalScale*vCoat.w*crisp,relief.z));`)
  }
  return attachBattleWeatherCoat(paint,{structure:false,snowWeight:.20,wetWeight:1.0})
}

// Contact support samples on the authored hard surfaces, shared across teams.
// Directional extrema avoid rotating a large axis-aligned box around a wrist.
function supports(parts,names){
  const dirs=Array.from({length:48},(_,i)=>{
    const y=1-2*(i+.5)/48,r=Math.sqrt(1-y*y),a=i*2.39996323
    return new T.Vector3(r*Math.cos(a),y,r*Math.sin(a))
  })
  const p=new T.Vector3()
  return names.map((name,slot)=>{
    const scores=dirs.map(()=>-Infinity),points=dirs.map(()=>new T.Vector3())
    for(const part of parts)if(part.slot===slot){
      const a=part.mesh.geometry.attributes.position
      for(let k=0;k<a.count;k++){
        p.fromBufferAttribute(a,k)
        for(let j=0;j<dirs.length;j++){
          const d=dirs[j].dot(p)
          if(d>scores[j]){points[j].copy(p);scores[j]=d}
        }
      }
    }
    return {slot,sole:name.startsWith('Live_Bone_Foot'),points}
  })
}

export class ReaperAsset {
  constructor({scene,animations}){
    const parts=[],slots=new Map(),rig=this.rig=new T.Bone()
    rig.name='ReaperField'
    function visit(o,parent){
      if(o.isMesh){
        if(!slots.has(parent.name))slots.set(parent.name,slots.size)
        parts.push({mesh:o,slot:slots.get(parent.name)})
        return
      }
      const joint=new T.Bone().copy(o,false)
      parent.add(joint)
      for(const c of o.children)visit(c,joint)
    }
    const body=scene.getObjectByName('Reaper01M')
    for(const node of body.children)visit(node,rig)
    this.clips=animations
    const rest=animations.find(c=>c.name==='Stand')
    const glide=makeGlide(rig,rest)
    this.turns=glide.turns
    this.optimized=animations.filter(c=>polishedNames.has(c.name)).map(c=>
      [c.name,c.name==='Walk'?glide.clip:optimizedClip(rig,c)])
    this.thrusters=new ThrusterKit()
    this.tints=tints
    this.names=[...slots.keys()]
    this.geometry=batch(parts)
    this.supports=supports(parts,this.names)
    const {map,normalMap,roughnessMap,metalnessMap}=parts.find(p=>p.mesh.material.map).mesh.material
    this.maps={map,normalMap,roughnessMap,metalnessMap}
    this.paint=[0,1].map(team=>enamel(this.maps,team))
    rig.updateMatrixWorld(true)
    prepareDeathSurface(this.geometry,this.names.map(n=>rig.getObjectByName(n)))
    for(const m of new Set(parts.map(p=>p.mesh.material)))m.dispose()
    for(const {mesh}of parts)mesh.geometry.dispose()
  }
  dispose(){
    this.thrusters.dispose()
    this.geometry.dispose()
    for(const paint of this.paint)paint.dispose()
    for(const t of new Set(Object.values(this.maps))){t.dispose();t.image?.close?.()}
  }
}
