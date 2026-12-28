import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {BIOMES} from '../src/presentation/stage/environment/atlas-biomes.mjs'
import {drySlots,paintLattice} from '../src/presentation/stage/environment/warcraft-land.mjs'
import {haze,hasEmitter,jetPoint} from '../src/presentation/stage/environment/warcraft-plumes.mjs'
import {unitWindow,isGate} from '../src/presentation/stage/environment/warcraft-gates.mjs'
import {brushPixels} from '../src/presentation/stage/environment/warcraft-brush.mjs'
import {sceneryKey} from '../src/presentation/stage/environment/warcraft-scenery-key.mjs'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {readScenery} from '../scripts/wc3-scenery.mjs'

const atlas=[
  'G01-01','G02-01','G03-01','G03-02','G04-01','G05-01','G05-02','G06-01','G06-02','G07-01','G08-01','G09-01',
  'G10-01','G11-01','G11-02','G12-01','G13-01','G14-01','G15-01','G16-01','G17-01','G18-01','G19-01','G19-02',
  'G20-01','G20-02','G21-01','G22-01','G22-02','G23-01','G24-01','G25-01','G26-01','G26-02','G27-01','G28-01',
]

test('dry artwork cannot bind the SC shaft, liquid or snow slots, including the eighth brush',()=>{
 for(const [style,profile] of Object.entries(BIOMES)){
   const spare=drySlots(style,atlas)
   assert.ok(spare.length>=17,style)
   assert.ok(!spare.includes(17))
   for(const i of spare){
     assert.ok(![...profile.land,profile.water,profile.deposits].includes(atlas[i]))
     assert.ok(!/^G(03|08|14|15|24|25|26)-/.test(atlas[i]))
   }
 }
})

const file=name=>new URL('../'+name,import.meta.url)
for(const [map,style,tileset] of [['(2)glacialthaw','glacier','I'],['(4)desertstrife','desert','B'],
  ['(4)paradiseislands','jungle','Z'],['(8)indigokeeper_s2_v1.2','volcanic','G']]){
 test(map+' world-space brush, cliff and water samples do not change gameplay cells',async()=>{
   const raw=await readFile(file('map/wc3/'+(tileset==='G'?'03-官方社区天梯/':'02-冰封王座官方/')+map+'.w3x'))
   const {scene,key}=await readScenery(raw)
   const data=await readWarcraftLayout(raw),{columns,rows}=data
   assert.equal(key,sceneryKey(data.crosscraft,columns,rows))
   assert.equal(scene.tileset,tileset)
   const original=data.walk.slice()
   const tiles=Buffer.from(scene.ground,'base64'),cliffs=Buffer.from(scene.cliffs,'base64'),depth=Buffer.from(scene.depth,'base64')
   assert.equal(tiles.length,cliffs.length)
   assert.equal(depth.length,tiles.length)
   assert.ok(depth.some(v=>v>0))
   const slots=drySlots(style,atlas)
   const wet=scene.palette.map(k=>k==='Isnw'?slots[scene.palette.length]:undefined)
   const native=paintLattice({...scene,tiles,cliffs,depth},slots,wet)
   const rgba=brushPixels({native,width:columns/4},new Uint8Array(columns*rows))
   assert.equal(native.snow.includes(1),tileset==='I')
   for(let y=0;y<rows;y+=3)for(let x=0;x<columns;x+=3){
     const i=y*columns+x,k=(rows/3-y/3)*(columns/3+1)+x/3
     assert.equal(rgba[4*i+3],cliffs[k]===(tileset==='I'?1:0)?255:0)
     assert.notEqual(rgba[4*i],17)
     if(tileset==='I'){
       const painted=scene.palette[tiles[k]]==='Isnw'
       assert.equal(native.snow[i],Number(painted&&!depth[k]))
       if(painted&&depth[k])assert.equal(native.ids[i],wet[tiles[k]])
     }
   }
   assert.deepEqual(data.walk,original)
 })
}

test('decorative mist evolves on game time only and water jets end in their own transformed bowls',()=>{
 const first=haze(5,27,2,1)
 assert.deepEqual(haze(5,27,2,1),first)
 assert.notDeepEqual(haze(5.25,27,2,1),first)
 for(let i=0;i<18;i++){
   const smoke=haze(5,27,i,1)
   assert.ok(smoke.diameter>=0&&smoke.diameter<=60)
   assert.ok(smoke.alpha>=0&&smoke.alpha<=100/255)
 }
 for(const id of ['CObl','IWbg','LOwf','LOtz','LOfl','LWw0','ZOfo','GRfc'])assert.ok(hasEmitter(id))
 const p={x:3072,y:216,scaleX:1,scaleY:1,scaleZ:1,angle:1.5*Math.PI,kindId:'LOwf'}
 const a=jetPoint(p,24,1,0),b=jetPoint(p,24,1,1)
 assert.ok(a[1]>b[1]&&a[2]<b[2])
 assert.equal(b[1],91)
})

test('only player-visible mobile ground units can request a gate cutout',()=>{
 const base={kind:'wc3_ewsp',x:10,y:14,hp:29}
 const terrain={heightAt:()=>6}
 assert.ok(isGate('ITx4_0')&&!isGate('LRrk_0'))
 assert.ok(unitWindow(base,terrain))
 for(const field of [{hidden:true},{hp:0},{flying:true},{resource:{}},{kind:'wc3_htow'}]){
  assert.equal(unitWindow({...base,...field},terrain),undefined)
 }
})

