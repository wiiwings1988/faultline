import test from 'node:test'
import assert from 'node:assert/strict'
import {LinearFilter,NearestFilter,RGBAFormat,RedFormat} from 'three'
import {sourceTexture,sourceCells} from '../src/presentation/stage/environment/source-ground.mjs'
import {brushCover} from '../src/presentation/stage/environment/warcraft-brush.mjs'

const ids=['G04-01','G01-01']
const make=warcraft=>({
  width:4,height:3,slots:Uint8Array.from([0,0,1,1,0,0,1,1,0,0,1,1]),warcraft,
  walk:new Uint8Array(192).fill(1),water:new Uint8Array(192)
})

test('Warcraft blends material instances without interpolating identities or changing the survey',()=>{
  const layout=make(true)
  const before=structuredClone(layout)
  const sampled=sourceCells(layout,ids).slice()
  const map=sourceTexture(layout,ids)
  assert.equal(map.format,RGBAFormat)
  assert.equal(map.magFilter,LinearFilter)
  assert.deepEqual([map.image.width,map.image.height],[16,12])
  for(let i=0;i<sampled.length;i++)assert.equal(map.image.data[4*i],sampled[i])
  assert.deepEqual(layout.slots,before.slots)
  assert.deepEqual(layout.walk,before.walk)
  assert.deepEqual(layout.water,before.water)
  assert.deepEqual(sourceCells(layout,ids),sampled)
  assert.deepEqual(map.image.data,sourceTexture(make(true),ids).image.data)
  map.dispose()
})

test('cover tapers across both sides of a brush boundary and stays fixed when resampled',()=>{
  const layout=make(true)
  const sample=brushCover(layout,sourceCells(layout,ids),[1,0])
  const line=x=>Array.from({length:160},(_,i)=>sample(x,i+16))
  assert.ok(line(35).every(x=>x===1))
  assert.ok(line(222).every(x=>x===0))
  const left=line(120).reduce((x,y)=>x+y,0),right=line(136).reduce((x,y)=>x+y,0)
  assert.ok(left>right && left<160 && right>0)
  assert.deepEqual(line(120),line(120))
  assert.equal(sample(-1,64),0)
  assert.equal(sample(1,193),0)
})

test('SC transition masks and their nearest-filter lookup retain the original subcells',()=>{
  const layout=make(false)
  layout.secondary=new Uint8Array(12).fill(255)
  layout.secondary[0]=1
  layout.masks=new Uint32Array(12)
  layout.masks[0]=0xaaaa5555
  const tex=sourceTexture(layout,ids)
  assert.equal(tex.magFilter,NearestFilter)
  assert.equal(tex.format,RedFormat)
  assert.deepEqual([...tex.image.data.slice(0,4)],[0,1,0,1])
  assert.equal(layout.brushPixels,undefined)
  tex.dispose()
})

