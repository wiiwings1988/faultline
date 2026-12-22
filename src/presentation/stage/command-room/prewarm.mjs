import * as T from 'three'

function trackPrograms(renderer,materials,programs) {
  for(const material of materials){
    const variants=renderer.properties.get(material).programs
    if(variants)for(const program of variants.values())programs.add(program)
  }
}

// WebGLRenderer.compile in r170 collects lights from targetScene but traverses
// even hidden meshes in its first argument. Give it just the visible drawables
// of this room. Never reparent live bones or add any lights a second time.
function compileVisible(renderer,scene,camera,empty,job) {
  const programs=new Set()
  const batches=[[],[]]
  job.uploads=new Set()
  function queue(tex){
    if(tex?.isTexture&&!tex.isRenderTargetTexture&&tex.image?.width>=512)job.uploads.add(tex)
  }
  queue(scene.background)
  scene.traverseVisible(node=>{
    if(!node.material)return
    batches[node.material.clippingPlanes?.length ? 1 : 0].push(node)
    for(const key of ['map','roughnessMap','metalnessMap','normalMap','emissiveMap','envMap']){
      queue(node.material[key])
    }
  })
  const planes=renderer.clippingPlanes
  try {
    for(const nodes of batches){
      if(!nodes.length)continue
      // compile() doesn't project per-material clipping planes. Prime the same
      // plane count on a blank offscreen pass for the rising, skinned units.
      renderer.clippingPlanes=nodes[0].material.clippingPlanes??[]
      renderer.render(empty,camera)
      const selection={
        traverse:visit=>nodes.forEach(visit),
        traverseVisible() {}, // lights are already supplied by the target scene
      }
      trackPrograms(renderer,renderer.compile(selection,camera,scene),programs)
    }
  } finally {
    renderer.clippingPlanes=planes
  }
  return programs
}

// One step per UI tick. While a requested room is compiling we keep the current
// one live. Polling here also stops immediately on unmount, unlike compileAsync
// which keeps querying disposed material properties from its own timer in r170.
export function createRoomPrewarm(scene,camera,update,resources,passes,grain) {
  const target=new T.WebGLRenderTarget(16,16)
  const empty=new T.Scene()
  resources.owned.add(target)
  const jobs=new Map(['terran','zerg','protoss'].map(id=>[id,{id}]))
  return (renderer,requested,active)=>{
    if(!jobs.size)return true
    const job=jobs.get(requested)??jobs.values().next().value
    const ready=()=>!jobs.has(requested)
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
    const clipping=renderer.localClippingEnabled
    try {
      renderer.localClippingEnabled=true
      renderer.toneMapping=T.NoToneMapping
      renderer.setRenderTarget(target)
      // The mid-entry pose includes the effects, unit, clipping and room lights.
      // The normal UI tick always restores the live pose before presentation.
      update(job.id,0,.52,0,0,0,camera)
      if(!job.programs){
        job.programs=compileVisible(renderer,scene,camera,empty,job)
        if(job.id==='terran')job.uploads.add(grain)
        if(!active){
          // Postprocessing uses the screen's output colour space, not the
          // room's linear offscreen target. Prelink both screen passes here.
          renderer.render(empty,camera)
          renderer.setRenderTarget(previous)
          for(const pass of passes){
            trackPrograms(renderer,renderer.compile(pass.scene,pass.camera),job.programs)
          }
        }
      }else{
        // Cover vertex buffers, depth/shadow variants and texture uploads too.
        renderer.render(scene,camera)
        jobs.delete(job.id)
      }
    } finally {
      renderer.setRenderTarget(previous)
      renderer.toneMapping=tone
      renderer.localClippingEnabled=clipping
    }
    return ready()
  }
}
