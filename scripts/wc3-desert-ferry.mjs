// Desert Strife's starting plateaus are separated from the middle by cliffs.
// Use the same manual-clock input surface as wc3-map-walk. No direct orders
// to the simulation, inventory grants, camera-derived positions or teleports.
import assert from 'node:assert/strict'
import {HZ} from '../src/domain/shared.ts'

const dock={x:620,y:3330}
const middle={x:2210,y:2380}
const highland={x:920,y:3678}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

export async function desertFerry(page,scout,report,take,save,rules='warcraft'){
  assert.equal(scout.rules,rules)
  report.ferry=[]
  const state=async (ticks=0)=>page.evaluate(async({ticks,id})=>{
    const p=window.trainingProbe
    if(ticks)await p.step(ticks)
    const f=p.view().frame
    const actor=(e)=>e&&({id:e.id,kind:e.kind,x:e.x,y:e.y,order:e.order,hp:e.hp,
      cargoCount:e.cargoCount,passengers:e.passengers})
    const pilot=f.entities.find(e=>e.id===id)
    const ship=f.entities.find(e=>e.team===0&&e.kind==='wc3_nzep')
    const lab=f.entities.find(e=>e.kind==='wc3_ngad'&&e.x===504&&e.y===3312)
    const sale=pilot?.heroView?.actions.find(a=>a.id==='hero:buy:'+lab?.id+':wc3_nzep')
    return {tick:f.tick,money:f.money,gas:f.gas,lab:actor(lab),scout:actor(pilot),ship:actor(ship),
      sale:sale&&{id:sale.id,wait:sale.cd,disabled:sale.disabled},note:f.note}
  },{ticks,id:scout.id})

  const order=async (id,action,dest,hit)=>page.evaluate(({id,action,dest,hit})=>{
    const p=window.trainingProbe
    p.select([id])
    if(!p.view().selection.some(e=>e.id===id))throw Error('Ferry selection unavailable '+id)
    if(action){
      const find=()=>p.view().actions.find(a=>a.id===action)
      for(let i=0;i<4&&!find();i++){
        const more=p.view().actions.find(a=>a.id.startsWith('menu:hero:'))
        if(!more||!p.action(more.id))break
      }
      const card=find()
      if(!card || card.disabledReason || !p.action(action)){
        throw Error('Ferry order '+action+' '+(card?.disabledReason??'not available')+
          ' options '+p.view().actions.map(a=>a.id).join(','))
      }
    }
    if(dest)p.target(dest,hit,hit!==undefined,false)
  },{id,action,dest,hit})

  const record=async (id,s,at)=>{
    report.ferry.push({id,...s})
    console.log('ferry',id,s.tick,s.scout?.id,s.ship?.id,'passengers',s.ship?.cargoCount,'wait',s.sale?.wait)
    await save()
    if(at){
      await page.evaluate(({x,y})=>window.trainingProbe.focus({x,y}),at)
      await take('ferry-'+id)
    }
  }

  const move=async (who,goal,s,radius)=>{
    assert.ok(s[who],who+' missing before move')
    await order(s[who].id,'move',goal)
    const origin=s[who]
    for(let i=0;i<26;i++){
      const previous=s[who]
      const elapsed=Math.min(42,Math.max(4,Math.ceil(distance(previous,goal)/5)))
      s=await state(elapsed)
      assert.ok(s[who]&&s[who].id===origin.id,who+' lost on route')
      assert.ok(s[who].hp>0)
      if(who==='ship' && origin.cargoCount){
        assert.equal(s.scout,undefined,'passenger left the ship during flight')
        assert.equal(s.ship.cargoCount,1)
      }
      await page.evaluate(({x,y})=>window.trainingProbe.focus({x,y}),s[who])
      if(distance(s[who],goal)<=radius)return s
    }
    throw Error('Ferry could not reach '+JSON.stringify({who,goal,s}))
  }

  let s=await move('scout',dock,await state(),22)
  await order(scout.id,'hold')
  s=await state(2)
  assert.ok(s.lab && s.sale,'no offer at home Goblin Laboratory')
  assert.ok(s.sale.wait>0 && s.sale.disabled,'stock available before opening')
  await record('waiting',s,s.lab)
  // Wait for the real stock countdown in bounded chunks. Leave the wisp on
  // Hold so idle-worker auto-harvest cannot take it away from the vendor.
  const openedBy=s.tick+HZ*(s.sale.wait+1)
  while(s.sale?.wait>0 && s.tick<openedBy){
    const before=s.tick
    s=await state(Math.min(25*HZ,s.sale.wait*HZ))
    assert.ok(s.tick>before,'match stopped before laboratory opened')
  }
  assert.ok(s.sale&&!s.sale.disabled && s.sale.wait===0,JSON.stringify(s))
  await record('in-stock',s,s.lab)
  await order(scout.id,'ability:'+s.sale.id)
  s=await state(2)
  assert.ok(s.ship&&s.ship.cargoCount===0,'failed to purchase Zeppelin '+JSON.stringify(s))
  const shipId=s.ship.id
  assert.ok(s.sale?.wait>0,'stock must deplete after purchase')
  await record('purchase',s,s.ship)

  async function traverse(direction,destination){
    let now=await state()
    assert.equal(now.ship?.id,shipId)
    assert.ok(now.scout,'missing scout at pickup')
    await order(scout.id,'hold')
    now=await move('ship',{x:now.scout.x,y:now.scout.y},now,36)
    await order(scout.id,null,{x:now.ship.x,y:now.ship.y},shipId)
    for(let n=0;n<20&&!now.ship.cargoCount;n++)now=await state(6)
    assert.equal(now.scout,undefined,'scout remained on ground')
    assert.equal(now.ship.cargoCount,1)
    assert.deepEqual(now.ship.passengers,['wc3_ewsp'])
    await record(direction+'-board',now,now.ship)
    now=await move('ship',destination,now,38)
    await record(direction+'-air',now,now.ship)
    await order(shipId,'ability:unload_all')
    now=await state(2)
    assert.equal(now.ship?.cargoCount,0)
    assert.equal(now.scout?.id,scout.id)
    assert.ok(distance(now.scout,destination)<125,'unloaded away from destination')
    await record(direction+'-land',now,now.scout)
    return now.scout
  }
  return {landed:await traverse('outbound',middle),returnHome:()=>traverse('homebound',highland)}
}
