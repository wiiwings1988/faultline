// PLACEHOLDER_WC3. Neutral scenery only. Harvestable resources and their
// visibility are managed by the entity layer, never placed a second time.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {landscapeAssets} from './wc3-scenery-index.mjs'
import {addWarcraftAmbient} from './warcraft-ambient.mjs'
import {isGate,gateSight} from './warcraft-gates.mjs'
import {addFalls} from './warcraft-falls.mjs'
import {mountWarcraftStairs} from './warcraft-stairs.mjs'

const plants=new Set(['ZPsh','ZWsw','ZPfw','LPrs','APct','LPlp','LPfp','APbs'])
const span=768
export function placements(scene,models,terrain,relief){
  const groups=new Map()
  const sea=terrain.fieldAt(0,0).water
  for(const p of scene.props){
    const {kindId,variant,x,y}=p
    const label=kindId+'_'+variant
    const model=models[label]
    if(!model)continue
    const key=label+':'+Math.floor(x/span)+':'+Math.floor(y/span)
    let group=groups.get(key)
    if(!group){
      group={label,plant:model.plant??plants.has(kindId),floating:model.floats,bounds:model,items:[]}
      groups.set(key,group)
    }
    const bed=relief?.heightAt(x,y)??terrain.heightAt(x,y)
    const h=model.floats ? (relief?.waterHeightAt(x,y)??Math.max(sea,bed))+.29 : bed
    // Original meshes are pre-oriented in world units. Settle an exported
    // plant's cut stem without burying rock formations below their origin.
    const anchor=kindId==='GOlc' ? h+.32-model.min[1]*p.scaleZ :
      h-(group.plant&&!model.floats?Math.max(0,model.min[1])*p.scaleZ+.32:0)
    group.items.push({...p,anchor})
  }
  return groups
}

export async function warcraftDoodads(scene,region,loader,relief){
  if(!landscapeAssets.doodads||!scene.props.length)return
  const {glb,models}=(await loader.loadModule(landscapeAssets.doodads)).default
  const groups=placements(scene,models,region,relief)
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(glb):Uint8Array.from(atob(glb),c=>c.charCodeAt(0))
  const source=(await new GLTFLoader().parseAsync(bytes.buffer,'')).scene
  const root=new T.Group()
  root.name='warcraft.original.doodads'
  const geometry=new Set(),materials=new Set(),textures=new Set()
  source.traverse(node=>{
    if(!node.isMesh)return
    geometry.add(node.geometry)
    materials.add(node.material)
    for(const t of Object.values(node.material))if(t?.isTexture)textures.add(t)
  })
  const pose=new T.Object3D()
  const batches=[],gates=[]
  const up=new T.Vector3(0,1,0),normal=new T.Vector3(),tilt=new T.Quaternion()
  let count=0
  for(const group of groups.values()){
    const {label,plant,floating,items}=group
    const model=source.getObjectByName(label)
    if(!model)throw Error('Missing local map prop '+label)
    group.model=model
    count+=items.length
    if(mountWarcraftStairs(root,group,region,geometry))continue
    model.traverse(node=>{
      if(!node.isMesh)return
      const sight=isGate(label)?gateSight(node.material,items,region):null
      if(sight){gates.push(sight);materials.add(sight.mat)}
      const mesh=new T.InstancedMesh(node.geometry,sight?.mat??node.material,items.length)
      mesh.name='warcraft.'+label
      mesh.castShadow=!floating
      mesh.receiveShadow=true
      for(const [i,p] of items.entries()){
        pose.position.set(p.x,p.anchor,p.y)
        pose.rotation.set(0,p.angle,0)
        if(p.kindId==='GOlc'){
          const ground=relief.heightAt
          normal.set(ground(p.x-18,p.y)-ground(p.x+18,p.y),36,ground(p.x,p.y-18)-ground(p.x,p.y+18)).normalize()
          pose.quaternion.premultiply(tilt.setFromUnitVectors(up,normal))
        }
        pose.scale.set(p.scaleX,p.scaleZ,p.scaleY)
        pose.updateMatrix()
        mesh.setMatrixAt(i,pose.matrix)
      }
      mesh.computeBoundingSphere()
      mesh.matrixAutoUpdate=false
      root.add(mesh)
      batches.push({mesh,plant,floating})
    })
  }
  const ambient=await addWarcraftAmbient(root,scene,relief,loader)
  const falls=await addFalls(root,scene,relief,loader)
  return {root,count:count+(ambient?.count??0),groups,update(time,showPlants,camera,poses=[],wind){
    for(const gate of gates)gate.update(poses)
    falls?.update(time,camera)
    ambient?.update(time,camera,wind)
    for(const {mesh,plant,floating} of batches){
      mesh.visible=!plant||showPlants
      if(floating){
        mesh.position.y=.18*Math.sin(time*1.6+mesh.boundingSphere.center.x*.027)
        mesh.updateMatrix()
      }
    }
  },dispose(){
    falls?.dispose()
    ambient?.dispose()
    root.removeFromParent()
    for(const {mesh} of batches)mesh.dispose()
    root.clear()
    for(const g of geometry)g.dispose()
    for(const m of materials)m.dispose()
    for(const t of textures){t.dispose();t.image?.close?.()}
    source.clear()
  }}
}
