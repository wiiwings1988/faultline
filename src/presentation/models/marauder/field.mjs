import {marauderSlots} from './rig.mjs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {upgradeHumanEnamelMaps} from '../../sc2/shared-textures.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {attachMuzzle} from './mirror-shoulders.mjs'

const tint=[0x145de0,0xe33921,0x4bbed9].map(c=>new T.Color(c))

function castEnamel(textures,team,environment,cloaked){
  const material=new T.MeshStandardMaterial({
    ...textures,name:'Marauder 01B3 • armour',vertexColors:true,metalness:1,roughness:1,
    normalScale:new T.Vector2(.58,.58),envMap:environment,envMapIntensity:.62,
    transparent:cloaked,depthWrite:!cloaked,opacity:cloaked ? .36 : 1,
  })
  material.customProgramCacheKey=()=>'marauder-01b3-enamel-v1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.suitTeam={value:tint[team]??tint[2]}
    shader.vertexShader='attribute vec4 suitPanel; varying vec4 suitFinish;\n'+shader.vertexShader.replace(
      '#include <color_vertex>', `
        #include <color_vertex>
        suitFinish = suitPanel;
        // Discard the DCC preview's baked blue only on team paint.
        if(suitPanel.z>.5 && suitPanel.z<1.5) vColor.rgb = vec3(1.);
      `)
    shader.fragmentShader='uniform vec3 suitTeam; varying vec4 suitFinish;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        if(suitFinish.z>.5 && suitFinish.z<1.5){
          diffuseColor.rgb=suitTeam*suitFinish.w;
          totalEmissiveRadiance+=suitTeam*.085;
        }
        if(suitFinish.z>1.5) totalEmissiveRadiance=vec3(1.35,.43,.022);
        #include <map_fragment>`)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor*suitFinish.x,.20,.92);
        metalnessFactor*=suitFinish.y*.75;`)
      .replace('#include <normal_fragment_maps>',`
        vec3 grain=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        normal=normalize(tbn*vec3(grain.xy*normalScale*suitFinish.w,grain.z));`)
  }
  return material
}

function bindKit(source,rig,split){
  const {geometry,userData}=source
  const slots=marauderSlots(rig.bones,userData.bindings,split)
  const ids=geometry.attributes._bind
  const joints=new Uint16Array(4*ids.count),weights=new Float32Array(4*ids.count)
  for(let k=0;k<ids.count;k++){
    const j=4*k,w=ids.getZ(k)
    joints[j]=slots[ids.getX(k)]
    joints[j+1]=slots[ids.getY(k)]
    weights[j]=1-w;weights[j+1]=w
  }
  const g=new T.BufferGeometry()
  g.name='Marauder01B3'
  for(const key of ['position','normal','uv','color'])g.setAttribute(key,geometry.attributes[key])
  g.setAttribute('suitPanel',geometry.attributes._panel)
  g.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  g.setIndex(geometry.index)
  g.userData={bareCount:userData.unarmouredIndices,split}
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

export class MarauderField {
  #bound=new Map()
  #source
  #maps
  static async load(loader,onUpgraded){
    const bytes=await loader.loadBinary('presentation/sc2/packs/model-marauder-01b3.js')
    const data=bytes.byteOffset || bytes.byteLength!==bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer
    const {scene}=await new GLTFLoader().parseAsync(data,'')
    const mesh=scene.getObjectByName('Marauder01B3')
    if(mesh?.userData?.variant!=='Marauder-01B3' || !mesh.userData.bindings || !mesh.geometry.attributes._bind || !mesh.geometry.attributes._panel)
      throw Error('Incomplete Marauder 01B3 field assembly')
    return new MarauderField(mesh,loader,onUpgraded)
  }

  constructor(source,loader,onUpgraded){
    this.#source=source
    const {map,metalnessMap,roughnessMap,normalMap}=source.material
    this.#maps={map,metalnessMap,roughnessMap,normalMap}
    upgradeHumanEnamelMaps(this.#maps,loader,onUpgraded)
  }

  // Work only on the cloned rig. Cache index and weight buffers separately for
  // each original layout, never replace the factory's shared source meshes.
  mount(root,environment,team,cloaked=false,fallen=false){
    let body
    root.traverse(o=>{
      if(o.isSkinnedMesh&&o.skeleton.getBoneByName('BoneArmR')&&
        (!body || o.geometry.attributes.position.count>body.geometry.attributes.position.count))body=o
    })
    if(!body)throw Error('Marauder 01B3 needs a complete armature')
    const key=body.geometry
    if(!this.#bound.has(key)){
      const split=!!body.skeleton.getBoneByName('tanks')
      this.#bound.set(key,bindKit(this.#source,body.skeleton,split))
    }
    body.geometry=this.#bound.get(key)
    // The previous surface here is the instance's compiled material.
    for(const m of [body.material].flat())m.dispose()
    body.customDepthMaterial?.dispose()
    body.customDepthMaterial=undefined
    body.material=castEnamel(this.#maps,team,environment,cloaked)
    body.castShadow=!cloaked
    body.receiveShadow=true
    body.renderOrder=cloaked?RENDER_ORDER.MODEL_TRANSPARENT:RENDER_ORDER.OPAQUE_WORLD
    body.frustumCulled=false
    const sockets={}
    if(!fallen)for(const {side,joint,tip} of this.#source.userData.ports)
      sockets[side]=attachMuzzle(body.skeleton,joint,...tip)
    return {body,sockets}
  }

  dispose(){
    for(const g of this.#bound.values())g.dispose()
    this.#bound.clear()
    this.#source.geometry.dispose()
    this.#source.material.dispose()
    for(const t of new Set(Object.values(this.#maps)))t?.dispose()
  }
}
