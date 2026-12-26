import test from 'node:test'
import assert from 'node:assert/strict'
import {SnowField} from '../src/presentation/stage/environment/terrain/snow-state.ts'

const pose=(x,extra={})=>({id:1,kind:'sc2_marine',x,y:96,hp:45,angle:0,moving:true,team:0,...extra})
const pixel=(field,x,z,c)=>field.data[4*(Math.round(z/field.cell)*field.columns+Math.round(x/field.cell))+c]
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' differs from '+b)

test('SC2 infantry uses the same loaded boots and stride as its native appearance',()=>{
  for(const kind of ['marine','firebat']){
    const walk=(kind,hz)=>{
      const field=new SnowField(256,192)
      for(let i=0;i<=hz;i++)field.update(i/hz,0,[pose(40+100*i/hz,{kind})])
      return field.marks
    }
    const classic=walk(kind,20),sc2=walk('sc2_'+kind,40)
    assert.equal(sc2.length,classic.length)
    assert.ok(sc2.length>=5)
    for(let i=0;i<sc2.length;i++){
      for(const key of ['x','z','c','s','width','length'])near(sc2[i][key],classic[i][key])
      if(i>0)assert.ok((sc2[i].z-96)*(sc2[i-1].z-96)<0)
    }
    if(kind==='marine'){
      near(sc2[1].x-sc2[0].x,21.5)
      near(sc2[0].width*2,5.88)
      near(Math.abs(sc2[0].z-96),4.45)
    }
  }
})

test('history uses foot yaw and lateral offset in the actor frame and skips the raised boot',()=>{
  const field=new SnowField(256,192)
  const raised={x:-10,z:0,width:14,length:18,cut:2,heel:4,toe:3}
  const planted={x:8,z:3,width:8,length:16,cut:2,yaw:.25,heel:0,toe:0}
  const move=x=>pose(x,{angle:Math.PI/2,soles:[raised,planted]})
  field.update(0,0,[move(40)])
  field.update(.15,0,[move(55)])
  assert.equal(field.marks.length,1)
  const [m]=field.marks
  near(m.x,40+21.5*.4+8)
  near(m.z,99)
  near(m.width,4)
  near(m.length,8)
  near(Math.atan2(m.s,m.c),Math.PI/2-.25)
  assert.ok(pixel(field,64,100,1)>0)
  assert.equal(pixel(field,44,96,1),0)
  field.update(.4,0,[])
  assert.ok(pixel(field,56,100,2)>0)
  assert.equal(pixel(field,40,96,2),0)
})

test('the lifted toe of a rolling boot leaves no full-depth impression',()=>{
  const field=new SnowField(256,192)
  const foot={x:0,z:0,width:8,length:24,cut:1,heel:0,toe:3}
  for(let i=0;i<=2;i++)field.update(i/20,0,[pose(40+i*5,{soles:[foot]})])
  assert.equal(field.marks.length,1)
  assert.ok(pixel(field,40,96,2)>70)
  assert.equal(pixel(field,56,96,2),0)
})

test('flight, burrow, a reaper crossing and an airborne pose break both contact channels',()=>{
  for(const raised of [{flying:true},{burrowed:true},{cliffJumpTicks:2},{soles:[]},
    {soles:[{x:0,z:0,width:9,length:12,cut:1,heel:3,toe:2}]}]){
    const field=new SnowField(192,192)
    field.update(0,0,[pose(40)])
    assert.ok(pixel(field,40,100,1)>0)
    for(let i=1;i<=3;i++){
      field.update(i/10,0,[pose(40+i*12,raised)])
      assert.equal(field.data.some((v,k)=>k%4===1&&v>0),false)
    }
    field.update(.4,0,[pose(88)])
    assert.equal(field.marks.length,0)
    field.update(.55,0,[pose(104)])
    assert.equal(field.marks.length,1)
    assert.equal(pixel(field,76,96,2),0)
  }
})

test('tank hull heading directs paired ruts, turret aim does not',()=>{
  const field=new SnowField(256,192)
  const tank=(x,angle)=>pose(x,{kind:'sc2_siege_tank',angle,hullAngle:0,moving:false})
  field.update(0,0,[tank(48,0)])
  field.update(.2,0,[tank(48,Math.PI/2)])
  assert.equal(field.marks.length,0)
  assert.ok(pixel(field,48,112,1)>0)
  assert.equal(pixel(field,48,96,1),0)
  for(let i=1;i<=20;i++)field.update(.2+i/10,0,[tank(48+8*i,Math.PI/2)])
  field.update(2.4,0,[])
  for(let x=48;x<=208;x+=field.cell){
    assert.ok(pixel(field,x,112,2)>0)
    assert.equal(pixel(field,x,112,2),pixel(field,x,80,2))
    assert.equal(pixel(field,x,96,2),0)
  }
})

test('a missing pose does not connect across a short gap in visibility',()=>{
  const field=new SnowField(256,192)
  field.update(0,0,[pose(32)])
  field.update(.15,0,[pose(48)])
  const marks=field.marks.slice()
  assert.equal(marks.length,1)
  field.update(.2,0,[])
  field.update(.45,0,[pose(94)])
  assert.deepEqual(field.marks,marks)
  assert.equal(pixel(field,68,100,2),0)
})

test('dry idle tiles keep their marks and skip raster work, including after actors leave',()=>{
  const field=new SnowField(192,192)
  for(let i=0;i<=10;i++)field.update(i/10,0,[pose(40+i*8)])
  const resting=pose(120,{moving:false})
  field.update(1.1,0,[resting])
  const version=field.version
  for(let i=1;i<=20;i++)assert.equal(field.update(1.1+i*.1,0,[{...resting}]),false)
  assert.equal(field.version,version)
  assert.ok(field.update(3.4,0,[]))
  const dry=field.data.slice(),count=field.marks.length
  assert.ok(count>0)
  assert.equal(field.update(20,0,[]),false)
  assert.deepEqual(field.data,dry)
  assert.equal(field.marks.length,count)
  field.configure(0)
  assert.ok(field.update(20,0,[]))
  assert.equal(field.heightAt(48,92),0)
  field.configure(1)
  assert.ok(field.update(20,0,[]))
  assert.deepEqual(field.data,dry)
  assert.ok(field.update(25,1,[]))
  assert.ok(field.data.some((v,i)=>i%4===2&&v<dry[i]))
  assert.ok(field.update(40,1,[]))
  assert.equal(field.marks.length,0)
  assert.ok(!field.data.some((v,i)=>i%4===2&&v>0))
})

test('dry tread history remains bounded, then rewinding clears old banks',()=>{
  const field=new SnowField(160,160)
  for(let i=0;i<130;i++){
    field.update(i*.25,0,[pose(i%2?100:48,{kind:'sc2_cyclone'})])
  }
  assert.ok(field.marks.length>3000&&field.marks.length<=3500)
  assert.ok(field.data.some((v,i)=>i%4===3&&v>0))
  field.update(0,0,[])
  assert.equal(field.marks.length,0)
  assert.ok(!field.data.some((v,i)=>i%4!==0&&v>0))
})

test('two-unit storm samples retain the same world-space SCV tracks without changing other fields',()=>{
  const precise=new SnowField(256,192,undefined,2)
  const standard=new SnowField(256,192)
  assert.equal(precise.cell,2)
  assert.equal(precise.columns,129)
  assert.equal(precise.rows,97)
  assert.equal(standard.cell,4)
  const soles=[-1,1].map(side=>({x:side*10,z:-1.2,width:6,length:16,cut:1.55,tread:true}))
  const scv=(x,angle=0)=>pose(x,{kind:'sc2_scv',soles,angle})
  for(const field of [precise,standard]){
    for(let i=0;i<=10;i++)field.update(i/10,0,[scv(48+8*i)])
    field.update(1.2,0,[scv(128,Math.PI/2)])
    field.update(1.4,0,[])
    assert.equal(field.update(50,0,[]),false)
    assert.equal(pixel(field,76,96,2),0)
  }
  assert.deepEqual(precise.marks,standard.marks)
  for(let x=48;x<108;x+=2){
    const left=pixel(precise,x,86,2),right=pixel(precise,x,106,2)
    assert.ok(left>150&&left===right)
  }
  assert.equal(pixel(precise,76,90,2),0)
  assert.ok(pixel(precise,76,90,3)>0)
})

test('animated transfers leave alternating prints and do not stamp the toe-off pose twice',()=>{
  const field=new SnowField(384,192,undefined,2)
  const foot=(side,raised)=>({gait:true,x:side*5,z:0,width:7,length:raised?1:10,cut:1,
    heel:raised?7:0,toe:.1})
  for(let i=0;i<18;i++){
    const support=Math.floor(i/5)%2
    const soles=[foot(-1,support===1),foot(1,support===0)]
    field.update(i*.05,0,[pose(32+4*i,{kind:'firebat',soles})])
  }
  assert.deepEqual(field.marks.map(m=>m.z),[101,91,101,91])
  assert.ok(field.marks.every(m=>m.length===5))
})

test('buried overlapping tracks and pitched boots match a fresh raster byte for byte',()=>{
  for(const cell of [2,4]){
    const field=new SnowField(256,192,undefined,cell)
    const soles=[-1,1].map(sign=>({x:sign*5,yaw:sign*.14,z:0,width:6,length:11,cut:1,heel:.19,toe:.96}))
    const idle=pose(142,{id:3,kind:'sc2_siege_tank_sieged',moving:false})
    for(let i=0;i<24;i++){
      const x=42+7*i
      field.update(i/10,0,[pose(x,{soles}),pose(244-x,{id:2,kind:'sc2_siege_tank',hullAngle:i*.14}),idle])
    }
    assert.ok(field.marks.some(m=>m.boot)&&field.marks.some(m=>!m.boot))
    for(const t of [5.5,8.5,11.5,14.5,21]){
      field.update(t,1,[idle])
      const reference=new SnowField(256,192,undefined,cell)
      // A field restored from a sleeping tile knows only the compact marks
      // and the amount deposited since they were made, never the cache.
      for(const mark of field.marks)reference.marks.push({...mark,mass:mark.mass-field.deposition})
      reference.update(t,1,[idle])
      assert.deepEqual(field.data,reference.data)
    }
    assert.equal(field.marks.length,0)
    field.reset()
    assert.equal(field.data.some(x=>x),false)
  }
})
