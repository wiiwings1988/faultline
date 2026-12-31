// PLACEHOLDER_SC2. Author the seated pose once, retaining Raynor's original
// skinned mesh for the facial animation. Background props need no live rig.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const deg=Math.PI/180
const deckY=.02
const caseHeight=4.81
// Boot origin to sole, measured in the original flat-footed Stand pose.
const rightSole=1.89
const q=()=>new T.Quaternion()
const rot=(x,y,z)=>q().setFromEuler(new T.Euler(x*deg,y*deg,z*deg,'YXZ'))
const pos=o=>o.getWorldPosition(v())
const get=o=>o.getWorldQuaternion(q())
function set(o,world){
  o.quaternion.copy(get(o.parent).invert().multiply(world))
  o.updateWorldMatrix(true,true)
}
function turn(o,x,y,z){set(o,rot(x,y,z).multiply(get(o)))}
function aim(o,child,vec){
 const now=pos(child).sub(pos(o)).normalize()
 set(o,q().setFromUnitVectors(now,vec.clone().normalize()).multiply(get(o)))
}
function reach(a,b,c,goal,pole){
 const p=pos(a), d=goal.clone().sub(p), l=d.length(), ab=p.distanceTo(pos(b)), bc=pos(b).distanceTo(pos(c))
 d.normalize()
 const dist=Math.min(l,ab+bc-.001)
 const mid=(dist*dist+ab*ab-bc*bc)/(2*dist)
 const perp=pole.clone().addScaledVector(d,-d.dot(pole)).normalize()
 const joint=perp.multiplyScalar(Math.sqrt(Math.max(0,ab*ab-mid*mid))).addScaledVector(d,mid)
 aim(a,b,joint)
 aim(b,c,goal.clone().sub(pos(b)))
}
function move(o,vec){
 const a=o.parent.worldToLocal(vec.clone())
 o.position.copy(a);o.updateWorldMatrix(true,true)
}
function seated(group,man,gun,root){
 const b=name=>man.scene.getObjectByName('RMR_Ctrl_'+name+'_SkinPoint')
 group.scale.setScalar(28.88416)
 group.updateMatrixWorld(true)
 const bind={}
 man.scene.traverse(o=>{if(o.isBone)bind[o.name]=get(o)})
 const keep=o=>set(o,bind[o.name].clone())
 const P=b('Pelvis')
 move(P,v(.20,11.48,1.58))
 turn(P,-12,-7,0)
 const chest=b('Chest')
 keep(chest);turn(chest,-1,7,3.2)
 turn(b('Head'),-.5,9,-2.3)
 for(const [side,sx] of [['Right',-1],['Left',1]]){
  const R=sx<0,k=R?'R':'L'
  const hip=b(side+'Hip'),knee=b(side+'Knee'),ankle=b(side+'Ankle')
  // Bring the ankle back below the raised knee. Keep the sole's original
  // level orientation independent of the hip and knee rotations.
  const target=R?v(-5.95,deckY+caseHeight+rightSole,5.45):v(5.6,2.02,5.7)
  reach(hip,knee,ankle,target,R?v(-.75,1,.6):v(.3,1,.2))
  keep(ankle)
  turn(ankle,0,R?29:10,0)
  const sh=b(side+'Shoulder'),pad=b('ShoulderPad_'+k),el=b(side+'Elbow'),hand=b(side+'Wrist')
  const wrist=R?v(-4.68,14.03,6.06):v(4.65,15.16,5.65)
  reach(sh,el,hand,wrist,v(sx*1.3,-1,-.25))
  keep(pad);turn(pad,-2,-sx*8,0)
  keep(hand)
  const finger=(which,num=1)=>b(which+'Finger_'+k+'0'+num)
  alignHand(hand,finger('Middle'),finger('Index'),finger('Pinky'),R?v(.81,-.34,.79):v(-.32,-.3,1.2),R?v(.27,1,0):v(-1,.3,0))
 }
 const g=gun.scene.getObjectByName('MRF_Ctrl_Main_SkinPoint')
 const rest=new T.Group()
 root.add(rest);rest.add(gun.scene)
 gun.scene.position.set(0,0,0)
 root.updateMatrixWorld(true)
 const base=pos(g),r=get(g)
 gun.scene.position.copy(base.negate())
 rest.quaternion.copy(rot(0,3,-107)).multiply(r.invert())
 rest.scale.setScalar(31.5)
 rest.position.set(-3.48,13.25,6.42)
 rest.updateMatrixWorld(true)
}
function alignHand(wrist,middle,index,pinky,dir,cross){
 const frame=(d,a)=>{
  d.normalize();const z=d.clone().cross(a).normalize()
  return q().setFromRotationMatrix(new T.Matrix4().makeBasis(d,z.clone().cross(d),z))
 }
 const old=frame(pos(middle).sub(pos(wrist)),pos(index).sub(pos(pinky)))
 const next=frame(dir,cross)
 set(wrist,next.multiply(old.invert()).multiply(get(wrist)))
}

const dir=process.argv[2]
async function load(id) {
  const src=readFileSync(join(dir,id+'.glb'))
  const length=src.readUInt32LE(12)
  const data=JSON.parse(src.toString('utf8',20,20+length))
  // Restore textures from their original bytes in export.py after posing.
  data.materials=data.materials.map(({name})=>({name:id+'_'+name}))
  delete data.textures
  delete data.images
  src.fill(32,20,20+length)
  src.write(JSON.stringify(data),20)
  const asset=await new GLTFLoader().parseAsync(src.buffer.slice(src.byteOffset,src.byteOffset+src.length),'')
  if(asset.animations.length){
    const mixer=new T.AnimationMixer(asset.scene)
    const clip=asset.animations[0]
    mixer.clipAction(clip).play()
    mixer.setTime(clip.duration*.25)
  }
  asset.scene.updateMatrixWorld(true)
  return asset
}

// Move complete components in case-local axes, with the base on the deck.
// A single primitive carries the small loose lid, the seat and the rear cases.
function fitCase(g,first,end,unwind,yaw,size,x,z){
  const rotate=new T.Matrix4().makeRotationY(unwind*deg)
  const bounds=new T.Box3(),point=v()
  const {position,normal}=g.attributes
  for(let i=first;i<end;i++){
    bounds.expandByPoint(point.fromBufferAttribute(position,i).applyMatrix4(rotate))
  }
  const center=bounds.getCenter(v())
  const tr=new T.Matrix4().makeRotationY(yaw*deg).setPosition(x,deckY,z)
  tr.scale(size.divide(bounds.getSize(v())))
  tr.multiply(new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z)).multiply(rotate)
  const normals=new T.Matrix3().getNormalMatrix(tr)
  for(let i=first;i<end;i++){
    point.fromBufferAttribute(position,i).applyMatrix4(tr)
    position.setXYZ(i,point.x,point.y,point.z)
    point.fromBufferAttribute(normal,i).applyNormalMatrix(normals)
    normal.setXYZ(i,point.x,point.y,point.z)
  }
}

function footrest(stack){
  // SM_ArmoryGhostCrate / Standard_6. Reuse a complete closed rear case
  // under the boot. The sloping foreground lid only leans against its front.
  if(stack.attributes.position.count!==4696)throw Error('Unexpected armory stack topology')
  const first=1401,end=1982
  const section=i=>i>=3&&i<191?1:i>=191&&i<632?2:i>=first&&i<end?3:0
  const box=new T.BufferGeometry()
  const indices=[],lowerTier=[],triangles=stack.index.array
  for(let j=0;j<triangles.length;j+=3){
    const a=triangles[j],b=triangles[j+1],c=triangles[j+2]
    if(section(a)!==section(b)||section(a)!==section(c))throw Error('Armory case boundaries changed')
    if(section(a)===3)indices.push(a-first,b-first,c-first)
    // Keep all the supporting cases. Unload the three upper cases to open
    // the view over the parapet without changing the seat or footrest.
    if(a<2375||a>=4118)lowerTier.push(a,b,c)
  }
  for(const [key,attr] of Object.entries(stack.attributes)){
    const n=attr.itemSize
    box.setAttribute(key,new T.BufferAttribute(attr.array.slice(first*n,end*n),n,attr.normalized))
  }
  stack.setIndex(lowerTier)
  box.setIndex(indices)
  fitCase(box,0,end-first,30.5,8,v(7.1,caseHeight,9.4),-5.72,6.34)
  // Set the seat back enough to clear the tucked shin and heel.
  fitCase(stack,191,632,24,0,v(7.5,9.39,4.15),-.65,.08)
  fitCase(stack,3,191,-21.8,13,v(7.7,5.16,7.8),-4.1,14.66)
  return mergeGeometries([stack,box])
}

function freezeProps(parent,source,include=()=>true) {
  source.updateMatrixWorld(true)
  source.traverse(mesh=>{
    if(!mesh.isMesh||!include(mesh.material.name))return
    // The upright spare leaned against the removed tier. The two rifles
    // inside the open box stay with the front of the set.
    if(mesh.material.name==='crates_Gun'&&mesh.geometry.attributes.position.count===1278)return
    const g=mesh.geometry.clone()
    const {normal,position}=g.attributes
    if(mesh.isSkinnedMesh){
      const point=v(),end=v()
      for(let i=0;i<position.count;i++){
        point.fromBufferAttribute(position,i)
        end.fromBufferAttribute(normal,i).add(point)
        mesh.applyBoneTransform(i,point)
        mesh.applyBoneTransform(i,end).sub(point).normalize()
        position.setXYZ(i,point.x,point.y,point.z)
        normal.setXYZ(i,end.x,end.y,end.z)
      }
      g.deleteAttribute('skinIndex')
      g.deleteAttribute('skinWeight')
    }
    g.deleteAttribute('uv1')
    g.applyMatrix4(mesh.matrixWorld)
    const stack=mesh.material.name==='crates_Standard_6'&&position.count>1000
    parent.add(new T.Mesh(stack?footrest(g):g,mesh.material))
  })
}

const scene=new T.Scene()
const man=await load('marine'),rifle=await load('rifle')
const actor=new T.Group(),gun=new T.Group()
actor.name='Raynor'
actor.add(man.scene)
scene.add(actor)
seated(actor,man,rifle,gun)
const weapon=new T.Group()
weapon.name='C14'
freezeProps(weapon,gun)
scene.add(weapon)

const crates=await load('crates')
const stack=new T.Group()
stack.add(crates.scene)
stack.rotation.y=40*deg
stack.scale.setScalar(36)
crates.scene.position.set(-1.425,0,-2.735)
// Only the crate stack, open lid, spare rifles and partitions. No second actor.
freezeProps(scene,stack,name=>['crates_Standard_6','crates_Gun'].includes(name))
const far=new T.Group()
far.name='Stores'
scene.add(far)
for(const [name,x,z,size,turn] of [['right',32,-16,23,-36],['left',-40,-15,24,-22]]){
  const {scene:props}=await load(name)
  props.rotation.y=turn*deg
  props.scale.setScalar(size)
  props.updateMatrixWorld(true)
  const bounds=new T.Box3().setFromObject(props,true),center=bounds.getCenter(v())
  props.position.set(x-center.x,-bounds.min.y,z-center.z)
  freezeProps(far,props)
}

// Node provides Blob.arrayBuffer(), GLTFExporter expects its FileReader wrapper.
globalThis.FileReader??=class {
  readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onloadend()})}
}
scene.updateMatrixWorld(true)
const output=await new GLTFExporter().parseAsync(scene,{binary:true,trs:true})
writeFileSync(join(dir,'pose.glb'),new Uint8Array(output))
