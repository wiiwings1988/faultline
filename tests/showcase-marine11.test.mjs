import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {Group,Mesh,BoxGeometry,MeshBasicMaterial} from 'three'
import {Marine11Stage} from '../tools/showcase/units/marine11.mjs'
import {units} from '../tools/showcase/catalog.mjs'

test('marine 11 includes independent forearm, mount, shield and supporting glove',async()=>{
  const file=await readFile(units.marine11.models.high)
  const data=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))
  const names=data.scenes[data.scene].nodes.map(i=>data.nodes[i].name)
  for(const name of ['L1','L2','L3','SupportGlove','TriggerGlove','Muzzle']){
    assert.equal(names.filter(n=>n===name).length,1)
  }
  assert.ok(!data.animations?.length&&!data.skins?.length)
})

function dummy(names){
  const scene=new Group()
  for(const name of names){
    const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial())
    mesh.name=name
    scene.add(mesh)
  }
  return scene
}
test('removing the shield leaves the arm and grip in place, and split is reversible',()=>{
  const scene=dummy(['L1','L2','L3','SupportGlove','Receiver'])
  const stage=new Marine11Stage({scene})
  const visible=()=>scene.children.filter(n=>n.visible).map(n=>n.name)
  stage.select('split')
  assert.deepEqual(visible(),['L1','L2','L3'])
  assert.ok(scene.getObjectByName('L3').position.x>scene.getObjectByName('L2').position.x)
  stage.select('bare')
  assert.deepEqual(visible(),['L1','SupportGlove','Receiver'])
  stage.select('all')
  assert.equal(visible().length,5)
  assert.ok(scene.children.every(node=>node.position.length()===0))
  stage.dispose()
})
test('an incomplete 11 assembly cannot fall back to the old shield',()=>{
  assert.throws(()=>new Marine11Stage({scene:dummy(['L1','L3','SupportGlove'])}),/L2/)
})

test('animation binding keeps S01 limb lengths and rifle sockets in the shared rest frame',async()=>{
  const {marine11Rig}=await import('../tools/showcase/units/marine11-rig.mjs')
  const {bones:b,grips}=marine11Rig()
  const p=node=>node.getWorldPosition(node.position.clone())
  for(const s of ['L','R']){
    assert.ok(Math.abs(p(b['BoneArm'+s]).distanceTo(p(b['BoneForeArm'+s]))-.44)<1e-6)
    assert.ok(Math.abs(p(b['BoneForeArm'+s]).distanceTo(p(b['BoneHand'+s]))-.536)<1e-6)
  }
  assert.ok(b.Rifle.localToWorld(grips.L.clone()).distanceTo(p(b.BoneHandL))<1e-6)
  assert.ok(p(b.Muzzle).distanceTo(b.Muzzle.position.clone().set(1.054,1.136,.824))<1e-6)
  assert.ok(b.Muzzle.getWorldDirection(b.Muzzle.position.clone()).x>.9999)
})

test('the animation assembly keeps the three shield parts together and reuses all material objects',async()=>{
  const {bindMarine11}=await import('../tools/showcase/units/marine11-rig.mjs')
  const file=await readFile(units.marine11.models.high)
  const data=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))
  const scene=dummy(data.scenes[data.scene].nodes.map(i=>data.nodes[i].name))
  const original=scene.children.map(mesh=>[mesh,mesh.material,mesh.geometry])
  const stage=new Marine11Stage({scene})
  const {bones,bare,dispose}=bindMarine11(stage)
  for(const [mesh,material,geometry] of original){
    assert.equal(mesh.material,material)
    assert.equal(mesh.geometry,geometry)
    assert.ok(mesh.getWorldPosition(mesh.position.clone()).length()<1e-6)
  }
  const parts=['L1','L2','L3'].map(name=>scene.getObjectByName(name))
  assert.ok(parts.every(item=>item.parent===bones.BoneForeArmL))
  bare(true)
  assert.deepEqual(parts.map(p=>p.visible),[true,false,false])
  bare(false)
  assert.ok(parts.every(item=>item.visible))
  dispose()
  stage.dispose()
})

test('both wrists remain in reach while the rifle length stays fixed',async()=>{
  const {sharedReach}=await import('../tools/showcase/units/marine11-motion.mjs')
  const {Vector3}=await import('three')
  const left=new Vector3(.61,1.5,.35),right=new Vector3(-.61,1.5,-.2)
  const spacing=new Vector3(.326,-.008,1.298),r=.9758
  const target=sharedReach(new Vector3(0,.3,.18),right,left,spacing,r)
  assert.ok(target.distanceTo(right)<=r+1e-6)
  assert.ok(target.clone().add(spacing).distanceTo(left)<=r+1e-6)
  assert.throws(()=>sharedReach(new Vector3(),right,left,new Vector3(-8,0,0),r),/臂展/)
})

test('marine 11 exports neutral vertex paint with a dedicated player colour on the armour',async()=>{
  const file=await readFile(units.marine11.models.high)
  const length=file.readUInt32LE(12)
  const data=JSON.parse(file.toString('utf8',20,20+length))
  const painted=[]
  for(const mesh of data.meshes){
    for(const part of mesh.primitives){
      const m=data.materials[part.material]
      if(m.extras?.playerColor!==true)continue
      painted.push(mesh.name)
      assert.equal(m.name,'team')
      assert.equal(m.pbrMetallicRoughness.baseColorTexture.texCoord,1)
      assert.ok(m.normalTexture&&m.pbrMetallicRoughness.metallicRoughnessTexture)
      const colors=data.accessors[part.attributes.COLOR_0]
      assert.equal(colors.componentType,5126)
      const view=data.bufferViews[colors.bufferView]
      const start=28+length+(view.byteOffset??0)+(colors.byteOffset??0)
      for(let i=0;i<colors.count;i++){
        const at=start+i*(view.byteStride??12)
        assert.equal(file.readFloatLE(at),file.readFloatLE(at+4))
        assert.equal(file.readFloatLE(at),file.readFloatLE(at+8))
      }
    }
  }
  assert.deepEqual(painted.sort(),['L3','M11_Gaiter_L','M11_Gaiter_R','Mantle_L','Mantle_R',
    'PackBridgeL','PackBridgeR','Visor'].sort())
})

test('marine 11 player paint can be changed per instance without replacing metal or the crest',()=>{
  const scene=dummy(['L1','L2','L3','SupportGlove','Mantle_L'])
  const paint=scene.getObjectByName('L3').material
  const crest=scene.getObjectByName('Mantle_L').material
  paint.userData.playerColor=true
  paint.color.setHex(0x1265ff)
  scene.getObjectByName('Mantle_L').material=[paint,crest]
  const stage=new Marine11Stage({scene})
  const a=stage.create(1),b=stage.create(0)
  const armour=actor=>actor.root.getObjectByName('L3').material
  assert.equal(armour(a).color.getHex(),0xff3419)
  assert.equal(armour(b),paint)
  b.setPlayerColor('#36ad72')
  assert.equal(armour(b).color.getHex(),0x36ad72)
  assert.equal(armour(a).color.getHex(),0xff3419)
  for(const actor of [a,b]){
    const [shoulder,mark]=actor.root.getObjectByName('Mantle_L').material
    assert.equal(shoulder,armour(actor))
    assert.equal(mark,crest)
  }
  a.setPlayerColor(null)
  assert.equal(armour(a),paint)
  assert.equal(paint.color.getHex(),0x1265ff)
  stage.dispose()
})
