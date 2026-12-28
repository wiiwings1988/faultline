// Local Reforged animation clips keep their own root motion. Only sample
// nearby actors. Resuming at scene time avoids an animation reset on pan.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {landscapeAssets} from './wc3-scenery-index.mjs'
import {hasEmitter, loadPlumes} from './warcraft-plumes.mjs'

const animals=new Set(['AWfs','ZWfs','ZWsf','AObd','NWwh'])

export async function addWarcraftAmbient(root,scene,relief,loader){
  const sites=scene.props.filter(p=>animals.has(p.kindId)||hasEmitter(p.kindId))
  if(!sites.length)return
  const templates=new Map()
  if(landscapeAssets.wildlife&&sites.some(p=>animals.has(p.kindId))){
    const raw=(await loader.loadModule(landscapeAssets.wildlife)).default
    for(const id of new Set(sites.map(p=>p.kindId).filter(k=>animals.has(k)))){
      const bytes=Uint8Array.from(atob(raw[id]),c=>c.charCodeAt(0))
      const gltf=await new GLTFLoader().parseAsync(bytes.buffer,'')
      if(!gltf.animations.length)throw Error('Missing ambient animation '+id)
      templates.set(id,gltf)
    }
  }
  const plumes=await loadPlumes(root,sites.filter(p=>hasEmitter(p.kindId)),loader,relief)
  const actors=sites.filter(p=>animals.has(p.kindId)).map(p=>{
    const {kindId:id,x,y:z}=p
    const seed=x*.037+z*.071
    const h=id==='AObd'?relief.heightAt(x,z):relief.waterHeightAt(x,z)
    return {p,seed,h,pad:id==='AObd'?650:id==='NWwh'?230:100}
  })
  function animate(a,time,visible){
    const {kindId:id,x,y,angle,scaleX,scaleY,scaleZ}=a.p
    const template=templates.get(id)
    if(!template)return
    if(!visible){if(a.model)a.model.visible=false;return}
    if(!a.model){
      const model=a.model=clone(template.scene)
      model.name='warcraft.ambient.'+id
      model.position.set(x,a.h,y)
      model.rotation.y=Math.PI/2+angle
      model.scale.set(scaleY,scaleZ,scaleX)
      model.traverse(child=>{
        if(!child.isMesh)return
        child.frustumCulled=false
        child.castShadow=id==='AObd'
        child.receiveShadow=true
      })
      root.add(model)
      a.mixer=new T.AnimationMixer(model)
      const clips=template.animations
      a.clip=clips[Math.floor(a.seed*10)%clips.length]
      a.mixer.clipAction(a.clip).play()
    }
    a.model.visible=true
    a.mixer.setTime((time+a.seed)%Math.max(.01,a.clip.duration))
  }
  return {
    count:sites.length,
    update(time,camera,wind){
      const b=camera.bounds()
      plumes?.update(time,camera,wind)
      for(const a of actors){
        const {p:{x,y:z},pad}=a
        const visible=x>b.x-pad&&x<b.x+b.w+pad&&z>b.y-pad&&z<b.y+b.h+pad&&camera.factor>.35
        animate(a,time,visible)
      }
    },
    dispose(){
      plumes?.dispose()
      const resources=new Set()
      for(const a of actors)if(a.model){
        a.mixer.stopAllAction()
        a.mixer.uncacheRoot(a.model)
        a.model.traverse(o=>{if(o.skeleton)resources.add(o.skeleton)})
        a.model.removeFromParent()
      }
      for(const g of templates.values())g.scene.traverse(o=>{
        if(!o.isMesh)return
        resources.add(o.geometry)
        resources.add(o.material)
        if(o.skeleton)resources.add(o.skeleton)
        for(const t of Object.values(o.material))if(t?.isTexture)resources.add(t)
      })
      for(const r of resources)r.dispose()
    }
  }
}
