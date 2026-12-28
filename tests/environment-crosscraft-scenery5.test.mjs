import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {readScenery} from '../scripts/wc3-scenery.mjs'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import {aftermathSites} from '../src/presentation/stage/environment/aftermath-sites.mjs'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {getWarcraftScenery,prepareWarcraftScenery} from '../src/presentation/stage/environment/warcraft-scenery.mjs'
import {sceneryIndex} from '../src/presentation/stage/environment/wc3-scenery-index.mjs'
import {paintLattice} from '../src/presentation/stage/environment/warcraft-land.mjs'
import {placements} from '../src/presentation/stage/environment/warcraft-doodads.mjs'
import {sceneryKey} from '../src/presentation/stage/environment/warcraft-scenery-key.mjs'
const raw=file=>readFile(new URL('../map/wc3/02-冰封王座官方/'+file+'.w3x',import.meta.url))
for(const [file,trees,props,shallow,ramps] of [
  ['(2)echoisles',1695,921,21224,0],['(4)twistedmeadows',3308,343,11460,0],['(2)banditridge',3167,304,0,682]
]){
  test(file+' combines visual-only terrain and props with the same walk and resource layout',async()=>{
    const bytes=await raw(file)
    const {scene,key}=await readScenery(bytes)
    const data=await readWarcraftLayout(bytes)
    const original=structuredClone(data)
    const region=makeLocalRegion(data)
    assert.equal(sceneryKey(region.crosscraft,data.columns,data.rows),key)
    assert.equal(data.ramps.reduce((n,x)=>n+x,0),ramps)
    assert.equal(scene.planted.length,trees)
    assert.equal(scene.props.length,props)
    assert.ok(scene.props.every(([id])=>id!=='YTpb'&&id!=='YTpc'))
    let reads=0
    const loader={loadModule:async id=>{
      reads++
      assert.equal(id,file)
      return {default:gzipSync(JSON.stringify(scene)).toString('base64')}
    }}
    assert.equal(getWarcraftScenery(region),undefined)
    await prepareWarcraftScenery(region,loader)
    assert.equal(reads,0)
    sceneryIndex[key]=file
    try{
      const s=await prepareWarcraftScenery(region,loader)
      await prepareWarcraftScenery(region,loader)
      assert.equal(reads,1)
      assert.equal(getWarcraftScenery({...region}),s)
      assert.deepEqual(data,original)
      assert.equal(s.shallow.reduce((n,x)=>n+x,0),shallow)
      assert.ok(s.shallow.every((v,i)=>!v||s.flooded[i]&&data.walk[i]))
      const ids=s.palette.map((_,i)=>i+20)
      const lattice=paintLattice(s,ids)
      for(let y=0;y<s.rows;y+=3)for(let x=0;x<s.columns;x+=3){
        const w=s.columns/3+1
        const v=s.tiles[(s.rows/3-y/3)*w+x/3]
        assert.equal(lattice.ids[y*s.columns+x],ids[v])
      }
      assert.ok(s.trees.every((p,i)=>p.x===data.minerals[i].x&&p.y===data.minerals[i].y))
      const rock=s.props.find(p=>p.kindId==='LRrk')
      const label='LRrk_'+rock.variant
      const groups=placements(s,{[label]:{min:[0,0,0],floats:false}},region)
      const placed=[...groups.values()].flatMap(g=>g.items).find(p=>p.x===rock.x&&p.y===rock.y)
      assert.equal(placed.anchor,region.heightAt(rock.x,rock.y))
      assert.equal(placed.angle,rock.angle)
      assert.equal(placed.scaleX,rock.scaleX)
      installLocalRegion(region)
      const sites=aftermathSites('local','jungle',{layout:{warcraft:true,anchors:[]},decor:{}})
      assert.ok(sites.length>0)
      for(const p of sites) {
        const at=Math.floor(p.z/16)*s.columns+Math.floor(p.x/16)
        assert.equal(s.flooded[at],0)
      }
      if(ramps){
        const screen=z=>Math.sin(.7)*z-Math.cos(.7)*region.heightAt(2570,z)
        for(let z=2048;z<=2144;z+=16)assert.ok(screen(z)>screen(z-16),'reversed ramp at '+z)
        for(let z=1;z<data.rows;z++)for(let x=1;x<data.columns;x++){
          const i=z*data.columns+x,k=z*(data.columns+1)+x
          const difference=Math.abs(region.fieldAt(x*16,z*16).bed-data.heights[k])
          if(difference>0){
            assert.ok(difference<=9.001)
            for(const m of [i,i-1,i-data.columns,i-data.columns-1])assert.ok(data.walk[m]&&data.ramps[m]&&!data.water[m])
          }
        }
      }
    }finally{delete sceneryIndex[key]}
  })
}
