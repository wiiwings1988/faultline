import * as T from 'three'
import {createRenderTarget, isWebGPURenderer, safeInitTexture} from '../renderer.mjs'

function trackPrograms(renderer,materials,programs) {
  for(const material of materials){
    const variants=renderer.properties.get(material).programs
    if(variants)for(const program of variants.values())programs.add(program)
  }
}

// The lobby uses PCF and directional shadows. Prelink each depth variant
// without changing the renderer's depth materials or reparenting the rigs.
function prepareShadows(renderer,scene,camera,nodes,programs,owned) {
  const depth=[]
  const variants=new Set()
  for(const node of nodes){
    if(!node.castShadow||!node.isMesh||Array.isArray(node.material))continue
    const m=node.material
    const side=m.shadowSide??(m.side===T.DoubleSide?T.DoubleSide:m.side===T.FrontSide?T.BackSide:T.FrontSide)
    const key=[side,node.isSkinnedMesh,node.isInstancedMesh,!!node.instanceColor,m.map?.channel,
      m.alphaMap?.channel,m.alphaTest>0].join('/')
    if(variants.has(key))continue
    variants.add(key)
    const material=new T.MeshDepthMaterial({
      depthPacking:T.RGBADepthPacking,side,map:m.map??null,alphaMap:m.alphaMap??null,alphaTest:m.alphaTest
    })
    owned.add(material)
    depth.push(Object.assign(Object.create(node),{material}))
  }
  const fog=scene.fog
  try {
    scene.fog=null
    const selection={traverse:visit=>depth.forEach(visit),traverseVisible(){}}
    trackPrograms(renderer,renderer.compile(selection,camera,scene),programs)
  } finally {
    scene.fog=fog
  }
}

// WebGLRenderer.compile in r170 collects lights from targetScene but traverses
// even hidden meshes in its first argument. Give it just the visible drawables
// of this room. Never reparent live bones or add any lights a second time.
function compileVisible(renderer,scene,camera,job,owned) {
  const programs=new Set()
  const nodes=[]
  job.uploads=new Set()
  function queue(tex){
    if(tex?.isTexture&&!tex.isRenderTargetTexture&&tex.image?.width>=512)job.uploads.add(tex)
  }
  queue(scene.background)
  queue(scene.environment)
  scene.traverseVisible(node=>{
    if(!node.material)return
    nodes.push(node)
    for(const key of ['map','roughnessMap','metalnessMap','normalMap','emissiveMap','envMap','aoMap']){
      queue(node.material[key])
    }
  })
  const selection={
    traverse:visit=>nodes.forEach(visit),
    traverseVisible() {}, // targetScene already supplies the lights
  }
  trackPrograms(renderer,renderer.compile(selection,camera,scene),programs)
  prepareShadows(renderer,scene,camera,nodes,programs,owned)
  return programs
}

// One step per UI tick. While a requested room is compiling we keep the current
// one live. Polling here also stops immediately on unmount, unlike compileAsync
// which keeps querying disposed material properties from its own timer in r170.
export function createRoomPrewarm(scene,camera,update,resources,passes,grain) {
  const target=createRenderTarget(16,16)
  const lightsOnly=new T.Group()
  resources.owned.add(target)
  const jobs=new Map(['terran','zerg','protoss'].map(id=>[id,{id}]))
  return (renderer,requested,active)=>{
    if(!jobs.size)return true
    const job=jobs.get(requested)??jobs.values().next().value
    const ready=()=>!jobs.has(requested)
    if(isWebGPURenderer(renderer)){
      if(!job.uploads){
        job.uploads=new Set()
        const queue=tex=>{
          if(tex?.isTexture&&!tex.isRenderTargetTexture&&tex.image?.width>=512)job.uploads.add(tex)
        }
        queue(scene.background)
        queue(scene.environment)
        if(job.id==='terran')queue(grain)
        scene.traverseVisible(node=>{
          if(!node.material)return
          for(const key of ['map','roughnessMap','metalnessMap','normalMap','emissiveMap','envMap','aoMap']){
            queue(node.material[key])
          }
        })
      }
      const uploadDeadline=performance.now()+(active?3:8)
      for(const texture of job.uploads){
        safeInitTexture(renderer,texture)
        job.uploads.delete(texture)
        if(performance.now()>=uploadDeadline)return ready()
      }
      if(!job.compiling){
        job.compiling=true
        const previous=renderer.getRenderTarget()
        const tone=renderer.toneMapping
        try{
          renderer.toneMapping=T.NoToneMapping
          renderer.setRenderTarget(target)
          update(job.id,0,0,0,0,camera)
          renderer.compileAsync?.(scene,camera)?.catch?.(()=>{})
        }finally{
          renderer.setRenderTarget(previous)
          renderer.toneMapping=tone
        }
        jobs.delete(job.id)
      }
      return ready()
    }
    if(job.programs){
      // Use shader link time for uploads instead of synchronously sending
      // all the armour sheets, floor and walls on the first visible draw.
      const uploadDeadline=performance.now()+(active?3:8)
      for(const texture of job.uploads){
        renderer.initTexture(texture)
        job.uploads.delete(texture)
        if(performance.now()>=uploadDeadline)return ready()
      }
      const deadline=performance.now()+2
      for(const program of job.programs){
        if(!program.isReady())return ready()
        // Resolve first-use uniforms only once the driver has finished linking.
        program.getUniforms()
        job.programs.delete(program)
        if(performance.now()>deadline)return ready()
      }
      if(!active){
        jobs.delete(job.id)
        return ready()
      }
    }
    const previous=renderer.getRenderTarget()
    const tone=renderer.toneMapping
    try {
      renderer.toneMapping=T.NoToneMapping
      renderer.setRenderTarget(target)
      // The normal UI tick always restores the live pose before presentation.
      update(job.id,0,0,0,0,camera)
      if(!job.programs){
        job.programs=compileVisible(renderer,scene,camera,job,resources.owned)
        if(job.id==='terran')job.uploads.add(grain)
        if(!active){
          // Postprocessing uses the screen's output colour space, not the
          // room's linear offscreen target. Prelink both screen passes here.
          renderer.setRenderTarget(previous)
          for(const pass of passes){
            trackPrograms(renderer,renderer.compile(pass.scene,pass.camera),job.programs)
          }
        }
      }else{
        // Restore this room's light counts before its first shadow draw.
        renderer.compile(lightsOnly,camera,scene)
        renderer.render(scene,camera)
        jobs.delete(job.id)
      }
    } finally {
      renderer.setRenderTarget(previous)
      renderer.toneMapping=tone
    }
    return ready()
  }
}
