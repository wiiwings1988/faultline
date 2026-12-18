// CP5: publish a reusable, pose-neutral set of design sockets. No motion clips
// are copied. Only the two solid boot outlines and the B2 rig define the feet.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Vector3,Matrix4,Quaternion,Box3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'

const folder='output/Marine-12/CP5'
const file='assets/units/marine/12/Marine-12-B2.glb'
const dat=await readFile(file)
const sha=createHash('sha256').update(dat).digest('hex')
const calibrated=JSON.parse(await readFile(folder+'/upper/anchors.json','utf8'))
if(calibrated.sha256!==sha)throw Error('请先更新当前 B2 的手部与枪盾挂点')
const {scene}=await new GLTFLoader().parseAsync(dat.buffer.slice(dat.byteOffset,dat.byteOffset+dat.length),'')
scene.updateMatrixWorld(true)
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
const end=20+dat.readUInt32LE(12)
const model=JSON.parse(dat.subarray(20,end))
const skin=model.skins[0]
const names=skin.joints.map(index=>model.nodes[index].name)
const first=scene.getObjectByProperty('isSkinnedMesh',true).skeleton
const bone=name=>first.getBoneByName(name)
const A=()=>new Matrix4()
const V=(...a)=>new Vector3(...a)
const q=()=>new Quaternion()
const round=n=>Math.round(n*1000000000)/1000000000
const arr=value=>value.toArray().map(round)
const vec=a=>V().fromArray(a)
const rotation=m=>q().setFromRotationMatrix(A().extractRotation(m))
const reference=await localRig()
reference.root.updateMatrixWorld(true)
const live=reference.live.root
const source=live.getObjectByProperty('isSkinnedMesh',true).skeleton
const binds=new Map()
for(const [index,b] of source.bones.entries()){
  if(names.includes(b.name))binds.set(b.name,live.matrixWorld.clone().multiply(source.boneInverses[index].clone().invert()))
}
const bound=name=>V().setFromMatrixPosition(binds.get(name))
const slots={}
const parts=[]
const hLocal={}
for(const id of model.scenes[model.scene].nodes){
  const item=model.nodes[id]
  if(item.mesh===undefined)continue
  const name=item.name
  const mesh=scene.getObjectByName(name)
  const box=new Box3(),bones=new Set(),materials=new Set()
  let faces=0
  const points=[]
  mesh.traverse(node=>{
    if(!node.isSkinnedMesh)return
    const g=node.geometry,{position,skinIndex,skinWeight}=g.attributes
    faces+=(g.index?.count??position.count)/3
    materials.add(node.material.name)
    for(let i=0;i<position.count;i++){
      const v=V().fromBufferAttribute(position,i)
      box.expandByPoint(v)
      if(name.startsWith('boot')||name==='helmet'||name.startsWith('pauldron'))points.push(v)
      for(let c=0;c<4;c++)if(skinWeight.getComponent(i,c)>0)bones.add(names[skinIndex.getComponent(i,c)])
    }
  })
  parts.push({name,bones:[...bones],faces,materials:[...materials],
    min:arr(box.min),max:arr(box.max),size:arr(box.getSize(V()))})
  if(points.length)hLocal[name]=points
}
function slot(name,parent,local,standOrientation,description){
  const b=bone(parent)
  const quaternion=standOrientation?rotation(b.matrixWorld).invert().multiply(standOrientation).normalize():q()
  const stand=local.clone().applyMatrix4(b.matrixWorld)
  slots[name]={parent,translation:arr(local),rotation:arr(quaternion),stand:arr(stand),description}
}
const g=A().fromArray(calibrated.gunToWorld)
const bore=rotation(A().makeBasis(V().setFromMatrixColumn(g,2).negate(),V().setFromMatrixColumn(g,1),V().setFromMatrixColumn(g,0)))
const shieldOut=vec(calibrated.mountNormal.stand).normalize()
const up=vec(calibrated.anchors.mountUpper.stand).sub(vec(calibrated.anchors.mountLower.stand)).normalize()
const across=up.clone().cross(shieldOut).normalize()
const seat=rotation(A().makeBasis(across,shieldOut.clone().cross(across).normalize(),shieldOut))
const mapping={muzzle:'Muzzle',rearGrip:'RearGrip',trigger:'Trigger',foregrip:'Foregrip',
  palmR:'Palm_R',palmL:'Palm_L',wristR:'Wrist_R',wristL:'Wrist_L',mountUpper:'ShieldUpper',mountLower:'ShieldLower'}
for(const [key,label] of Object.entries(mapping)){
  const point=calibrated.anchors[key]
  const orientation=key.startsWith('mount')?seat:/^(wrist|palm)/.test(key)?undefined:bore
  slot(label,point.bone,vec(point.local),orientation,point.note)
}
const upper=vec(slots.ShieldUpper.translation),lower=vec(slots.ShieldLower.translation)
slot('ShieldSeat','BoneForeArmL',upper.lerp(lower,.5),seat,'双柱根部中点，+Z 朝盾外，+Y 朝肘')
const soles={}
for(const side of ['R','L']){
  const name='BoneFoot'+side
  const bind=binds.get(name)
  const ankle=bound(name)
  const stand=bone(name).matrixWorld
  const offset=bind.clone().multiply(stand.clone().invert())
  const pts=hLocal['boot'+side].map(p=>p.clone().applyMatrix4(offset).sub(ankle))
  const min=Math.min(...pts.map(p=>p.y))
  // Take centres of the rear and front tread blocks on the load-bearing
  // plane. The longer outer sole lip is not the sole contact line.
  const flat=pts.filter(p=>p.y<=min+.001)
  const footprint=new Box3().setFromPoints(flat)
  const a=footprint.min.z,b=footprint.max.z
  const orient=rotation(stand.clone().multiply(bind.clone().invert()))
  for(const [key,z,desc] of [['Heel',a,'后跟承重点'],['Toe',b,'前掌承重点'],['Sole',(a+b)*.5,'承重中点']]){
    const local=V(0,min,z).add(ankle).applyMatrix4(bind.clone().invert())
    slot(key+'_'+side,name,local,orient,'靴底'+desc+'，+Z 朝脚尖，+Y 垂直于设计底面')
  }
  soles[side]={name,flatThreshold:.001,contactBox:[arr(footprint.min),arr(footprint.max)],
    heel:round(a),toe:round(b),width:round(footprint.max.x-footprint.min.x),height:round(-min),
    anchorCount:flat.length,designFootAxis:'ankle origin, +Y up, +Z forward in the original drafting pose'}
}
for(const [item,label,parent] of [['helmet','HelmetTop','BoneHead'],
    ['pauldronL','ShoulderTop_L','BoneArmL'],['pauldronR','ShoulderTop_R','BoneArmR']]){
  const point=hLocal[item].reduce((a,b)=>b.y>a.y?b:a)
  slot(label,parent,point.clone().applyMatrix4(bone(parent).matrixWorld.clone().invert()),undefined,
    '持枪装配姿势下的外壳最高顶点，随动标记，不作动态包围盒')
}
const joints=names.map((name,i)=>{
  const b=bone(name),parent=b.parent.isBone?b.parent.name:null
  return {name,parent,index:i,translation:b.position.toArray(),rotation:b.quaternion.toArray(),scale:b.scale.toArray(),
    inverseBind:first.boneInverses[i].toArray(),stand:arr(b.matrixWorld),
    lengthFromParentMm:parent?round(1000*bound(name).distanceTo(bound(parent))):null}
})
const structural={
  version:1,baseline:file,sha256:sha,stage:'CP5-review',units:'metres',up:'+Y',front:'+Z',left:'+X',
  pose:{source:'PLACEHOLDER_SC2',key:'Stand',time:1.30},
  convention:'Matrices column-major, quaternions XYZW. Skin indices follow joints[]. Sockets are not deformers. Parent-local TRS include the original bone scale. Joint lengths are measured in the drafting bind, not from local translation magnitudes.',
  joints,slots,soles,parts,
  hands:Object.fromEntries([['TriggerSide','Wrist_R','RearGrip'],['SupportSide','Wrist_L','Foregrip']].map(([k,w,h])=>{
    const delta=vec(slots[h].stand).sub(vec(slots[w].stand))
    return [k,{wrist:w,grip:h,standOffset:arr(delta),standDistanceMm:round(delta.length()*1000)}]
  }))
}
await mkdir(folder,{recursive:true})
await writeFile(folder+'/structure.json',JSON.stringify(structural,null,2)+'\n')
// This review copy carries actual parented transform nodes. Retain the
// original skin, vertex/index buffers, joints, materials and inverse binds.
for(const [name,{parent,translation,rotation,description}] of Object.entries(slots)){
  const node=model.nodes[skin.joints[names.indexOf(parent)]]
  node.children??=[]
  node.children.push(model.nodes.length)
  model.nodes.push({name,translation,rotation,extras:{role:'alignment',description}})
}
model.scenes[model.scene].name='Marine-12-B2-CP5'
model.asset.generator='Faultline | Marine 12 B2 | CP5 assembly master'
model.asset.extras={sourceHash:sha,pose:'Stand 1.30 s',state:'review'}
const json=Buffer.from(JSON.stringify(model)),padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
const binary=dat.subarray(end)
const total=20+padded.length+binary.length
await writeFile(folder+'/Marine-12-B2-Master.glb',Buffer.concat([dat.subarray(0,8),u32(total),u32(padded.length),Buffer.from('JSON'),padded,binary]))
console.log(joints.length,'joints',Object.keys(slots).length,'markers',parts.length,'parts',structural.hands,soles)
reference.dispose()
