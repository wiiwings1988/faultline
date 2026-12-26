import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry,Data3DTexture,Group,Mesh} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {Casualty} from '../src/presentation/effects/casualty.mjs'
import {ReaperPowerLoss} from '../src/presentation/models/reaper/power-loss.mjs'

// Reproduce the live handoff: fall() attaches the volume to the same
// hierarchy that Casualty immediately traverses to prepare wreck materials.
test('Reaper normal death keeps the pack flame alive while the suit fades',()=>{
  const volume={box:new BoxGeometry(),field:new Data3DTexture(new Uint8Array(4),1,1,1)}
  const bodyMat=new MeshBasicNodeMaterial()
  const makeLoss=id=>{
    const base=new Group(),root=new Group(),local=new Group(),rig=new Group()
    const chest=new Mesh(volume.box,bodyMat)
    chest.name='Live_Bone_Chest_Top'
    base.add(root);root.add(local);local.add(rig);rig.add(chest)
    base.updateMatrixWorld(true)
    let original,disposed=0
    const body={root,local,rig,settings:{volume},savePose(){},sample(){},dispose(){},
      fall(event){
        const loss=new ReaperPowerLoss(this,event)
        original=loss.fire.mesh.material
        original.addEventListener('dispose',()=>disposed++)
        return loss
      }}
    const event={subject:{id,kind:'sc2_reaper'},deathType:'normal',x:0,y:0}
    const casualty=new Casualty({base,body},event,0,'collapse',1,volume)
    return {casualty,chest,original,mesh:casualty.motion.fire.mesh,disposed:()=>disposed}
  }
  const a=makeLoss(11),b=makeLoss(12)
  try{
    assert.equal(a.casualty.update(.25),true)
    assert.equal(b.casualty.update(.5),true)
    assert.notEqual(a.chest.material,bodyMat)
    assert.equal(a.mesh.material,a.original)
    assert.equal(a.mesh.visible,true)
    assert.equal(a.original.uniforms.age.value,.25)
    assert.equal(b.original.uniforms.age.value,.5)
    assert.equal(a.casualty.update(1.7),true)
    assert.equal(a.mesh.visible,false)
    assert.equal(a.casualty.update(4),false)
  }finally{
    a.casualty.dispose();b.casualty.dispose()
    bodyMat.dispose();volume.box.dispose();volume.field.dispose()
  }
  assert.equal(a.chest.material,bodyMat)
  assert.equal(a.mesh.parent,null)
  assert.equal(a.disposed(),1)
  assert.equal(b.disposed(),1)
})
