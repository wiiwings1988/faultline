import { Group, Vector3 } from 'three'
import { FIREBAT, makeFirebat } from '../../../src/units/firebat.ts'
import { VolumeAsset } from '../../../src/presentation/effects/volume-asset.mjs'
import { SuitAsset } from '../../../src/presentation/models/firebat/asset.mjs'
import { Suit } from '../../../src/presentation/models/firebat/suit.mjs'
import { Exhaust } from '../../../src/presentation/models/firebat/exhaust.mjs'
import { Collapse } from '../../../src/presentation/models/firebat/collapse.mjs'
import { buildLegs } from '../../art/firebat/07/model/legs.mjs'
import { firebatStrideSeconds } from '../catalog.mjs'

// The shipping leg-parts map is indexed by the reduced mesh. Recover the
// high-detail binding from the same authored plates at their bind positions,
// exactly as the exporter does, without changing the shared battle asset.
function highDetailSuit({scene,animations}) {
  const copy = scene.clone()
  copy.getObjectByName('F07').name = 'ReviewPelvis'
  const asset = new SuitAsset({scene:copy,animations})
  const bones = []
  asset.rig.traverse(b=>{ if(b!==asset.rig) bones.push(b) })
  const pelvis = bones.findIndex(b=>b.name==='ReviewPelvis')
  bones[pelvis].name = 'F07'
  const source = buildLegs(new Group(),{})
  source.updateMatrixWorld(true)
  const joints = new Map(), point = new Vector3()
  const quantize = n=>Math.round(Math.fround(n)*1e6)
  const key = p=>[quantize(p.x),quantize(p.y),quantize(p.z)].join(',')
  function assign(group,name) {
    const index = bones.findIndex(b=>b.name===name)
    if(index<0) throw new Error('Missing Firebat joint '+name)
    group.traverse(object=>{
      if(!object.isMesh) return
      const attr = object.geometry.attributes.position
      for(let i=0;i<attr.count;i++) {
        point.fromBufferAttribute(attr,i).applyMatrix4(object.matrixWorld)
        joints.set(key(point),index)
      }
    })
  }
  assign(source.getObjectByName('Pelvis'),'F07')
  for(const [label,side] of [['Right leg','_R'],['Left leg','_L']]) {
    const leg = source.getObjectByName(label)
    assign(leg.getObjectByName('Gravity boot'),'Boot'+side)
    const parts = leg.getObjectByName('Lower limb').children
    const pivot = parts.findIndex(p=>p.name==='Knee')
    parts.forEach((p,i)=>assign(p,(i<pivot?'Shin':i===pivot?'Knee':'Thigh')+side))
  }
  const {position,skinIndex} = asset.geometry.attributes
  for(let i=0;i<position.count;i++) {
    if(skinIndex.getX(i)!==pelvis) continue
    const index = joints.get(key(point.fromBufferAttribute(position,i)))
    if(index===undefined) throw new Error('Unbound Firebat plate at vertex '+i)
    skinIndex.setX(i,index)
  }
  return asset
}

const wind = {x:.6,z:-.8,gust:.32}
const drift = new Vector3(wind.x,0,wind.z).multiplyScalar(3.55*(1-Math.exp(-wind.gust)))

class FirebatPreview {
  root = new Group()
  effects = new Group()
  entity = {id:1,x:0,y:0,angle:0,moving:false,firebat:makeFirebat()}
  off = {id:1,firebat:makeFirebat()}

  constructor(asset,volume,team) {
    const tint = team===0 ? 0x1265ff : 0xff3419
    this.suit = new Suit(asset,tint)
    this.exhaust = new Exhaust(volume,this.suit.rig,tint,this.effects)
    this.root.add(this.suit.mesh,this.effects)
  }

  // Feed the real march and attack controllers absolute clip time. A seek
  // does not simulate a new move order, a braking impulse, or a trigger tap.
  pose(mode,seconds,moving=false) {
    const {suit,entity} = this
    const state = entity.firebat
    state.mode = mode
    state.timer = mode==='vent' ? Math.max(0,FIREBAT.ventSeconds-seconds) : 0
    state.heat = mode==='vent' ? state.timer/FIREBAT.ventSeconds :
      mode==='push' ? Math.min(1,seconds/FIREBAT.heatSeconds) : 0
    entity.moving = suit.march.moving = moving
    suit.march.strength = Number(moving)
    suit.march.phase = moving ? 2*Math.PI*seconds/firebatStrideSeconds : 0
    suit.lastMode = mode
    suit.since = 0
    suit.update(entity,seconds)
  }

  sample(clip,seconds,effectsEnabled=true) {
    const vent = clip===4 || (clip===3 && seconds>FIREBAT.heatSeconds)
    const mode = vent ? 'vent' : clip===2 ? 'basic' : clip===3 ? 'push' : 'idle'
    // Vent is an authored two-second animation. Holding the scrubber on
    // its last frame must not wrap the mixer back to the raised arms.
    const t = vent ? Math.min(FIREBAT.ventSeconds-1e-6,
      clip===3 ? seconds-FIREBAT.heatSeconds : seconds) : seconds
    const changed = clip!==this.clip || mode!==this.mode
    if(changed) {
      // Restore the knee poles and drop any partially released attack pose.
      this.fall?.update(0)
      this.fall = null
      this.suit.current?.stop()
      this.suit.current = null
      this.clip = clip
      this.mode = mode
    }
    const draw = effectsEnabled && mode!=='idle'
    const seek = changed || t<this.previous || t-this.previous>.2 || draw!==this.effects.visible
    this.effects.visible = draw
    this.previous = t
    if(seek) this.exhaust.update(this.off,-1,0)
    if(clip===5) {
      if(!this.fall) {
        this.pose('idle',0)
        this.fall = new Collapse(this.suit,this.entity.id)
      }
      this.fall.update(t)
      return
    }
    // VaporTrail integrates wind and particle sizes in battlefield units.
    // Compute its local matrices in that space, then render them in metres.
    if(vent && draw) {
      this.effects.scale.setScalar(FIREBAT.unitsPerMetre)
      if(seek) {
        // Resample the short emission history when scrubbing the timeline.
        for(let age=0;age<t;age+=.125) {
          this.pose(mode,age)
          this.exhaust.update(this.entity,age,age,drift,wind)
        }
      }
    }
    this.pose(mode,t,clip===1)
    if(draw) this.exhaust.update(this.entity,t,t,drift,wind)
    if(vent && draw) {
      this.effects.scale.setScalar(1)
      this.effects.updateWorldMatrix(true,false)
    }
  }

  dispose() {
    this.exhaust.dispose()
    this.suit.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}

export class FirebatStage {
  constructor(gltf) {
    const high = gltf.scene.getObjectByName('F07').userData.level==='High'
    this.asset = high ? highDetailSuit(gltf) : new SuitAsset(gltf)
    this.volume = new VolumeAsset()
  }
  create(team) { return new FirebatPreview(this.asset,this.volume,team) }
  dispose() {
    this.asset.dispose()
    this.volume.dispose()
  }
}
