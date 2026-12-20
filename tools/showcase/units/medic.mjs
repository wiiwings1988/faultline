import {Group,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MedicAsset,MedicView} from '../../../src/presentation/models/medic/view.mjs'
import {RecoveryAura} from '../../../src/presentation/models/medic/recovery.mjs'
import {SuitAsset} from '../../../src/presentation/models/firebat/asset.mjs'
import {Remains} from '../../../src/presentation/effects/remains.mjs'
import {FirebatMotion} from './firebat-motion.mjs'
import {units} from '../catalog.mjs'

// The camera sees the medic's left forearm on the near side of the pair.
export const pairAngle=.44
const axis=new Vector3(Math.cos(pairAngle),0,-Math.sin(pairAngle))

// Use the registered low suit and the same live posture driver as the
// firebat motion desk. Only the armour is scaled into medic display metres.
class Patient {
  root=new Group()
  aura=new RecoveryAura()
  constructor(asset,profile,team){
    this.suit=new FirebatMotion(asset,profile)
    this.suit.root.material=asset.material(team===1?0xff3419:0x1265ff)
    this.suit.root.scale.setScalar(13/14)
    this.suit.root.rotation.y=-.34
    this.root.position.copy(axis).multiplyScalar(-2.03)
    this.root.add(this.suit.root,this.aura.root)
  }
  sample(seconds,effects,aim){
    this.suit.sample(0,seconds%this.suit.source.clips[0].duration)
    this.aura.root.visible=effects
    if(!effects)return
    this.aura.update(seconds,3,1.57)
    // The detached Chassis joint sits at belt height, as in FirebatView.
    aim.set(0,.63,0).applyMatrix4(this.suit.pose.chest.matrixWorld)
    this.suit.root.localToWorld(aim)
  }
  dispose(){
    this.aura.dispose()
    this.suit.dispose()
    this.root.removeFromParent()
  }
}

// Use the field rig, surface effects and loss controllers. No simulated unit,
// game state or damage is created on the turntable.
export class MedicStage {
  constructor(gltf){this.asset=new MedicAsset(gltf)}
  async loadPatient(read){
    if(this.patient)return
    if(this.loading)return this.loading
    this.loading=Promise.all([read('firebat','low'),read('PLACEHOLDER_SC2','firebat')]).then(async ([model,data])=>{
      if(this.disposed)return
      const profile=JSON.parse(new TextDecoder().decode(data))
      const gltf=await new GLTFLoader().parseAsync(model.buffer,'')
      const asset=new SuitAsset(gltf)
      if(this.disposed){asset.dispose();return}
      this.patient={asset,profile}
      this.patientTriangles=asset.geometry.index.count/3
    })
    try{await this.loading}finally{this.loading=null}
  }
  create(team,id){
    const desk=this,root=new Group()
    const view=new MedicView(this.asset,team,true)
    root.add(view.root)
    const aim=new Vector3()
    let motion,finish,mode,patient
    function clearLoss(){
      finish?.dispose()
      motion?.dispose()
      finish=motion=mode=undefined
    }
    return {
      root,
      sample(index,seconds,effects,death,field){
        const {action,key}=units.medic.clips[index]
        if(key==='heal'&&!field){
          if(motion)clearLoss()
          if(!patient){
            patient=new Patient(desk.patient.asset,desk.patient.profile,team)
            root.add(patient.root)
          }
          patient.root.visible=true
          view.root.position.copy(axis).multiplyScalar(2.52)
          view.root.rotation.y=pairAngle-Math.PI/2
          view.sample(action,seconds%view.actions.get(action).getClip().duration)
          patient.sample(seconds,effects,aim)
          view.link(effects?aim:null,1.18,seconds)
          return
        }
        if(patient?.root.visible){
          patient.root.visible=false
          patient.aura.root.visible=false
          view.root.position.set(0,0,0)
          view.root.rotation.y=0
        }
        if(action==='Death'){
          const next=death+':'+effects
          if(mode!==next){
            clearLoss()
            view.sample('Stand',0)
            const style=death==='fire'?'char':death==='blast'?'explode':'collapse'
            motion=view.fall({subject:{id},deathType:death},0,style)
            if(effects)finish=new Remains(view.local,style==='char',motion.surface)
            mode=next
          }
          motion.update(seconds)
          finish?.update(seconds,1)
          return
        }
        if(motion)clearLoss()
        view.sample(action,seconds)
        const beam=action==='Spell'&&effects
        // Keep the original solo clip for inspecting the outlet.
        if(beam)view.local.localToWorld(aim.set(.34,1.23,field?1.35:2.06))
        view.link(beam?aim:null,0,seconds)
      },
      dispose(){clearLoss();patient?.dispose();view.dispose();root.removeFromParent()}
    }
  }
  dispose(){
    this.disposed=true
    this.patient?.asset.dispose()
    this.asset.dispose()
  }
}
