// PLACEHOLDER_SC2. A custom-roster player can switch only the skin to the
// reference suit while the research remains active. Coat its existing caps
// in place, leaving the reference roster, mesh buffers and weapons intact.
import * as T from 'three'
import {attachMirrorPlate} from './mirror-plate.mjs'
import {attachMuzzle} from './sockets.mjs'

const cache=new WeakMap()
function panels(g){
  if(cache.has(g))return cache.get(g)
  const out=new T.BufferGeometry()
  for(const [key,value] of Object.entries(g.attributes))out.setAttribute(key,value)
  out.setIndex(g.index)
  const {position:p}=g.attributes
  const mask=new Float32Array(4*p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(y<.73 || y>1.01 || Math.abs(x)<.185 || z<-.215)continue
    mask.set([1,Math.sign(x),(Math.abs(x)-.37)/.18,(z+.010+.52*(.97-y))/.192],4*i)
  }
  out.setAttribute('mirrorPanel',new T.BufferAttribute(mask,4))
  g.addEventListener('dispose',function release(){
    g.removeEventListener('dispose',release)
    out.dispose()
    cache.delete(g)
  })
  cache.set(g,out)
  return out
}

export class ReferencePlates {
  muzzles={}
  active=false
  constructor(root,unitId,fallen=false){
    root.traverse(o=>{
      if(!o.isSkinnedMesh||!o.skeleton.getBoneByName('BoneArmR'))return
      if(!this.body||o.geometry.attributes.position.count>this.body.geometry.attributes.position.count)this.body=o
    })
    if(!this.body)return
    const body=this.body
    body.geometry=panels(body.geometry)
    this.unitId=unitId
    this.refresh()
    if(!fallen){
      this.muzzles.right=attachMuzzle(body.skeleton,'Object02',-.447291,.143331,-.039712)
      this.muzzles.left=attachMuzzle(body.skeleton,'BoneForeArmL',.438992,.141603,-.038895)
    }
  }
  refresh(){
    if(!this.body||this.material===this.body.material)return
    this.material=this.body.material
    this.finish=attachMirrorPlate(this.material,this.unitId)
    this.material.needsUpdate=true
    this.finish.equip(this.active)
  }
  equip(active){this.active=active;this.finish?.equip(active)}
  absorb(time,side){this.finish?.absorb(time,side)}
  update(time){this.refresh();this.finish?.update(time)}
  dispose(){
    this.finish?.equip(false)
    for(const socket of Object.values(this.muzzles))socket.removeFromParent()
  }
}
