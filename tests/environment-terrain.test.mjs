import test from 'node:test'
import assert from 'node:assert/strict'
import {SnowField} from '../src/presentation/stage/environment/terrain/snow-state.ts'
import {D} from '../src/domain/shared.ts'
import {boundaryHeight} from '../src/presentation/stage/environment/terrain/surface.ts'
import {obstacleGeometry} from '../src/presentation/stage/environment/terrain/geometry.mjs'

const actor=(x,y=120)=>({id:1,kind:'firebat',team:0,hp:240,x,y,angle:0,moving:true})
function walk(field,hz=20){for(let i=0;i<=hz*2;i++)field.update(i/hz,.8,[actor(80+i/hz*80)]);return field}

test('formal shelf preserves every playable point and confines relief outside the simulation plane',()=>{
 for(let x=0;x<=2560;x+=64)for(let z=0;z<=1664;z+=64)assert.equal(boundaryHeight(x,z,2560,1664),0)
 assert.ok(boundaryHeight(500,-120,2560,1664)>30)
 assert.ok(boundaryHeight(500,1800,2560,1664)<-50)
})
test('basalt blocking geometry never invents collision outside public obstacle circles',()=>{
 const rock={x:300,y:400,r:80},g=obstacleGeometry([rock]),p=g.attributes.position
 for(let i=0;i<p.count;i++)assert.ok(Math.hypot(p.getX(i)-rock.x,p.getZ(i)-rock.y)<=rock.r+.001)
 assert.ok(g.attributes.normal.array.some(n=>n>.5))
 g.dispose()
})
test('visible snapshot movement creates distance-spaced paired footprints without mutating actors',()=>{
 const a=actor(80),copy=JSON.stringify(a),field=new SnowField(512,320)
 field.update(0,.8,[a]);assert.equal(JSON.stringify(a),copy)
 walk(field)
 assert.ok(field.marks.length>8)
 assert.ok(field.data.some((value,i)=>i%4===2&&value>20),'compressed grooves reach the render data')
 const coarse=walk(new SnowField(512,320),20),fine=walk(new SnowField(512,320),40)
 assert.equal(coarse.marks.length,fine.marks.length)
 for(let i=0;i<coarse.marks.length;i++){
  assert.ok(Math.abs(coarse.marks[i].x-fine.marks[i].x)<1e-7)
  assert.ok(Math.abs(coarse.marks[i].z-fine.marks[i].z)<1e-7)
 }
})
test('pause does not advance trails; zero snow preserves grooves, snow deposition fills them',()=>{
 const field=walk(new SnowField(512,320)),mass=field.deposition,count=field.marks.length,version=field.version
 assert.equal(field.update(2,.8,[actor(240)]),false)
 assert.equal(field.version,version);assert.equal(field.deposition,mass)
 for(let t=3;t<=25;t++)field.update(t,0,[])
 assert.equal(field.deposition,mass);assert.equal(field.marks.length,count)
 for(let t=26;t<=50;t++)field.update(t,1,[])
 assert.equal(field.marks.length,0)
})
test('teleports and rewind do not draw a line; new match discards view-only history',()=>{
 const field=new SnowField(512,320)
 field.update(0,1,[actor(80)]);field.update(.05,1,[actor(400)])
 assert.equal(field.marks.length,0)
 for(let i=2;i<15;i++)field.update(i*.05,1,[actor(400+i*.5)])
 field.update(0,1,[actor(80)]);assert.equal(field.marks.length,0);assert.equal(field.deposition,0)
 field.reset();assert.equal(field.marks.length,0)
})
test('boots compress the snow locally while the raised selection ring clears undisturbed snow',()=>{
 const field=new SnowField(512,320),e=actor(240,160)
 const undisturbed=new SnowField(512,320)
 undisturbed.update(0,1,[])
 field.update(0,1,[{...e,moving:false}])
 for(const side of [-1,1])assert.ok(field.heightAt(e.x,e.y+8*side)<.2,'both planted boots touch the ground')
 assert.equal(field.heightAt(e.x,e.y),undisturbed.heightAt(e.x,e.y),'snow between boots is intact')
 const r=D[e.kind].r*1.22,ring=field.selectionHeight(e.x,e.y,r)+.77
 for(let i=0;i<16;i++){
  const angle=i*Math.PI/8,x=e.x+Math.cos(angle)*r,y=e.y+Math.sin(angle)*r
  const top=field.heightAt(x,y)
  assert.equal(top,undisturbed.heightAt(x,y),'the selection radius does not carve a trench')
  assert.ok(ring>=top+.77,'ring clears the surface, including any snow berm')
 }
 assert.ok(field.heightAt(40,40)>2)
})

test('paired track beds rotate with the vehicle and do not stamp a disk',()=>{
 const e={...actor(240,160),kind:'ranger',moving:false}
 const field=new SnowField(512,320)
 field.update(0,1,[e])
 assert.ok(field.heightAt(240,160)>2)
 for(const side of [-1,1])assert.ok(field.heightAt(240,160+side*12)<.2)
 field.update(.2,1,[{...e,angle:Math.PI/2}])
 for(const side of [-1,1]){
  assert.ok(field.heightAt(240+side*12,160)<.2)
  assert.ok(field.heightAt(240,160+side*12)>2)
 }
})

test('the loading apron touches snow, while a cut foundation corner stays clear',()=>{
 const field=new SnowField(512,320)
 field.update(0,1,[{...actor(240,160),kind:'bay',moving:false}])
 assert.ok(field.heightAt(248,220)<.2)
 assert.ok(field.heightAt(300,208)>2)
 assert.ok(field.heightAt(320,160)>2)
})

test('a depth change while paused preserves the tracks and shifts no simulation time',()=>{
 const field=new SnowField(512,320,{rocks:[{x:256,y:160,r:46}],pads:[]})
 field.configure(1,0,1.5)
 walk(field)
 const oldMarks=field.marks.map(m=>({...m})),mass=field.deposition
 const pack=field.heightAt(316,160)
 assert.ok(pack>field.heightAt(196,160),'lee bank is deeper than the exposed side')
 field.configure(0,0,1.5)
 field.update(2,.8,[actor(240)])
 assert.equal(field.heightAt(316,160),0)
 field.configure(1.5,0,1.5)
 field.update(2,.8,[actor(240)])
 assert.ok(field.heightAt(316,160)>pack)
 assert.equal(field.deposition,mass)
 assert.deepEqual(field.marks,oldMarks)
})
