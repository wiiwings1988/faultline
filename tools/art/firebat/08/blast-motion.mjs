// PLACEHOLDER_SC2. Rebuild with node tools/art/firebat/08/blast-motion.mjs --write
// Export only motion, ground clearances and our 07 part assignments.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,Box3,Group,LoopOnce,Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {buildPack} from '../07/model/pack.mjs'
import {buildLegs} from '../07/model/legs.mjs'
import {buildArm} from '../07/model/arms.mjs'

const reference='assets/placeholder-sc2/terran/models/firebat_death.glb'
const root='assets/units/firebat/07/'
const load=async path=>{
  const b=await readFile(path)
  const loader=new GLTFLoader().register(parser=>({name:'Fragments',beforeRoot(){
    for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
  }}))
  return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
}
const names={
  head:'Unit_Terran_Firebat_Head01',chest:'Unit_Terran_Firebat_Torso01',
  tankR:'Object14',tankL:'Object15',
  armR:'Unit_Terran_Juggernaut_Shoulder_R01',upperL:'Unit_Terran_Juggernaut_Shoulder_L01',
  wristL:'Unit_Terran_Juggernaut_Wrist_L01',guardL:'Unit_Firebat_Guard_L02',hoseL:'Object03',
  waist:'Unit_Terran_Firebat_Waist01',buckler:'MarauderMesh_01',
  legR:'Object01',legL:'Unit_Terran_Firebat_01'
}
const parts=Object.keys(names)
const hz=60,frames=160,precision=10000

// The 07 low LOD batches both tanks into the chest. Recover the separate
// pieces at their bind coordinates using the original builders, including
// hard seams and duplicate vertices, as in 07/model/leg-parts.mjs.
const key=p=>p.toArray().map(n=>Math.round(Math.fround(n)*1e6)).join(',')
function membership(root){
  const keys=new Set(),p=new Vector3()
  root.updateWorldMatrix(true,true)
  root.traverse(o=>{
    if(!o.isMesh)return
    const a=o.geometry.attributes.position
    for(let i=0;i<a.count;i++)keys.add(key(p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld)))
  })
  return keys
}
async function layout(){
  const {scene}=await load(root+'Firebat-07-Low.glb')
  const ids=JSON.parse(await readFile(root+'leg-parts.json','utf8'))
  const pack=new Group()
  pack.position.y=-1.49
  buildPack(pack,{})
  const right=membership(pack.getObjectByName('Pack.R')),left=membership(pack.getObjectByName('Pack.L'))
  const pelvis=buildLegs(new Group(),{}).getObjectByName('Pelvis')
  const buckler=membership(pelvis.getObjectByName('Pelvis • guard'))
  // Include the front buckle plates. Rear plate and lateral hoses stay
  // with the belt. The left recessed outer guard detaches from its nozzle.
  for(const o of pelvis.children){
    if(!o.isMesh)continue
    o.geometry.computeBoundingBox()
    if(o.geometry.boundingBox.min.z>.2)for(const k of membership(o))buckler.add(k)
  }
  const arm=new Group(),guard=new Set()
  buildArm(arm,{},1)
  const cuff=arm.getObjectByName('Auxiliary')
  for(const o of cuff.children){
    if(o.name!=='Inset')continue
    const a=o.children[0].geometry.attributes.position
    let radius=0
    for(let i=0;i<a.count;i++)radius=Math.max(radius,Math.hypot(a.getX(i),a.getZ(i)))
    if(radius>.35)for(const k of membership(o))guard.add(k)
  }
  function part(o,i,p){
    const joint=o.parent.name
    if(o.name.startsWith('Flex_'))return o.name.startsWith('Flex_L_')?'hoseL':'armR'
    if(joint==='Chassis'){
      const k=key(p)
      return right.has(k)?'tankR':left.has(k)?'tankL':'chest'
    }
    if(joint==='F07'){
      const leg=Number(ids[o.userData.name??o.name][i])
      return leg?(leg%2?'legR':'legL'):buckler.has(key(p))?'buckler':'waist'
    }
    if(joint==='Helmet')return 'head'
    if(joint.startsWith('Louvre_'))return 'chest'
    if(joint==='Cast_iron_shell'||joint==='Upper_L')return 'upperL'
    if(joint==='Elbow_L')return guard.has(key(p))?'guardL':'wristL'
    if(['Cobalt_shell','Upper_R','Elbow_R'].includes(joint)||joint.startsWith('Petal_'))return 'armR'
    throw Error('火蝠爆裂分件未登记 '+joint)
  }
  let map=''
  const p=new Vector3()
  scene.traverse(o=>{
    if(!o.isMesh)return
    const {position}=o.geometry.attributes,ix=o.geometry.index.array,base=map.length
    for(let i=0;i<position.count;i++)map+=parts.indexOf(part(o,i,p.fromBufferAttribute(position,i))).toString(16)
    for(let i=0;i<ix.length;i+=3){
      const id=map[base+ix[i]]
      if(id!==map[base+ix[i+1]]||id!==map[base+ix[i+2]])throw Error('跨片三角面 '+o.name+' '+i)
    }
  })
  for(const [i,label] of parts.entries())if(!map.includes(i.toString(16)))throw Error('缺少分件 '+label)
  return map
}

function take(gltf,name){
  const {scene,animations}=gltf
  const clip=animations.find(c=>c.name===name)
  const mixer=new AnimationMixer(scene)
  const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
  const sample=t=>{
    action.time=t
    mixer.update(0)
    scene.updateMatrixWorld(true)
  }
  sample(0)
  const pieces=parts.map(part=>{
    const bone=scene.getObjectByName(names[part])
    const bind=bone.matrixWorld.clone().invert()
    const points=[],box=new Box3()
    scene.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return
      const index=mesh.skeleton.bones.indexOf(bone)
      const {position,skinIndex}=mesh.geometry.attributes
      for(let i=0;i<position.count;i++){
        if(skinIndex.getX(i)!==index)continue
        const pt=mesh.applyBoneTransform(i,new Vector3().fromBufferAttribute(position,i)).applyMatrix4(mesh.matrixWorld)
        box.expandByPoint(pt)
        points.push(pt.applyMatrix4(bind))
      }
    })
    if(!points.length)throw Error('参考碎片缺少几何 '+part)
    const start=box.getCenter(new Vector3())
    // Both tank origins are on the floor. Use their physical centres so
    // the retained angular motion never swings a tank around the actor.
    return {bone,points,start,local:start.clone().applyMatrix4(bind),
      inverse:bone.getWorldQuaternion(new Quaternion()).invert(),rows:[]}
  })
  for(let frame=0;frame<=frames;frame++){
    sample(frame/hz)
    for(const {bone,points,start,local,inverse,rows} of pieces){
      const e=bone.matrixWorld.elements
      let bottom=Infinity
      for(const p of points)bottom=Math.min(bottom,e[1]*p.x+e[5]*p.y+e[9]*p.z+e[13])
      const d=local.clone().applyMatrix4(bone.matrixWorld).sub(start)
      const q=bone.getWorldQuaternion(new Quaternion()).multiply(inverse).normalize()
      rows.push([d.x,d.y,d.z,q.x,q.y,q.z,q.w,bottom])
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  const tracks=pieces.map(({rows})=>{
    // Match the first ground contact after the initial arc. Preserve later
    // bounces while removing tiny aliasing in the source contact surface.
    let apex=0
    for(let i=1;i<rows.length;i++)if(rows[i][1]>rows[apex][1])apex=i
    // Different source fragments settle at slightly different clearances.
    // Remove that bias before detecting touchdown, including on the cuff.
    const baseline=Math.max(0,rows[frames][7])
    for(const [i,row] of rows.entries())row[7]=i===frames?0:Math.max(0,row[7]-baseline-.006)
    let hit=apex+1
    while(hit<frames&&rows[hit][7]>.026)hit++
    return {apex,hit,data:rows.flat().map(n=>Math.round(n*precision))}
  })
  return {name,tracks}
}

const src=await load(reference)
const profile={source:'PLACEHOLDER_SC2',hz,frames,precision,parts,names,map:await layout(),
  clips:['Death','Death 01','Death 02'].map(name=>take(src,name))}
const result=JSON.stringify(profile)
if(process.argv.includes('--write')){
  await writeFile(root+'Firebat-07-Blast.json',result+'\n')
  console.log('Firebat 07 ·',profile.parts.length,'pieces ·',profile.map.length,'vertices ·',
    profile.clips.map(c=>c.name).join(' / '),'·',result.length,'bytes')
}else process.stdout.write(result)
