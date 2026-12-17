import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4, Scene} from 'three'
import {D} from '../src/domain/shared.ts'
import {Impacts} from '../src/presentation/effects/impacts.mjs'
import {response,profiles,hasBlastWave} from '../src/presentation/effects/responses.mjs'

test('every current actor has a known surface and projection height',()=>{
  for(const kind of Object.keys(D)) {
    assert.ok(profiles[kind]?.height>0)
    assert.ok(profiles[kind].surface)
  }
})

test('flame deaths always char immediately and do not produce a blast wave',()=>{
  for(const surface of ['flesh','chitin','armour','machine']) {
    assert.equal(response(surface,'fire',false),'singe')
    assert.equal(response(surface,'fire',true),'char')
  }
  for(const kind of ['firebat','worker','striker','ranger','bay','hq'])
    assert.equal(hasBlastWave({type:'blast',subject:{kind},cause:'fire'}),false)
  assert.equal(hasBlastWave({type:'blast',subject:{kind:'firebat'},cause:'impact'}),false)
  assert.equal(hasBlastWave({type:'blast',subject:{kind:'worker'},cause:'impact'}),true)
})

test('an ordinary final hit is distinct from explosive damage',()=>{
  assert.equal(response('armour','impact',false),'sparks')
  assert.equal(response('armour','impact',true),'collapse')
  assert.equal(response('flesh','impact',false),'blood')
  assert.equal(response('flesh','impact',true),'collapse')
  assert.equal(response('flesh','explosive',true),'rupture')
  assert.equal(response('chitin','explosive',true),'shatter')
})

for(const [style,names] of [
  ['rupture',['HumanHelmet','HumanForearm','HumanBoot','HumanRibs','HumanHousing','HumanGrip']],
  ['shatter',['ChitinSickle','ChitinMandible','ChitinLeg','ChitinScute','ChitinAbdomen','ChitinSac']]
]) test(style+' separates distinct parts, lands on the surface and cleans up',()=>{
  const scene=new Scene(), origin={x:305,y:804}, pose=new Matrix4()
  let ground=0
  const fx=new Impacts(scene,()=>ground)
  fx.emit(style==='rupture'?'blood':'ichor',origin,22,42,7,10)
  fx.draw(10.1)
  assert.ok(names.every(name=>!scene.getObjectByName(name)?.visible))
  fx.emit(style,origin,22,42,7,11)
  fx.draw(11.25)
  const parts=names.map(name=>scene.getObjectByName(name))
  for(const mesh of parts) {
    assert.equal(mesh.count,1)
    assert.equal(mesh.geometry.attributes.color.count,mesh.geometry.attributes.position.count)
    mesh.getMatrixAt(0,pose)
    assert.ok(pose.elements[13]>10)
    assert.ok(pose.elements.every(Number.isFinite))
  }
  // Jump straight to resting time, including a rise in snow level.
  ground=4
  fx.draw(13)
  const stopped=parts.map(mesh=>{
    mesh.getMatrixAt(0,pose)
    const [x,y,z]=pose.elements.slice(12,15)
    const floor=y+mesh.geometry.boundingBox.min.y*pose.elements[5]
    assert.ok(floor>=ground && floor<ground+.5)
    assert.ok(Math.hypot(x-origin.x,z-origin.y)>10)
    return pose.toArray()
  })
  fx.draw(13.2)
  parts.forEach((mesh,i)=>{
    mesh.getMatrixAt(0,pose)
    assert.deepEqual(pose.toArray(),stopped[i])
  })
  fx.draw(18)
  assert.ok(parts.every(mesh=>!mesh.visible && mesh.count===0))
  fx.emit(style,origin,22,42,8,19)
  fx.draw(19.2)
  fx.reset()
  assert.ok(scene.children.every(mesh=>!mesh.visible))
  fx.dispose()
  assert.equal(scene.children.length,0)
})
