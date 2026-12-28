import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {sc2ModelKeyForEntity} from '../src/units/sc2-terran.ts'
import {Sc2VfxRuntime} from '../src/presentation/sc2/vfx-runtime.mjs'
import {CrispCombatVfx} from '../src/presentation/effects/crisp-combat-vfx.mjs'
import {FLIGHT_LIGHTS} from '../src/presentation/effects/field-light-catalog.mjs'

function actor(kind, modelTag = 'sc2:' + sc2ModelKeyForEntity(kind,'sc2')) {
  return {e:{kind,id:12,hp:100},modelTag,base:new T.Group()}
}

async function field(t, {empty = false, withModel = false} = {}) {
  const offers = [], pulses = [], flashes = []
  const scene = new T.Scene()
  const pool = {
    offer(...args) { offers.push(args) },
    pulseFrame(...args) { pulses.push(args) },
    flash(...args) { flashes.push(args) },
  }
  const crisp = new CrispCombatVfx(scene, () => 0, pool)
  const model = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial())
  const vfx = new Sc2VfxRuntime({
    async loadModule() {
      const bitmap = {width:4,height:4,close(){}}
      return {textures:empty ? {} : {firestreak7:bitmap, lazerbeam1_blue1_blend7b:bitmap, lazerbolt1_blue_lines1:bitmap}}
    },
  }, withModel ? {getResolvedGltf:() => ({scene:model})} : null)
  t.after(() => {
    vfx.dispose()
    crisp.dispose()
    model.geometry.dispose()
    model.material.dispose()
  })
  vfx.setCrispVfx(crisp)
  await vfx.ensureLoaded()
  const start = new T.Vector3(10,40,8), end = new T.Vector3(170,40,8)
  const send = (shot, shooter) => vfx.emitFieldEvent(scene,shot,start,end,1,() => 0,shooter)
  const draw = (age, actorAt) => {
    offers.length = 0
    vfx.draw(1+age,actorAt)
    return offers.length
  }
  return {vfx,offers,pulses,flashes,send,draw}
}

const shot = event => ({type:'shot',shooterId:12,x:10,y:8,tx:170,ty:8,...event})

test('each configured SC flight routes to a real beam or travelling round with one stable light', async t => {
  const {vfx,offers,send,draw}=await field(t)
  vfx.setFlightLights(true)
  for (const [key,rule] of Object.entries(FLIGHT_LIGHTS)) {
    for (const kind of rule.keys) {
      const source=actor(kind)
      const beam=rule.template==='beam'
      const style=key.startsWith('shot.') ? key.slice(5) :
        beam ? (key==='ThermalLances' ? 'thermal_lance' : 'void_beam') : undefined
      const weaponEffect=key==='shot.plasma' ? 'PhaseDisruptors' : key.startsWith('shot.') ? undefined : key
      const f=shot({style,weaponEffect})
      assert.ok(send(f,source),key)
      assert.equal(draw(.064,()=>source),1,key)
      const [x,y,z,color,peak,radius,group,token]=offers[0]
      assert.equal(group,'combat')
      assert.equal(color,rule.color)
      assert.ok(peak>0&&radius>0)
      assert.equal(z,8)
      if(beam)assert.deepEqual([x,y],[90,40])
      else assert.ok(x>10&&x<90&&y>=40)
      assert.equal(draw(.079,()=>source),1,key)
      assert.equal(offers[0][7],token)
      assert.equal(draw(1,()=>source),0,key)
      vfx.reset()
    }
  }
})

test('02D follows the actual GLB arc without adding an ignition or an impact flash', async t => {
  const {vfx,draw,send,offers,flashes}=await field(t,{withModel:true})
  const source=actor('sc2_marauder','sc2:marauder:02d')
  const grenade=()=>shot({style:'grenade',weaponEffect:'PunisherGrenadesLaunchSet'})
  assert.ok(send(grenade(),source))
  assert.equal(draw(.1),0)
  vfx.reset()
  vfx.setFlightLights(true)
  assert.ok(send(grenade(),source))
  assert.equal(draw(0),0)
  assert.equal(draw(80/460),1)
  assert.ok(Math.abs(offers[0][0]-90)<1e-6)
  assert.equal(offers[0][1],54)
  assert.equal(flashes.length,0)
  assert.equal(draw(.5),0)
  assert.equal(flashes.length,1)
  assert.equal(draw(.7),0)
  assert.equal(flashes.length,1)
})

test('unmatched shooters, adjacent and replacement suits, wrong effects and unavailable visuals stay dark', async t => {
  const {vfx,draw,send}=await field(t)
  vfx.setFlightLights(true)
  const standard=actor('sc2_marauder')
  const grenade={style:'grenade',weaponEffect:'PunisherGrenadesLaunchSet'}
  for(const [f,source] of [
    [grenade,null],[grenade,actor('sc2_cyclone')],[grenade,actor('sc2_marauder','pending:marauder')],
    [grenade,actor('sc2_marauder','sc2:marauder:04a')],[grenade,actor('sc2_marauder','sc2:marauder:03')],
    [{...grenade,podAdjacency:true},standard],[{...grenade,podFlight:3},standard],
    [{...grenade,podSide:'right'},standard],[{...grenade,anvilSide:'left'},standard],
    [{...grenade,type:'ready'},standard],[{...grenade,shooterId:9},standard],
    [{style:'plasma',weaponEffect:'Other'},actor('sc2_immortal')],
    [{style:'missile'},actor('sc2_cyclone')],
    [{style:'thermal_lance',weaponEffect:'VoidRaySwarm'},actor('sc2_void_ray')],
  ]) {
    send(shot(f),source)
    assert.equal(draw(.05),0)
    vfx.reset()
  }
  const absent=await field(t,{empty:true})
  absent.vfx.setFlightLights(true)
  assert.equal(absent.send(shot(grenade),standard),false)
  assert.equal(absent.draw(.07),0)
})

test('point shots support native suits, duplicate events do not light twice and lost beam targets stay dark',async t=>{
  const {vfx,draw,send,offers}=await field(t)
  vfx.setFlightLights(true)
  for(const [kind,tag,style] of [['sc2_reaper','native:reaper','kd8'],['sc2_ghost','native:ghost','emp']]){
    const source=actor(kind,tag)
    source.e.flying=style==='kd8'
    source.e.target=22
    const f=shot({style})
    send(f,source);send(f,source)
    assert.equal(draw(.1,id=>id===12?source:null),1)
    assert.equal(offers[0][3],FLIGHT_LIGHTS['shot.'+style].color)
    vfx.setFlightLights(false)
    assert.equal(draw(.12),0)
    vfx.setFlightLights(true)
    assert.equal(draw(.14),0)
    vfx.reset()
  }
  const beam=actor('sc2_sentry')
  beam.e.target=22
  const event=shot({style:'void_beam',weaponEffect:'DisruptionBeam'})
  const actors=new Map([[12,beam],[22,{e:{id:22,hp:10}}]])
  const find=id=>actors.get(id)
  send(event,beam)
  assert.equal(draw(.02,find),1)
  actors.delete(22)
  assert.equal(draw(.05,find),0)
  actors.set(22,{e:{id:22,hp:10}})
  assert.equal(draw(.08,find),0)
  assert.equal(draw(1,find),0)
  send(shot({style:'void_beam'}),beam)
  assert.equal(draw(.04,find),0)
})

test('warp retains a single legacy lamp unless explicitly enabled with the match clock',async t=>{
  const {vfx,pulses,offers}=await field(t)
  vfx.pulseProtossWarpLight(1,2,3,32,0,1)
  vfx.setFlightLights(true)
  vfx.pulseProtossWarpLight(1,2,3,32)
  vfx.pulseProtossWarpLight(1,2,3,32,0,1)
  vfx.pulseProtossWarpLight(1,2,3,32,1,1)
  assert.equal(pulses.length,4)
  assert.equal(offers.length,0)
  assert.deepEqual(pulses[0],[1,2,3,0x24c6ff,3.2,85])
  assert.deepEqual(pulses[1],pulses[0])
  assert.equal(pulses[2][5],116)
  assert.ok(pulses[2][4]>3.2)
  assert.equal(pulses[3][4],pulses[2][4]*.55)
})
