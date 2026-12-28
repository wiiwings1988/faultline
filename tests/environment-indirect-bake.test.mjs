import assert from 'node:assert/strict'
import test from 'node:test'
import {bakeIndirect} from '../src/presentation/stage/environment/indirect-bake.mjs'

const grey = [.4,.4,.4]
const black = [0,0,0]
const base = {
  width:624, height:624, step:16,
  heightAt:() => 0,
  surfaceAt:() => grey,
}
const bake = options => bakeIndirect({...base,...options})
const texel = (m,x,z) => {
  const i = 4*(z*m.cols+x)
  return Array.from(m.data.subarray(i,i+4))
}
const rising = (m,x=19,z=19) => texel({data:m.upward,cols:m.cols},x,z)

test('rectangular grids use true cell centres, row-major +Z, and linear RGB', async () => {
  const samples = []
  const m = await bake({
    width:46, height:21,
    heightAt:(x,z) => x+2*z,
    surfaceAt:(x,z) => { samples.push([x,z]); return [.5, 1.4, -.2] },
  })
  assert.deepEqual([m.cols,m.rows], [3,2])
  assert.ok(m.data instanceof Uint8Array && m.data.length === 24)
  assert.ok(m.upward instanceof Uint8Array && m.upward.length === 24)
  assert.ok(m.heights instanceof Float32Array && m.heights.length === 6)
  assert.ok(m.albedo instanceof Uint8Array && m.albedo.length === 18)
  for (let j=0; j<2; j++) for (let i=0; i<3; i++) {
    const index = j*3+i
    const x = (i+.5)*46/3, z = (j+.5)*21/2
    assert.ok(Math.abs(samples[index][0]-x)<1e-6 && samples[index][1]===z)
    assert.ok(Math.abs(m.heights[index]-x-2*z)<1e-5)
    assert.deepEqual([...m.albedo.subarray(index*3,index*3+3)], [128,255,0])
    assert.equal(rising(m,i,j)[3],Math.round((x+2*z+64)*255/320))
  }
})

test('an upright receiver picks up ground colour without leaking its own roof or changing ground height', async () => {
  const floor = {heightAt:()=>16,surfaceAt:()=>[.6,.2,0],sunDirection:[0,1,0]}
  const open = await bake(floor)
  const tower = await bake({...floor,obstacles:[{x:312,z:312,height:145,radius:5,color:[0,0,1]}]})
  assert.deepEqual(texel(open,19,19),[0,0,0,255])
  const [r,g,b,height] = rising(tower)
  assert.ok(r>0 && g>0 && Math.abs(r/g-3)<.1)
  assert.equal(b,0)
  assert.equal(height,Math.round((16+64)/320*255))
  assert.equal(tower.heights[19*tower.cols+19],161)
  assert.equal(height,rising(open)[3])
  assert.ok(rising(open)[0]>rising(await bake({...floor,sunDirection:[0,-1,0]}))[0]*4)
})

test('upward transfer fades with distance, responds to local ledges and stops at a high wall', async () => {
  const options = {surfaceAt:x=>x>=352?[.9,0,0]:black,sunDirection:[0,1,0]}
  const barrier = h=>bake({...options,heightAt:x=>x>=336&&x<352?h:0})
  const open = await barrier(0), ledge = await barrier(15), wall = await barrier(80)
  assert.ok(rising(open)[0]>rising(open,18)[0])
  assert.ok(rising(ledge)[0]>0 && rising(ledge)[0]<rising(open)[0])
  assert.deepEqual(rising(wall).slice(0,3),black)
  assert.ok(rising(wall,23)[0]>0)
  const lower = await bake({...options,heightAt:x=>x>=352?-32:0})
  assert.ok(rising(lower)[0]>0 && rising(lower)[0]<rising(open)[0])
})

test('a scarp casting a sun shadow reduces the return from the ground below it',async()=>{
  const side = x=>bake({
    heightAt:u=>u>=336&&u<352?68:0,surfaceAt:u=>u<320?[.8,.2,0]:black,sunDirection:[x,.65,0],
  })
  const lit = await side(-1), shade = await side(1)
  assert.ok(rising(lit)[0]>2*rising(shade)[0])
  assert.equal(rising(lit)[3],rising(shade)[3])
  assert.equal(texel(lit,19,19)[3],texel(shade,19,19)[3])
})

test('open ground and tilted planes do not illuminate or occlude themselves', async () => {
  for (const heightAt of [() => -32, (x,z) => .50*x-.31*z]) {
    const m = await bake({heightAt})
    for (let z=0; z<m.rows; z++) for (let x=0; x<m.cols; x++) {
      assert.deepEqual(texel(m,x,z), [0,0,0,255])
    }
  }
})

test('scarp irradiance follows the donor colour and sun direction, not the receiver', async () => {
  const wall = {
    heightAt:x => x>=320 ? 48 : 0,
    surfaceAt:x => x>=320 ? [.55,.16,.09] : [0,0,1],
  }
  const day = await bake({...wall,sunDirection:[-1,1,0]})
  const shade = await bake({...wall,sunDirection:[1,1,0]})
  const near = texel(day,19,19), far = texel(day,15,19), backlit = texel(shade,19,19)
  assert.ok(near[0]>3*near[1] && near[1]>near[2])
  assert.ok(near[0]>far[0] && near[3]<far[3])
  assert.equal(backlit[3],near[3])
  assert.ok(backlit[0]>0 && near[0]>backlit[0]*2)
  assert.deepEqual(texel(day,0,19), [0,0,0,255])
  const eclipsed = await bake({
    ...wall, sunDirection:[-1,1,0],
    obstacles:[{x:264,z:312,radius:15,height:140,color:black}],
  })
  assert.ok(texel(eclipsed,19,19)[0]<near[0]*.75)
})

test('overlapping static props use the tallest roof, cast shade and return coloured light', async () => {
  const low = {x:328,z:312,radius:4,height:18,color:[1,0,0]}
  const high = {...low,height:56,color:[0,.1,1]}
  const m = await bake({heightAt:()=>7,obstacles:[low,high]})
  const i = 19*m.cols+20
  assert.equal(m.heights[i],63)
  assert.deepEqual([...m.albedo.subarray(i*3,i*3+3)], [0,26,255])
  const near = texel(m,19,19)
  assert.ok(near[2]>near[1] && near[2]>0 && near[3]<255)
  assert.equal(near[0],0)
  assert.deepEqual(await bake({heightAt:()=>7,obstacles:[high,low]}), m)
})

test('light from a hidden upper terrace reaches the floor only via a reflecting intermediate ledge', async () => {
  // At x=312 the nearest sample on the ledge subtends a steeper angle
  // (48/16) than the upper terrace (128/80), so it blocks the direct path.
  const floor = async (ledge, upper) => {
    const m = await bake({
      heightAt:x => x>=384 ? 128 : x>=320 ? 48 : 0,
      surfaceAt:x => x>=384 ? upper : x>=320 ? ledge : black,
      sunDirection:[-1,1,0],
    })
    return texel(m,19,19)
  }
  const red = await floor(grey,[1,0,0]), blue = await floor(grey,[0,0,1])
  assert.ok(red[0]>red[1] && blue[2]>blue[1])
  assert.equal(red[0],blue[2])
  assert.equal(red[3],blue[3])
  assert.deepEqual(await floor(black,[1,0,0]), [0,0,0,red[3]])
})

test('yielding preserves results and a cancellation aborts the bake', async () => {
  const opts = {heightAt:(x,z)=>Math.floor(x/150)*23+Math.sin(z/35)*6}
  let polls = 0, yields = 0
  const result = await bake({...opts,shouldYield:()=>++polls%23===0,yieldFrame:async()=>{yields++}})
  assert.ok(yields>1)
  assert.deepEqual(result,await bake(opts))
  const cancelled = new Error('map changed')
  let samples = 0
  await assert.rejects(bake({
    heightAt:()=>++samples,shouldYield:()=>true,yieldFrame:async()=>{throw cancelled},
  }), error=>error===cancelled)
  assert.ok(samples < 39*39)
})

test('without a scheduler the fallback batches depend only on grid work', async () => {
  const opts = {width:1056,heightAt:x=>x>500?36:0}
  const batches = async () => {
    let count = 0
    const result = await bake({...opts,yieldFrame:async()=>{count++}})
    return {count,result}
  }
  const a = await batches()
  assert.ok(a.count>0)
  assert.deepEqual(await batches(),a)
})
