// PLACEHOLDER_SC2 • CP5 offline technical plate, metres and native joint axes.
// Run at the repository root: node tools/art/marine/12/cp5-upper.mjs
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Matrix4,Vector3} from 'three'
import {intersections,posed} from './cp5-upper-mesh.mjs'
import {drawUpper} from './cp5-upper-plate.mjs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'
import {Marine12Motion,Marine12Stage} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'

const folder='output/Marine-12/CP5/upper/'
const input='assets/units/marine/12/Marine-12-B2.glb'
await mkdir(folder,{recursive:true})
const bytes=await readFile(input),sha256=createHash('sha256').update(bytes).digest('hex')
const reference=await localRig()
const file=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const asset=new Marine12Stage(file),motion=new Marine12Motion(asset,reference)
const v=(...p)=>new Vector3(...p)
const json=(file,data)=>writeFile(folder+file+'.json',JSON.stringify(data,null,2)+'\n')
function sample(clip,t){
  const {key}=referenceClips[clip]
  reference.sample(clip,t)
  motion.sample(key,t,false)
  reference.root.updateMatrixWorld(true)
  asset.root.updateMatrixWorld(true)
  return (key==='Death'?reference.fall:reference.live).root
}
const stand=sample(0,1.30)
const mat=(root,name)=>root.getObjectByName(name).matrixWorld
const joint=(name)=>v().setFromMatrixPosition(mat(stand,name))
const R='BoneHandR',L='BoneHandL',F='BoneForeArmL'
const world=(source,anchor)=>v(...anchor.local).applyMatrix4(mat(source,anchor.bone))
const gunX=v(.922487521,.052846169,.382392535).normalize()
const gunZ=gunX.clone().cross(v(.150216395,.863365819,-.481699591)).normalize()
const gunY=gunZ.clone().cross(gunX)
const gunOrigin=joint('Ref_Weapon').addScaledVector(gunX,-1.6)
const gunToWorld=new Matrix4().makeBasis(gunX,gunY,gunZ).setPosition(gunOrigin)
const worldToGun=gunToWorld.clone().invert()
const inGun=(x,y,z)=>v(x,y,z).multiplyScalar(.001).applyMatrix4(gunToWorld)
const anchors={},standMatrices={}
function define(name,bone,point,note){
  const basis=mat(stand,bone)
  standMatrices[bone]=basis.toArray()
  anchors[name]={bone,local:point.clone().applyMatrix4(basis.clone().invert()).toArray(),
    stand:point.toArray(),gun:point.clone().applyMatrix4(worldToGun).toArray(),note}
}
// Station coordinates in mm trace Rifle.stock, Rifle.housing and Rifle.gloves
// in arms.py. Palm centres and the fore-end pressure point are distinct.
define('muzzle',R,inGun(1600,0,0),'枪口端面轴心，与 Stand 的 Ref_Weapon 对齐')
define('rearGrip',R,inGun((134+206+282+221)/4,(-175-15-20-180)/4,0),'后握把橡胶芯四角均值，即上下两端中点连线的中点')
define('trigger',R,inGun(309,-72,0),'扳机曲线的第二控制点')
define('foregrip',R,inGun((879+1050)/2,-111-37/2,0),'护木托点按四指纵向中线取 x=964.5 mm，落在中心 x=968 mm、宽 15 mm 的防滑棱底面。Z 为枪的中分面。')
define('palmR',R,inGun(141,-107,112),'右手套掌部球心')
define('palmL',L,inGun(952,-139,-103),'左手套掌部球心')
define('wristR',R,joint(R),'右手骨原点')
define('wristL',L,joint(L),'左手骨原点')
const d=joint(L).sub(joint(F)).normalize()
const out=v(1,0,0).projectOnPlane(d).normalize()
const normal=out.clone().multiplyScalar(.875).addScaledVector(d.clone().cross(out),.484).normalize()
for(const [name,t,side] of [['mountUpper',-42,'肘'],['mountLower',42,'腕']]){
  const pin=joint(F).addScaledVector(d,(186+t)*.001).addScaledVector(normal,.172)
  define(name,F,pin,'短盾座靠'+side+'侧安装柱轴心，取柱根 n=172 mm 处')
}
const gunToHand=mat(stand,R).clone().invert().multiply(gunToWorld)
const localNormal=normal.clone().transformDirection(mat(stand,F).clone().invert())
const metadata={input,sha256,source:'PLACEHOLDER_SC2',pose:'Stand',seconds:1.30,
  coordinates:'XYZ 米，世界 +X 角色左，+Y 上，+Z 前。列向量，4×4 矩阵按 Three.js 列主序平铺。world = matrixWorld(bone) × [local.x, local.y, local.z, 1]，保留原骨缩放。',
  definitions:'stand 为世界位置，local 为原生骨骼局部坐标，gun 为以枪托轴心起算的枪身坐标，+X 朝枪口、+Y 朝瞄具、+Z 朝枪右侧。枪体及后握点随右手，左手独立，座钉随左前臂。定位点是设计标记，非网格新增节点。',
  gunToWorld:gunToWorld.toArray(),gunToHandR:gunToHand.toArray(),
  muzzleDirection:{bone:R,local:gunX.clone().transformDirection(mat(stand,R).clone().invert()).toArray(),stand:gunX.toArray()},
  mountNormal:{bone:F,local:localNormal.toArray(),stand:normal.toArray()},standMatrices,anchors}
await json('anchors',metadata)

const desired=[
  [0,[0,1.3,2.5]], [1,[0,.15,.25,1/3,.45,.55,.65]],
  [2,[0,4/60,11/60,.266,.333,.466,.60,.80,.98]],
  [3,[0,.10,.23,.40,.60,1.20,1.77]]
]
const samples=[],plates={}
const palmRest=v(...anchors.palmL.gun)
const contact=v(...anchors.foregrip.gun)
for(const [clip,times] of desired)for(const t of times){
  const root=sample(clip,t),action=referenceClips[clip].key
  const current=mat(root,R).clone().multiply(gunToHand)
  const gInv=current.clone().invert()
  const palm=world(root,anchors.palmL).applyMatrix4(gInv)
  const shift=palm.clone().sub(palmRest)
  const parts=posed(asset.root)
  const highlight=[1.3,1/3,11/60,.60][clip]===t?{}:null
  const contactPairs=intersections(parts,highlight)
  const points=Object.fromEntries(Object.entries(anchors).map(([k,a])=>[k,world(root,a)]))
  const record={
    clip:action,time:t,
    anchorWorldM:Object.fromEntries(Object.entries(points).map(([k,p])=>[k,p.toArray()])),
    palmToForegripMm:palm.clone().sub(contact).multiplyScalar(1000).toArray(),
    palmShiftFromStandMm:shift.clone().multiplyScalar(1000).toArray(),shiftMm:shift.length()*1000,
    rightGripOffsetMm:points.palmR.distanceTo(points.rearGrip)*1000,
    wristSpacingMm:points.wristR.distanceTo(points.wristL)*1000,
    contactPairs
  }
  samples.push(record)
  if(highlight)plates[action]={parts,points,current,record,highlight}
}
await json('poses',{input,sha256,notes:[
  '掌心取手套掌部椭球中心。左掌减护木托点，转入当帧枪身坐标，减去 Stand 1.30 s 读数，所得向量的长度为 shiftMm。该长度不是手掌与枪表面的空隙。',
  'crossingPairs 为两件世界空间三角面间出现非零相交线的三角面对数，不表示独立问题数。忽略共面与端点相切。envelopeWorldMetres 仅为交线包围范围，不是穿入深度。',
  'gapMm 在选定部件间按顶点对三角面、边对边求最短表面间隙。固定支架、螺钉、手腕接缝不列入。手套与握持部位的交线仅作接触提示，不能直接定作穿模。只记录列明的离散姿势。'
],samples})
await drawUpper(folder,plates,samples)
motion.dispose()
reference.dispose()
asset.dispose()
