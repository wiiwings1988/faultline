import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {FirebatFactory} from '../models/firebat/index.mjs'
import {MarineFactory} from '../models/marine/index.mjs'
import {IndustrialFactory} from '../models/industrial/index.mjs'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {Casualty} from '../effects/casualty.mjs'
import {Impacts} from '../effects/impacts.mjs'
import {profiles,response} from '../effects/responses.mjs'
import {readSoles} from './foot-contacts.mjs'

const heading=e=>{
  if(e.kind==='ore') return e.id*1.725
  if(D[e.kind].building && e.kind!=='turret') return 0
  return Math.PI/2-e.angle
}

// Project each vertex independently. A circle spanning the lip of a ramp
// cannot be fitted by a single inclined plane.
function fitFootprint(mesh,base,heightAt) {
  const p=mesh.geometry.attributes.position,r=mesh.scale.x
  for(let i=0;i<p.count;i++) {
    const y=heightAt(base.x+p.getX(i)*r,base.z+p.getZ(i)*r)
    p.setY(i,(y-base.y)/r)
  }
  p.needsUpdate=true
  mesh.geometry.computeBoundingSphere()
}

export class ActorLayer {
  industrial=new IndustrialFactory()
  volume=new VolumeAsset()
  firebat=new FirebatFactory(this.volume)
  marine=new MarineFactory()
  infantry={firebat:this.firebat,marine:this.marine}
  actors=new Map()
  fallen=new Map()
  ventTail=0
  ring=new T.RingGeometry(.935,1,56).rotateX(-Math.PI/2)
  colors=[0x0c78df,0xe44429,0xf6c25e].map(color=>new T.MeshBasicMaterial({color}))
  constructor(scene,windAt,surfaceHeightAt) {
    this.scene=scene
    this.impacts=new Impacts(scene,surfaceHeightAt)
    this.windAt=(x,z)=>windAt?.(x,z,this.time)
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=64
    const ctx=canvas.getContext('2d')
    const shadow=ctx.createRadialGradient(32,32,4,32,32,32)
    shadow.addColorStop(0,'#0a1321b8')
    shadow.addColorStop(.62,'#0a132157')
    shadow.addColorStop(1,'#0a132100')
    ctx.fillStyle=shadow
    ctx.fillRect(0,0,64,64)
    this.contact=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2)
    this.shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false})
  }
  async load(){ await Promise.all(Object.values(this.infantry).map(factory=>factory.load())) }
  [Symbol.iterator]() { return this.actors.values() }
  add(e) {
    const factory=this.infantry[e.kind]??this.industrial
    const body=factory.create(e.kind,e.team)
    const relief=!!this.groundHeightAt
    const base=new T.Group()
    base.add(body.root)
    let shadow
    if(body.contactDecal!==false) {
      const steps=Math.ceil(D[e.kind].r/4)
      shadow=new T.Mesh(relief?new T.PlaneGeometry(2,2,steps,steps).rotateX(-Math.PI/2):this.contact,this.shade)
      shadow.scale.setScalar(D[e.kind].r*1.46)
      shadow.position.y=.48
      shadow.renderOrder=2
      base.add(shadow)
    }
    const ring=new T.Mesh(relief?this.ring.clone():this.ring,this.colors[e.team])
    ring.scale.setScalar(D[e.kind].r*1.22)
    ring.position.y=.77
    base.add(ring)
    this.scene.add(base)
    this.actors.set(e.id,{body,base,ring,shadow,e,relief,soles:readSoles(body.root,e.kind)})
  }
  place(a,x,z,yaw) {
    const p=a.base.position
    if(a.relief && (!a.placed || p.x!==x || p.z!==z)) {
      const sample=this.groundHeightAt
      p.set(x,sample(x,z),z)
      if(a.shadow) fitFootprint(a.shadow,p,sample)
      fitFootprint(a.ring,p,sample)
      a.placed=true
      // Sample across the chassis, rather than following every small stone.
      if(D[a.e.kind].speed) {
        const d=D[a.e.kind].r*.68
        a.dx=(sample(x+d,z)-sample(x-d,z))/(2*d)
        a.dz=(sample(x,z+d)-sample(x,z-d))/(2*d)
      }
    }
    if(!a.relief) p.set(x,0,z)
    const rotation=a.body.root.rotation
    if(a.dx===undefined) rotation.y=yaw
    else {
      const s=Math.sin(yaw),c=Math.cos(yaw)
      const tilt=v=>Math.atan(T.MathUtils.clamp(v,-.48,.48))
      rotation.set(-tilt(s*a.dx+c*a.dz),yaw,tilt(c*a.dx-s*a.dz),'YXZ')
    }
  }
  releaseFootprint(a) {
    if(!a.relief) return
    a.shadow?.geometry.dispose()
    a.ring.geometry.dispose()
  }
  remove(id) {
    const a=this.actors.get(id)
    this.releaseFootprint(a)
    a.body.dispose()
    a.base.removeFromParent()
    this.actors.delete(id)
  }
  // A GM sample only overrides the visible model's next explosive loss.
  // Never write a material override into actor rules, snapshots or factories.
  previewExplosion(ids,style) {
    for(const id of ids) {
      const actor=this.actors.get(id)
      if(actor) actor.preview??=style
    }
  }
  respond(events,time,playAt,ended=false) {
    // A lethal hit should read once, even if the worker returned several
    // steps or multiple attackers hit the same subject together.
    if(!events.length) return
    const lethal=new Set(),shown=new Set()
    for(const f of events) if(f.type==='blast' && f.subject) lethal.add(f.subject.id)
    for(const f of events) {
      if(!f.subject) continue
      const {id,kind}=f.subject
      const loss=f.type==='blast'
      if(shown.has(id) || (!loss && lethal.has(id))) continue
      shown.add(id)
      const {surface,height}=profiles[kind]
      const preview=loss && f.cause==='explosive' ? this.actors.get(id)?.preview : undefined
      const style=preview??response(surface,f.cause,loss)
      if(loss && style!=='rupture' && style!=='shatter') {
        this.fall(f,time,style,height)
      } else {
        // On the last tick the clock freezes. Show the dispersed fragments
        // immediately instead of stopping before any have been emitted.
        const birth=ended && loss ? time-.2 : time
        this.impacts.emit(style,f,D[kind].r,height,id,birth,this.groundHeightAt?.(f.x,f.y)??0)
        if(style!=='singe') playAt?.(loss?'blast':'hit',f)
      }
    }
  }
  fall(event,time,style,height) {
    const {id,kind}=event.subject
    if(this.fallen.has(id)) return
    // A newly revealed casualty can arrive between two snapshots.
    if(!this.actors.has(id)) this.add({id,kind,team:event.team})
    const a=this.actors.get(id)
    this.actors.delete(id)
    a.ring.removeFromParent()
    this.place(a,event.x,event.y,heading(event.subject))
    this.fallen.set(id,new Casualty(a,event,time,style,height,this.volume))
  }
  fire(id,time) {
    this.actors.get(id)?.body.fire?.(time)
  }
  sync(entities) {
    const alive=new Set(entities.map(e=>e.id))
    for (const id of this.actors.keys()) if (!alive.has(id)) this.remove(id)
    for (const e of entities) if (!this.actors.has(e.id)) this.add(e)
  }
  draw(entities,time,selection,playAt,ended=false) {
    this.animate(entities,time,selection,false)
    this.finish(time,playAt,ended)
  }
  animate(entities,time,selection,snow){
    this.time=time
    this.ventTail=0
    // Hide just the broad radial decal. Directional shadow casting and
    // receiving stay enabled on the actual bodies and the snow surface.
    this.shade.visible=!snow
    const poses=snow?entities.slice():entities
    for (let i=0;i<entities.length;i++) {
      const e=entities[i]
      const a=this.actors.get(e.id)
      a.e=e
      this.place(a,e.x,e.y,heading(e))
      a.body.root.scale.y=.075+.925*(e.build??1)
      a.ring.visible=selection.has(e.id)
      a.ring.position.y=.77
      a.body.update(e,time,this.windAt)
      if(snow&&a.soles)poses[i]={...e,soles:a.soles()}
      // One shared hiss follows the last surviving wisp across the squad.
      this.ventTail=Math.max(this.ventTail,a.body.ventTail??0)
    }
    return poses
  }
  finish(time,playAt,ended,selectionHeight){
    if(selectionHeight)for(const {ring,e,relief} of this.actors.values()){
      if(ring.visible&&!relief)ring.position.y=selectionHeight(e.x,e.y,ring.scale.x)+.77
    }
    // Remains never enter the live iterator used by picking and health bars.
    this.impacts.draw(time)
    for(const [id,loss] of this.fallen) {
      if(!loss.update(time,this.windAt,playAt,ended)) {
        this.releaseFootprint(loss.actor)
        loss.dispose()
        this.fallen.delete(id)
      } else this.ventTail=Math.max(this.ventTail,loss.actor.body.ventTail??0)
    }
  }
  // Select the projected volume, including tall roofs and visible torsos.
  pick(p, camera) {
    let closest, best=1.25
    for (const {e} of this.actors.values()) {
      const height=profiles[e.kind].height*(.075+.925*(e.build??1))
      const low=camera.project(e.x,e.y,2), high=camera.project(e.x,e.y,height*.8)
      const radius=Math.max(9,D[e.kind].r*camera.scale)
      const dy=Math.max(0,high.y-p.y,p.y-low.y)
      const d=Math.hypot((p.x-low.x)/radius,dy/(radius*.68))
      if (d<best) { closest=e; best=d }
    }
    return closest
  }
  reset(){
    for(const id of this.actors.keys()) this.remove(id)
    for(const loss of this.fallen.values()) {
      this.releaseFootprint(loss.actor)
      loss.dispose()
    }
    this.fallen.clear()
    this.impacts.reset()
    this.ventTail=0
  }
  dispose() {
    this.reset()
    this.industrial.dispose()
    for(const factory of Object.values(this.infantry))factory.dispose()
    this.volume.dispose()
    this.impacts.dispose()
    this.ring.dispose()
    this.contact.dispose()
    this.shade.map.dispose()
    this.shade.dispose()
    for (const m of this.colors) m.dispose()
  }
}
