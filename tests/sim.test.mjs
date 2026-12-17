// Run on Node 24 without a browser, renderer, storage or GPU.
import assert from 'node:assert/strict'
import { Sim } from '../src/domain/sim.ts'
import { HZ, D, homes, rocks } from '../src/domain/shared.ts'

const owned = (f,k) => f.entities.filter(e => e.team===0 && (!k||e.kind===k))
const first = (f,k) => owned(f,k)[0]
const army = f => owned(f).filter(e => D[e.kind].pop===2).map(e=>e.id)
function run(sim,seconds) {
  for(let i=0;i<seconds*HZ && sim.winner===null;i++) sim.step()
  return sim.frame()
}
function issue(sim,e,action,params={}){
  sim.command({action,ids:[e.id],...params})
}

{
  const s=new Sim(), f=s.frame()
  assert.equal(f.pop,11);assert.equal(f.cap,22)
  assert.equal(f.money,240);assert.equal(f.tick,0)
  assert.equal(army(f).length,3)
  assert.equal(owned(f,'worker').length,5)
  assert(!f.entities.some(e=>e.team===1),'unscouted enemy must be hidden')
  issue(s,first(f,'bay'),'train',{kind:'ranger'})
  assert.match(s.frame().note,/供能塔/)
  issue(s,first(f,'bay'),'train',{kind:'striker'})
  assert.equal(s.frame().pop,13)
  issue(s,first(f,'bay'),'cancel')
  assert.equal(s.frame().money,240)
  issue(s,first(f,'worker'),'build',{kind:'relay',...homes[0]})
  assert.equal(s.frame().money,240,'building cannot overlap HQ')
  issue(s,first(f,'worker'),'build',{kind:'relay',x:540,y:1310})
  let site=first(s.frame(),'relay')
  assert.equal(site.build,0)
  issue(s,site,'cancel')
  assert.equal(s.frame().money,240)
  issue(s,first(f,'worker'),'build',{kind:'relay',x:540,y:1310})
  const g=run(s,16)
  assert.equal(g.cap,38)
  assert.equal(first(g,'relay').build,1)
  assert(g.money>240,'workers mined and returned cargo')
  assert(owned(g,'worker').every(w=>w.order==='harvest'))
  issue(s,first(g,'bay'),'rally',{x:660,y:1270})
  issue(s,first(g,'bay'),'train',{kind:'ranger'})
  const h=run(s,17)
  assert.equal(h.pop,13)
  assert.equal(owned(h,'ranger').length,2)
  assert(owned(h,'ranger').some(e=>Math.hypot(e.x-660,e.y-1270)<20),'trained unit reached rally point')
}

{
  const s=new Sim(), f=s.frame()
  s.command({ids:army(f),action:'move',x:980,y:805}) // cliff center
  const g=run(s,14)
  const troops=owned(g).filter(e=>army(f).includes(e.id))
  for(const u of troops){
    assert(rocks.every(r=>Math.hypot(u.x-r.x,u.y-r.y)>=r.r+15.99))
    assert.equal(u.order,'idle','move onto cliff must terminate on nearby ground')
    assert(Math.hypot(u.x-980,u.y-805)<160)
  }
  s.command({ids:army(f),action:'move',x:1400,y:660})
  run(s,1)
  s.command({ids:army(f),action:'move',x:670,y:865})
  s.command({ids:army(f),action:'move',x:605,y:1235,append:true})
  const h=run(s,20)
  for(const u of owned(h).filter(e=>army(f).includes(e.id))){
    assert(Math.hypot(u.x-605,u.y-1235)<64,'replaced order cannot resume after the queued move')
  }
}

{
  // Regression: several units used to face one another forever at the same
  // path corner. Give them a single destination occupied by a mineral field.
  const s=new Sim()
  for(let i=0;i<20;i++){
    s.add(i%2?'striker':'ranger',0,{x:425+40*(i%5),y:1190+50*Math.floor(i/5)})
  }
  s.refresh()
  const group=army(s.frame())
  assert.equal(group.length,23)
  s.command({ids:group,action:'move',x:1280,y:832})
  const f=run(s,35)
  for(const u of owned(f).filter(e=>group.includes(e.id))){
    assert.equal(u.order,'idle')
    assert(Math.hypot(u.x-1280,u.y-832)<235,'formation crossed the bottleneck')
  }
}

{
  const s=new Sim(), f=s.frame()
  const builds=[['turret',659,1280],['bay',842,1260],['hq',530,1410]]
  for(const [kind,x,y] of builds){
    issue(s,first(s.frame(),'worker'),'build',{kind,x,y})
    const g=run(s,28)
    assert(g.entities.some(e=>e.team===0&&e.kind===kind&&e.x===x&&e.build===1),kind+' construction')
  }
  assert.equal(owned(s.frame(),'hq').length,2)
  assert.equal(s.frame().cap,f.cap*2)
}
{
  const idle = new Sim()
  const g=run(idle,210)
  assert.equal(g.winner,1,'computer should win against an idle player')
  idle.step()
  assert.equal(idle.frame().tick,g.tick,'finished matches are frozen')
  console.log('Idle loss:',g.tick/HZ,'seconds')
}
function play(){
  const s=new Sim(), trace=[]
  for(let t=0;t<300&&s.winner===null;t++){
    const f=s.frame(), b=first(f,'bay'), h=first(f,'hq'), w=first(f,'worker')
    if(t%50===0&&t<=150&&w)issue(s,w,'build',{kind:'relay',x:460+t*2,y:1360})
    if(h&&t<60&&owned(f,'worker').length<9&&!h.queue.length)issue(s,h,'train',{kind:'worker'})
    if(b&&!b.queue.length)issue(s,b,'train',{kind:army(f).length%2?'striker':'ranger'})
    if(t%60===10&&t>=70)s.command({ids:army(f),action:'advance',...homes[1]})
    const g=run(s,1)
    if(t%5===0||g.winner!==null)trace.push(g)
  }
  assert.equal(s.winner,0,'training, expanding supply and attacking should win')
  return trace
}
const trace=play()
assert.deepEqual(play(),trace,'identical commands must reproduce the same match')
console.log('Scripted victory:',trace.at(-1).tick/HZ,'seconds. All simulation checks passed.')
