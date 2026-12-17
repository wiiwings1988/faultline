import * as T from 'three'
import {IMPACT} from '../../src/presentation/models/firebat/collapse.mjs'
import {ActorLayer} from '../../src/presentation/stage/actors.mjs'

const ok=(condition,message)=>{if(!condition) throw Error(message)}
const skin=unit=>unit.root.children[0].children[0]

export async function checkFall() {
  const scene=new T.Scene()
  const layer=new ActorLayer(scene,()=>({x:1,z:0,gust:.65}))
  await layer.load()
  const other={kind:'firebat',id:42,team:0,x:823,y:680,angle:0,firebat:{mode:'idle',heat:0,timer:0}}
  layer.sync([other])
  const survivor=skin(layer.actors.get(other.id).body)
  const original=survivor.material
  for(const [id,mode] of ['push','vent','basic','idle'].entries()) {
    const subject={id,kind:'firebat',angle:0}
    const event={type:'blast',x:620,y:680,team:0,subject,cause:'impact'}
    const e={...other,...subject,x:event.x,firebat:{mode,timer:1,heat:.8,yaw:0}}
    const calls=[],selection=new Set([id])
    const step=age=>layer.draw([other],2+age,selection,name=>calls.push(name))
    layer.sync([other,e])
    layer.draw([other,e],1.95,selection)
    const unit=layer.actors.get(id).body, body=skin(unit)
    const mesh=name=>unit.root.getObjectByName(name)
    const helmet=body.skeleton.getBoneByName('Helmet')
    const height=helmet.matrixWorld.elements[13]
    layer.respond([{...event,type:'hit'},event],2,name=>calls.push(name))
    layer.sync([other])
    ok(!layer.actors.has(id) && layer.fallen.has(id),'confirmed loss did not transfer')
    ok(body.material!==original && body.geometry===survivor.geometry,'isolated wreck material')
    step(mode==='basic' ? .43 : 0)
    ok(!mesh('Plume_L').visible&&!mesh('Plume_R').visible,'dead suit still emitting')
    if(mode==='push') ok(mesh('Embers_R')?.visible,'missing detached flame')
    if(mode==='vent') ok(unit.ventTail>0,'lost existing vent smoke')
    if(mode==='basic') ok(!mesh('Embers_L')?.visible,'late frame restarted flame')
    step(.48)
    const pose=helmet.matrixWorld.clone()
    step(.48)
    ok(helmet.matrixWorld.equals(pose) && calls.join()==='firebatFail','pause replayed loss')
    step(IMPACT+.02)
    step(IMPACT+.02)
    ok(calls.join()==='firebatFail,firebatFall','landing cue timing')
    step(1.2)
    ok(helmet.matrixWorld.elements[13]<height-.65,'armour did not collapse')
    ok(!mesh('Embers_R')?.visible && !unit.ventTail,'lingering exhaust')
    step(3)
    ok(body.material.opacity>0 && body.material.opacity<1 && original.opacity===1,'independent fade')
    step(4)
    ok(!layer.fallen.size && !unit.root.parent,'wreck not released')
    ok(survivor.material===original,'surviving suit changed')
  }
  layer.sync([])
  ok(!layer.fallen.size,'lost vision created a casualty')
  // The lethal frame itself must already be charcoal, with no blast or
  // second ignition. Cover both articulated and industrial materials.
  for(const kind of ['firebat','striker','worker']) {
    const subject={id:51,kind,angle:0}
    const event={type:'blast',subject,team:1,x:525,y:430,cause:'fire'}
    const cues=[]
    layer.respond([event],12)
    layer.draw([],12,new Set(),name=>cues.push(name))
    const loss=layer.fallen.get(subject.id)
    ok(loss.finish.state.value.z===1 && loss.finish.state.value.x===0,'delayed carbonisation')
    ok(loss.finish.bindings.length>0 && loss.opacity===1,'no model left at the fatal tick')
    ok(!loss.burst.sparks && loss.burst.smoke.material.uniforms.ignition.value===0,'secondary ignition')
    ok(cues.includes('burnout')&&!cues.includes('blast'),'charred death played blast')
    layer.draw([],16,new Set())
    ok(loss.opacity===1,'charred silhouette vanished early')
    layer.reset()
    ok(layer.fallen.size===0 && !loss.actor.base.parent,'reset kept remains')
  }
  layer.dispose()
  return {modes:4,impact:IMPACT,charred:3}
}
