import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {RifleFlashes} from '../../../src/presentation/models/marine/flash.mjs'

const names=['Idle','Walk','Basic','Fall']
const hues=[0x345976,0x386878,0x454f76,0x245265,0x62799b]

// Use the loaded skin's actual per-vertex influences. Shared weights are
// highlighted on the moving surface rather than projected onto the screen.
export function influenceColors(geometry){
  const {skinWeight:w,skinIndex:j}=geometry.attributes
  const colors=new Float32Array(w.count*3),color=new T.Color()
  for(let i=0;i<w.count;i++){
    const row=[w.getX(i),w.getY(i),w.getZ(i),w.getW(i)]
    const peak=Math.max(...row),total=row.filter(weight=>weight>1e-5).length
    const joint=j.array[4*i+row.indexOf(peak)]
    color.setHex(hues[joint%hues.length])
    if(total>1)color.setHex(total>=3?0xff7752:0xffcd54).multiplyScalar(.45+1-peak)
    color.toArray(colors,i*3)
  }
  return new T.BufferAttribute(colors,3)
}

export class Marine09Stage {
  flashes=new RifleFlashes()
  line=new T.MeshBasicMaterial({wireframe:true,color:0x81cfcb})
  solid=new T.MeshBasicMaterial({color:0x122231,side:T.DoubleSide,polygonOffset:true,
    polygonOffsetFactor:1,polygonOffsetUnits:1})
  weights=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  masks=new Map()
  constructor({scene,animations}){
    this.master=scene
    this.clips=names.map(name=>{
      const clip=T.AnimationClip.findByName(animations,name)
      if(!clip)throw Error('机枪兵 09 缺少动作 '+name)
      return clip
    })
  }
  mask(geometry){
    if(!this.masks.has(geometry)){
      const copy=geometry.clone()
      copy.setAttribute('color',influenceColors(geometry))
      this.masks.set(geometry,copy)
    }
    return this.masks.get(geometry)
  }
  create(team,index){
    const root=clone(this.master)
    const pieces=[]
    root.traverse(node=>{
      if(!node.isSkinnedMesh)return
      node.frustumCulled=false
      node.castShadow=node.receiveShadow=true
      if(node.material.name==='team'&&team)node.material.color.setHex(0xa84334)
      pieces.push({node,material:node.material,geometry:node.geometry})
    })
    const flash=this.flashes.create(root.getObjectByName('Muzzle'))
    const mixer=new T.AnimationMixer(root)
    const actions=this.clips.map(clip=>{
      const action=mixer.clipAction(clip).setLoop(T.LoopOnce,1)
      action.clampWhenFinished=true
      return action
    })
    let active,mode=0
    const inspect=value=>{
      if(value===mode)return
      mode=value
      for(const p of pieces){
        const {node,geometry,material}=p
        node.material=mode===1?this.solid:mode===2?this.weights:material
        node.geometry=mode===2?this.mask(geometry):geometry
        if(mode===1&&!p.edges){
          const edges=p.edges=new T.SkinnedMesh(geometry,this.line)
          edges.bind(node.skeleton,node.bindMatrix)
          edges.frustumCulled=false
          edges.renderOrder=1
          node.parent.add(edges)
        }
        if(p.edges)p.edges.visible=mode===1
      }
    }
    return {root,rig:root.getObjectByName('Root'),inspect,
      sample(clip,t,effects){
        const action=actions[clip]
        if(active!==action){
          active?.stop()
          active=action.reset().play()
        }
        active.time=t
        mixer.update(0)
        flash.update(clip===2&&effects&&!mode?t:Infinity,index+1)
      },
      dispose(){
        flash.dispose()
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
        for(const {node} of pieces)node.skeleton.dispose()
        root.removeFromParent()
      }
    }
  }
  dispose(){
    const resources=new Set([this.line,this.solid,this.weights,...this.masks.values()])
    this.master.traverse(node=>{
      if(!node.isMesh)return
      resources.add(node.geometry)
      resources.add(node.material)
      if(node.skeleton)resources.add(node.skeleton)
      for(const x of Object.values(node.material))if(x?.isTexture)resources.add(x)
    })
    for(const item of resources){item.dispose();if(item.isTexture)item.image?.close?.()}
    this.masks.clear()
    this.flashes.dispose()
  }
}
