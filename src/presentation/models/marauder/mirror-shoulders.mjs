import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {shoulderKit} from './shoulder-kit.mjs'
import {mercurySurface} from './mercury.mjs'

// Grounded in the same bind-space mouth centres used in the structural
// study. The right tube belongs to Object02, not the entire forearm.
export function attachMuzzle(rig,joint,x,y,z) {
  const index=rig.bones.findIndex(b=>b.name===joint)
  if (index<0) throw new Error('Missing marauder launch joint: '+joint)
  const socket=new T.Object3D()
  socket.name='Marauder.'+joint+'.Muzzle'
  socket.position.set(x,y,z).applyMatrix4(rig.boneInverses[index])
  rig.bones[index].add(socket)
  return socket
}

function addSkin(body,geometry,material,name) {
  const mesh=new T.SkinnedMesh(geometry,material)
  mesh.name=name
  mesh.bind(body.skeleton,body.bindMatrix)
  mesh.frustumCulled=false
  mesh.castShadow=mesh.receiveShadow=true
  body.add(mesh)
  return mesh
}

const finishes=[0x205ad3,0xcd302f,0x4bbdd8].map(hex=>new T.Color(hex))
const recovery=.44
const contact=()=>({value:new T.Vector4(0,1,0,1),start:-Infinity})

export class MirrorShoulders {
  muzzles={}
  #body
  #original
  #parts=[]
  #hits={right:contact(),left:contact()}
  #seconds={value:0}
  #phase
  #cloaked=false

  constructor(root,environment,team,falling=false,unitId=0) {
    // Stagger neighbouring units without advancing the impact or game clock.
    this.#phase=((unitId*.61803398875)%1)*9.7
    // Death rigs also contain loose debris sharing the complete skeleton.
    root.traverse(node=>{
      if (!node.isSkinnedMesh || !node.skeleton.getBoneByName('BoneArmR')) return
      if (!this.#body || node.geometry.attributes.position.count>this.#body.geometry.attributes.position.count) {
        this.#body=node
      }
    })
    if (!this.#body) return
    const body=this.#body, kit=shoulderKit(body), paint=finishes[team]??finishes[2]
    this.#original=body.geometry
    body.geometry=kit.bodyShell
    const {metal,depth}=mercurySurface(environment,paint,this.#hits,this.#seconds,kit.radius)
    const balls=addSkin(body,kit.mercury,metal,'Marauder.MercuryPair')
    balls.customDepthMaterial=depth
    const saddle=new T.MeshStandardMaterial({
      name:'Marauder • restraint',vertexColors:true,metalness:.53,roughness:.44,
      envMap:environment,envMapIntensity:.7,
    })
    this.#parts.push(balls,addSkin(body,kit.cradle(paint),saddle,'Marauder.Constraints'))
    // The authored suit owns its two sockets for the entire life of the unit.
    if (falling || this.#original.userData.bareCount) return
    this.muzzles.right=attachMuzzle(body.skeleton,'Object02',-.447291,.143331,-.039712)
    this.muzzles.left=attachMuzzle(body.skeleton,'BoneForeArmL',.438992,.141603,-.038895)
  }

  absorb(time,side) {
    // Direct lateral shots pick the exposed shoulder. Near the centreline
    // use the less recently disturbed sphere; one round produces one wave.
    const {left,right}=this.#hits
    const hit=side==='left' ? left : side==='right' ? right : left.start<right.start ? left : right
    const x=(hit===left?1:-1)*(side==='left'||side==='right' ? .48 : .12)
    const z=side==='front' ? .49 : side==='back' ? -.49 : .04
    hit.start=time
    hit.value.set(x,Math.sqrt(1-x*x-z*z),z,0)
  }

  update(time,cloaked) {
    this.#seconds.value=time+this.#phase
    if (this.#cloaked!==cloaked) {
      this.#cloaked=cloaked
      for (const part of this.#parts) {
        const mat=part.material
        mat.transparent=cloaked
        mat.opacity=cloaked ? .36 : 1
        mat.depthWrite=!cloaked
        mat.needsUpdate=true
        part.renderOrder=cloaked ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
        part.castShadow=!cloaked
      }
    }
    const {left,right}=this.#hits
    left.value.w=Math.min(1,(time-left.start)/recovery)
    right.value.w=Math.min(1,(time-right.start)/recovery)
  }

  dispose() {
    if (!this.#body) return
    this.#body.geometry=this.#original
    this.#body=null
    for(const socket of Object.values(this.muzzles)) socket.removeFromParent()
    for(const part of this.#parts) {
      part.removeFromParent()
      part.material.dispose()
      part.customDepthMaterial?.dispose()
    }
    this.#parts.length=0
  }
}
