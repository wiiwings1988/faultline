import test from 'node:test'
import assert from 'node:assert/strict'
import {StormSnow} from '../src/presentation/stage/environment/storm/ground-snow.mjs'
import {withTerrainImages} from './terrain-images.mjs'
const [{permanentBed},{surfaceIds}]=await withTerrainImages(()=>Promise.all([
  import('../src/presentation/stage/environment/terrain/snow-bed.mjs'),
  import('../src/presentation/stage/environment/atlas-materials.mjs'),
]))

const view=(x,y,w=1060,h=780)=>({center:{x,y},bounds:()=>({x:x-w/2,y:y-h/2,w,h})})
const soles=[-1,1].map(side=>({tread:true,x:side*10,z:0,width:6,length:16,cut:1,heel:0,toe:0}))
const scv=(x,y,angle=0)=>({id:1,kind:'sc2_scv',team:0,hp:45,x,y,angle,moving:true,soles})

// Sample as the terrain program does, in world coordinates. The pressure
// texture stores history, live contact and the displaced bank in RGB.
function pressure(snow,x,z,channel=0){
  const area=snow.area.value,{width,height,data}=snow.uniform.value.image
  const i=Math.round((x-area.x)*width/area.z),j=Math.round((z-area.y)*height/area.w)
  assert.ok(i>=0&&i<width&&j>=0&&j<height,'coordinate outside the visible snow window')
  return data[4*(j*width+i)+channel]
}
function bed(strip){
  const width=8,height=8,sampled=new Uint8Array(width*4*height*4)
  for(let j=0;j<height*4;j++){
    sampled.fill(surfaceIds.indexOf(strip(j)),j*width*4,(j+1)*width*4)
  }
  return permanentBed('glacier',{width,height,sampled})
}
function drive(snow,mask,camera,vertical=false){
  for(let i=0;i<=16;i++){
    const x=192+8*i
    const vehicle=vertical?scv(256,x,Math.PI/2):scv(x,256)
    snow.update(i/10,0,[vehicle],camera,mask)
  }
}

test('permanent cover follows authored G26 cells or dry ground in a manual glacier',()=>{
  const mask=bed(j=>['G01-01','G26-01','G26-02','G25-01'][j%4])
  assert.equal(mask(0,15.99),false)
  assert.equal(mask(0,16),true)
  assert.equal(mask(511,47.99),true)
  assert.equal(mask(511,48),false)
  assert.equal(mask(512,16),false)
  assert.equal(mask(1,-1),false)
  assert.equal(bed(()=>'G25-01'),null)
  assert.equal(permanentBed('desert',null),null)
  const manual=permanentBed('glacier',null,{fieldAt:(x,z)=>({flooded:z>=128})})
  assert.equal(manual(20,90),true)
  assert.equal(manual(20,128),false)
})

test('twin tracks cross both tile seams at two-unit resolution, with intact central snow',()=>{
  for(const vertical of [false,true]){
    const snow=new StormSnow({width:512,height:512})
    drive(snow,null,undefined,vertical)
    const {width,height}=snow.uniform.value.image
    assert.deepEqual([width,height],[256,256])
    const pixel=(along,d,c)=>vertical?pressure(snow,256+d,along,c):pressure(snow,along,256+d,c)
    assert.ok(pixel(320,-10,1)>180&&pixel(320,10,1)>180)
    snow.update(1.8,0,[],undefined,null)
    for(let x=192;x<=320;x+=2){
      const left=pixel(x,-10,0)
      assert.ok(left>160,'broken track at '+x)
      assert.equal(pixel(x,10,0),left)
      assert.equal(pixel(x,0,0),0)
      assert.equal(pixel(x,-10,1),0)
    }
    assert.ok(pixel(256,14,2)>0)
    assert.equal(pixel(256,14,0),0)
    snow.dispose()
  }
})

test('a one-cell snow ribbon under a single tread survives the broad-phase filter',()=>{
  const snow=new StormSnow({width:512,height:512})
  const mask=bed(j=>j===15?'G26-02':'G25-01')
  drive(snow,mask)
  snow.update(2,0,[],undefined,mask)
  assert.ok(pressure(snow,256,246)>160)
  assert.equal(pressure(snow,256,266),0)
  assert.equal(pressure(snow,256,256),0)
  snow.dispose()
})

test('changing the snow mask while paused clears old cuts and cannot resurrect tracks on bare ground',()=>{
  const snow=new StormSnow({width:512,height:512})
  const north=bed(j=>j<=15?'G26-01':'G01-01')
  const south=bed(j=>j>15?'G26-02':'G01-01')
  drive(snow,north)
  snow.update(2,0,[],undefined,north)
  assert.ok(pressure(snow,256,246)>0)
  assert.equal(pressure(snow,256,266),0)
  const count=snow.state.marks.length
  snow.update(2,1,[],undefined)
  assert.equal(snow.state.marks.length,count)
  assert.equal(pressure(snow,256,266),0)
  snow.update(2,0,[],undefined,south)
  assert.equal(snow.state.marks.length,0)
  assert.equal(pressure(snow,256,246),0)
  snow.update(3,0,[],undefined,north)
  assert.equal(pressure(snow,256,246),0)
  snow.dispose()
})

test('removing a stationary contact before the idle cadence clears the last live texel',()=>{
  const snow=new StormSnow({width:512,height:512})
  snow.update(0,0,[{...scv(112,128),moving:false}])
  assert.ok(pressure(snow,112,138,1)>180)
  snow.update(.05,0,[])
  snow.update(.15,0,[])
  assert.equal(pressure(snow,112,138,1),0)
  assert.equal(snow.tiles.size,0)
  snow.dispose()
})

test('airborne, hidden and neutral objects allocate no footprint tiles',()=>{
  const snow=new StormSnow({width:512,height:512})
  const poses=[{flying:true},{burrowed:true},{cliffJumpTicks:4},{soles:[]},{hp:0},{team:2}]
  for(let i=0;i<4;i++){
    snow.update(i/10,0,poses.map((p,k)=>({...scv(200+10*i,128),...p,id:k})))
  }
  assert.equal(snow.tiles.size,0)
  assert.equal(snow.state.marks.length,0)
  assert.ok(!snow.uniform.value.image.data.some(v=>v))
  snow.dispose()
})

test('a paused mask change prunes sleeping marks using world coordinates even at a partial edge tile',()=>{
  const snow=new StormSnow({width:4160,height:512})
  const left=view(576,256),right=view(3600,256)
  const iceCap=(x,z)=>x>=4096&&z<256
  for(let i=0;i<=10;i++)snow.update(i/10,0,[scv(4056+i*8,256)],right)
  snow.update(1.2,0,[],right)
  assert.equal(snow.area.value.x,2112)
  for(const x of [4080,4120])for(const z of [246,266])assert.ok(pressure(snow,x,z)>0)
  snow.update(1.2,0,[],left)
  snow.update(1.2,0,[],left,iceCap)
  snow.update(1.2,0,[],right,iceCap)
  assert.ok(pressure(snow,4120,246)>0)
  assert.equal(pressure(snow,4120,266),0)
  assert.equal(pressure(snow,4080,246),0)
  snow.update(1.2,0,[],right)
  assert.ok(pressure(snow,4120,246)>0)
  assert.equal(pressure(snow,4120,266),0)
  snow.dispose()
})

test('large maps page dry imprints out and back without ghosts, including a paused overview',()=>{
  const snow=new StormSnow({width:16384,height:8192})
  const home=view(900,800),away=view(15484,7392)
  drive(snow,undefined,home)
  snow.update(2,0,[],home)
  const texture=snow.uniform.value,version=texture.version
  const p=pressure(snow,256,246)
  assert.ok(p>160)
  const count=snow.state.marks.length
  snow.update(52,0,[],home)
  assert.equal(texture.version,version,'no repeat upload for dry idle history')
  snow.update(52,1,[],away)
  assert.deepEqual(snow.area.value.toArray(),[14336,6144,2048,2048])
  assert.equal(snow.uniform.value,texture)
  assert.equal(pressure(snow,14336+256,6144+246),0)
  assert.ok(snow.tiles.size>0)
  for(const tile of snow.tiles.values()){
    assert.ok(tile.sleeping?.length>0)
    assert.equal(tile.field,null)
  }
  snow.update(68,0,[],away)
  snow.update(68,1,[],view(8192,4096,17000,9000))
  assert.equal(snow.uniform.value.image.width,2048)
  assert.equal(snow.uniform.value.image.height,2048)
  assert.deepEqual(snow.area.value.toArray(),[0,0,16384,8192])
  assert.ok(pressure(snow,256,244)>0)
  snow.update(68,1,[],home)
  assert.equal(pressure(snow,256,246),p)
  assert.equal(snow.state.marks.length,count)
  snow.dispose()
})

test('sleeping marks fill at the same precipitation flux as visible ones, and a rewind clears both',()=>{
  const active=new StormSnow({width:8192,height:512})
  const remote=new StormSnow({width:8192,height:512})
  const home=view(800,256),away=view(7392,256)
  for(const [snow,cam] of [[active,home],[remote,away]]){
    drive(snow,undefined,home)
    snow.update(2,0,[],cam)
    snow.update(6,.81,[],cam)
    snow.update(7,0,[],cam)
    snow.update(9,1,[],home)
  }
  const p=pressure(remote,256,246)
  assert.ok(p>0&&p<200)
  assert.equal(p,pressure(active,256,246))
  remote.update(10,0,[],away)
  remote.update(35,1,[],away)
  assert.equal(remote.tiles.size,0)
  remote.update(35,1,[],home)
  assert.equal(pressure(remote,256,246),0)
  active.update(10,0,[],away)
  active.update(0,0,[],home)
  assert.equal(active.tiles.size,0)
  assert.equal(active.state.marks.length,0)
  assert.equal(pressure(active,256,246),0)
  remote.reset()
  assert.equal(remote.uniform.value.image.width,1)
  active.dispose()
  remote.dispose()
})
