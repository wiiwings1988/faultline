import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DataUtils, PlaneGeometry, Scene} from 'three'
import {stormRegion} from '../src/domain/shared.ts'
import {CreepSdfWorkspace} from '../src/presentation/stage/environment/creep/bio-rosette.mjs'
import {LiveCreep} from '../src/presentation/stage/environment/creep/live-creep.mjs'

// Zero mass, full source distance and minimum vigor. Replacing an empty
// cell with this encoding exercises the full texture with identical values.
const emptyCell = 63 << 7

for (const upsample of [2,4]) {
  test('sparse creep matches full support after spreading, clipping, moving and clearing at '+upsample+'x',()=>{
    const cols=73,rows=48,w=cols*upsample,h=rows*upsample
    const mask=new Uint8Array(w*h).fill(1)
    for(let j=0;j<h;j++)mask.fill(0,j*w+39,j*w+43)
    const sparse=new CreepSdfWorkspace(),full=new CreepSdfWorkspace()
    const raw=new Uint16Array(cols*rows)
    const run=(ws,cells,zergPads)=>{
      ws.ensure(w,h,mask)
      const outHalf=new Uint16Array(w*h*4),activeChunks=new Set()
      ws.build({raw:cells,cols,rows,upsample,texelWorld:32/upsample,waterMask:mask,
        zergPads,outHalf,chunkWorld:1024,chunksX:3,chunksZ:2,activeChunks})
      return {outHalf,activeChunks}
    }
    for(const [x,y,mass] of [[21,26,63],[21,26,17],[0,0,55],[72,47,63],[48,18,35],[65,6,0]]){
      raw.fill(0)
      if(mass){
        raw[y*cols+x]=mass|64
        if(x>0)raw[y*cols+x-1]=59|(44<<7)
      }
      const pads=[{x:32*x+16,y:32*y+16,r:125},{x:32*x+124,y:32*y+16,r:100}]
      const dense=raw.map(cell=>cell||emptyCell)
      assert.deepEqual(run(sparse,raw,pads),run(full,dense,pads))
      for(const key of ['sdf','tmpG','tmpA'])assert.deepEqual(sparse[key],full[key])
    }
  })
}

test('a new layout of identical size rebuilds the shoreline mask',()=>{
  const field=new CreepSdfWorkspace()
  field.ensure(31,23,new Uint8Array(31*23).fill(1))
  assert.ok(field.shoreHalf.every(value=>value!==0))
  field.ensure(31,23,new Uint8Array(31*23))
  assert.ok(field.shoreHalf.every(value=>value===0))
})

test('opposite starting bases stay separate and merging pad halos are filtered only once',()=>{
  const cols=256,rows=256,w=512,mask=new Uint8Array(w*w).fill(1)
  const sparse=new CreepSdfWorkspace(),dense=new CreepSdfWorkspace()
  const raw=new Uint16Array(cols*rows)
  const at=(x,y)=>y*cols+x
  const run=(ws,cells,pads)=>{
    ws.ensure(w,w,mask)
    const activeChunks=new Set(),outHalf=new Uint16Array(w*w*4)
    ws.build({raw:cells,cols,rows,upsample:2,texelWorld:16,waterMask:mask,
      zergPads:pads,outHalf,chunkWorld:1024,chunksX:8,chunksZ:8,activeChunks})
    return {outHalf,activeChunks}
  }
  let processed=0
  const edt=sparse.runEdt2d
  sparse.runEdt2d=function(grid,x0=0,y0=0,x1=w,y1=w){
    processed+=(x1-x0)*(y1-y0)
    return edt.call(this,grid,x0,y0,x1,y1)
  }
  for(const gap of [216,29,17,4]){
    raw.fill(0);processed=0
    const pads=[]
    for(const [x,y] of [[17,17+gap],[17+gap,17]]){
      for(let j=y-3;j<=y+3;j++)raw.fill(63|64,at(x-3,j),at(x+4,j))
      pads.push({x:32*x+16,y:32*y+16,r:160})
    }
    assert.deepEqual(run(sparse,raw,pads),run(dense,raw.map(cell=>cell||emptyCell),pads))
    assert.deepEqual(sparse.sdf,dense.sdf)
    if(gap===216)assert.ok(processed<2*w*w/2,'disconnected starts rebuilt the whole field')
  }
})

test('reused output restores the exact land, blocked and shoreline halves and keeps chunk order',()=>{
  const cols=128,rows=83,w=cols*2,h=rows*2
  const raw=new Uint16Array(cols*rows),sparse=new CreepSdfWorkspace(),dense=new CreepSdfWorkspace()
  const storage=new Uint16Array(w*h*4+16).fill(0xffff)
  const out=storage.subarray(8,-8)
  const reference=new Uint16Array(out.length)
  for(const edge of [17,143]){
    const waterMask=new Uint8Array(w*h).fill(1)
    for(let y=0;y<h;y++)waterMask.fill(0,y*w+edge,y*w+edge+4)
    function build(ws,cells,outHalf){
      ws.ensure(w,h,waterMask)
      const activeChunks=new Set()
      ws.build({raw:cells,cols,rows,upsample:2,texelWorld:16,waterMask,
        outHalf,chunkWorld:1024,chunksX:4,chunksZ:3,activeChunks})
      return [...activeChunks]
    }
    for(const indices of [[0,cols-1,65*cols+33,65*cols+99],[35*cols+70],[raw.length-1],[]]){
      raw.fill(0)
      for(const i of indices)raw[i]=127
      if(indices.length)raw[22*cols+5]=64
      assert.deepEqual(build(sparse,raw,out),build(dense,raw.map(v=>v||emptyCell),reference))
      assert.deepEqual(out,reference)
      assert.deepEqual(sparse.sdf,dense.sdf)
      if(!indices.length){
        const half=DataUtils.toHalfFloat
        for(const x of [0,edge-1,edge,edge+4,w-1]){
          assert.deepEqual([...out.subarray(x*4,x*4+4)],
            [half(waterMask[x]?-110:-28),half(1),waterMask[x]?sparse.shoreHalf[x]:0,half(.28)])
        }
      }
    }
  }
  assert.ok(storage.slice(0,8).every(x=>x===0xffff))
  assert.ok(storage.slice(-8).every(x=>x===0xffff))
})

test('prewarmed creep chunks match indexed Three planes exactly, including clipped edges',t=>{
  const field=new LiveCreep(new Scene())
  t.after(()=>field.dispose())
  field.setMap('storm')
  field.prewarmShore({aiRace:'zerg'})
  assert.equal(field.chunks.size,0)
  assert.equal(field.hasData,false)
  assert.equal(field.root.visible,false)
  const relief=stormRegion('storm')
  field.syncChunks(new Set([0,1,2,1024,1026]),2465,1537)
  assert.equal(field.chunks.size,5)
  for(const {mesh,x0,x1,z0,z1} of field.chunks.values()){
    const w=x1-x0,h=z1-z0
    const segments=span=>Math.max(8,Math.round(span/1024*80))
    const ref=new PlaneGeometry(w,h,segments(w),segments(h)).rotateX(-Math.PI/2)
    const pos=ref.attributes.position
    for(let i=0;i<pos.count;i++)pos.setY(i,relief.heightAt(x0+w/2+pos.getX(i),z0+h/2+pos.getZ(i)))
    ref.computeVertexNormals()
    assert.deepEqual(mesh.geometry.index.array,ref.index.array)
    for(const key of ['position','normal','uv'])assert.deepEqual(mesh.geometry.attributes[key].array,ref.attributes[key].array)
    ref.dispose()
  }
})
