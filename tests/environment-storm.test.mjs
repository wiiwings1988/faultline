import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {mapLayout,mapSize,siteAllowed,stormHeightAt,stormWalkable} from '../src/domain/shared.ts'
import {World} from '../src/domain/world.ts'
import {FieldCamera} from '../src/presentation/stage/camera.mjs'

test('each storm outpost can reach the middle crossing through a pass',()=>{
  const world=new World('storm')
  world.refresh()
  const goal={x:4096,y:4096}
  for(const start of mapLayout('storm').starts){
    const route=world.nav.route(start,goal)
    assert.ok(route.length,start.id)
    assert.ok(Math.hypot(route.at(-1).x-goal.x,route.at(-1).y-goal.y)<2,start.id)
    let from=start
    for(const to of route){
      const count=Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/8)
      for(let i=1;i<=count;i++){
        const p={x:from.x+(to.x-from.x)*i/count,y:from.y+(to.y-from.y)*i/count}
        assert.ok(stormWalkable(p,16),start.id+' crossed a bank or cliff')
      }
      from=to
    }
  }
})

test('a traversable ramp rejects construction even when fully visible',()=>{
  const p={x:2112,y:6524}
  const worker={x:2016,y:6524,team:0,kind:'worker',hp:70}
  assert.ok(stormWalkable(p,16))
  assert.equal(siteAllowed('relay',p,[worker],0,'storm'),false)
  assert.equal(stormWalkable({x:1536,y:7320},16),false)
})

test('the pointer recovers projected locations on both terraces and the intervening ramp',()=>{
  const rect={width:1250,height:800,left:17,top:38}
  const camera=new FieldCamera({getBoundingClientRect:()=>rect})
  camera.setMap('storm')
  camera.look({x:2000,y:6500})
  for(const [x,z] of [[1536,6592],[2112,6524],[2394,6524]]){
    const ndc=new Vector3(x,stormHeightAt(x,z),z).project(camera.camera)
    const cursor={x:rect.left+rect.width*(ndc.x+1)/2,y:rect.top+rect.height*(1-ndc.y)/2}
    const hit=camera.ground(cursor)
    assert.ok(Math.hypot(x-hit.x,z-hit.y)<.01)
  }
  camera.overview()
  assert.ok(camera.bounds().w>=mapSize('storm').width)
  assert.ok(camera.bounds().h>=mapSize('storm').height)
  camera.setMap('training')
  assert.deepEqual(camera.ground({x:rect.left+rect.width/2,y:rect.top+rect.height/2}),camera.center)
})
