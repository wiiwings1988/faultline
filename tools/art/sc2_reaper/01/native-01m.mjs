// 01M / local showcase only. 01L supplies the suit and the five original air
// clips. PLACEHOLDER_SC2 supplies unresampled joint tracks, never the old shell.
import {readFile,writeFile,rename} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {Vector3,Quaternion,Matrix4} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationMixer} from 'three'
import {REAPER_REFERENCE} from '../../../showcase/units/sc2-reference.mjs'
import {units} from '../../../showcase/catalog.mjs'
const root=new URL('../../../../',import.meta.url)
const path=p=>new URL(p,root)
const suitFile='assets/showcase/reaper/Reaper-01L.glb'
const target=path(units.reaper.models.low)
const V=(...v)=>new Vector3(...v),M=()=>new Matrix4()
const xyz=m=>V().setFromMatrixPosition(m)
const unitScale=1.565 // .294 reference shin -> .460 m
const groupNames=['ReaperGround','ReaperAir','ReaperDeath']
const clean=s=>s.replaceAll(' ','_')
async function load(file){
  const buf=await readFile(path(file))
  const n=buf.readUInt32LE(12)
  const doc=JSON.parse(buf.subarray(20,20+n))
  return {file,buf,doc,bin:buf.subarray(28+n)}
}
function matrix(node){
  if(node.matrix)return M().fromArray(node.matrix)
  return M().compose(V(...(node.translation??[0,0,0])),new Quaternion(...(node.rotation??[0,0,0,1])),V(...(node.scale??[1,1,1])))
}
function world(doc){
  const table=[]
  function descend(i,parent){
    table[i]=parent.clone().multiply(matrix(doc.nodes[i]))
    for(const n of doc.nodes[i].children??[])descend(n,table[i])
  }
  for(const i of doc.scenes[doc.scene??0].nodes)descend(i,M())
  return table
}
function trs(m){
  const p=V(),q=new Quaternion(),s=V()
  m.decompose(p,q,s)
  return {translation:p.toArray(),rotation:q.normalize().toArray(),scale:s.toArray()}
}
// The reference rest frame is used ONLY for fixed attachment offsets. No
// animation samples or generated keys are derived from this mixer.
async function calibration(src){
  const loader=new GLTFLoader().register(parser=>({name:'Bind',beforeRoot(){
    for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
  }}))
  const {scene,animations}=await loader.parseAsync(src.buf.buffer.slice(src.buf.byteOffset,src.buf.byteOffset+src.buf.byteLength),'')
  const mixer=new AnimationMixer(scene)
  mixer.clipAction(animations.find(a=>a.name==='Stand')).play()
  mixer.update(0);scene.updateMatrixWorld(true)
  const ref=name=>scene.getObjectByName(clean(name)).matrixWorld
  const hip=xyz(ref('Bone_Hip'))
  const floor=xyz(ref('Bone Foot L')).y*unitScale-.174
  const base=M().makeScale(unitScale,unitScale,unitScale).setPosition(-hip.x*unitScale,-floor,-hip.z*unitScale)
  return {base,bone:name=>base.clone().multiply(ref(name))}
}
// One mesh library; each rig gets its own transform nodes. Keep the raw bytes
// of every retained accessor, its type, interpolation and time domain.
class Bundle {
  doc={asset:{version:'2.0',generator:'Faultline / Reaper 01M',extras:{scope:'showcase',ground:'PLACEHOLDER_SC2',flight:'01L'}},
    scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],animations:[],accessors:[],bufferViews:[],buffers:[{}]}
  chunks=[];length=0;accessors=new Map();views=new Map()
  node(obj,parent){
    const i=this.doc.nodes.push(obj)-1
    if(parent==null)this.doc.scenes[0].nodes.push(i)
    else (this.doc.nodes[parent].children??=[]).push(i)
    return i
  }
  view(bytes,meta={}){
    const ix=this.doc.bufferViews.push({...meta,buffer:0,byteOffset:this.length,byteLength:bytes.length})-1
    const pad=(4-bytes.length%4)%4
    this.chunks.push(bytes,Buffer.alloc(pad));this.length+=bytes.length+pad
    return ix
  }
  access(src,index){
    const key=src.file+'#'+index
    if(!this.accessors.has(key)){
      const a=src.doc.accessors[index],v=src.doc.bufferViews[a.bufferView]
      if(a.sparse||!v||v.buffer!==0)throw Error('Unsupported accessor '+key)
      const viewKey=src.file+'@'+a.bufferView
      const off=v.byteOffset??0
      if(!this.views.has(viewKey))this.views.set(viewKey,this.view(src.bin.subarray(off,off+v.byteLength),v))
      this.accessors.set(key,this.doc.accessors.push({...a,bufferView:this.views.get(viewKey)})-1)
    }
    return this.accessors.get(key)
  }
  suit(src){
    const d=src.doc
    if(d.images?.length||d.skins?.length)throw Error('01M expects the rigid PBR suit')
    this.doc.materials=d.materials
    for(const k of ['extensionsRequired','extensionsUsed'])if(d[k])this.doc[k]=d[k]
    this.doc.meshes=d.meshes.map(m=>({...m,primitives:m.primitives.map(p=>({...p,
      indices:this.access(src,p.indices),
      attributes:Object.fromEntries(Object.entries(p.attributes).map(([k,i])=>[k,this.access(src,i)]))
    }))}))
  }
  // Default to the native live body even for an external glTF viewer.
  // The two other branches only add a visibility key on their *container*,
  // never on the joints. Stand, Walk, Attack etc. have no added channels.
  toggle(anim,index,value){
    const a=this.doc.accessors
    const clock=a.push({componentType:5126,count:1,type:'SCALAR',min:[0],max:[0],bufferView:this.view(Buffer.alloc(4))})-1
    const v=Buffer.alloc(12)
    for(let i=0;i<3;i++)v.writeFloatLE(value,4*i)
    const out=a.push({componentType:5126,count:1,type:'VEC3',bufferView:this.view(v)})-1
    const sampler=anim.samplers.push({input:clock,output:out,interpolation:'STEP'})-1
    anim.channels.push({sampler,target:{node:index,path:'scale'}})
  }
  animation(src,name,remap,branch){
    const clip=src.doc.animations.find(c=>c.name===name)
    if(!clip)throw Error(src.file+' missing '+name)
    const anim={...clip,extras:{source:branch===1?'original':'PLACEHOLDER_SC2',clip:name},
      samplers:clip.samplers.map(s=>({...s,input:this.access(src,s.input),output:this.access(src,s.output)})),
      channels:clip.channels.map(c=>{
        const idx=remap.get(c.target.node)
        if(idx===undefined)throw Error('Unbound '+name+': '+src.doc.nodes[c.target.node].name)
        return {...c,target:{...c.target,node:idx}}
      })}
    if(branch!==0){this.toggle(anim,this.roots[0],0);this.toggle(anim,this.roots[branch],1)}
    this.doc.animations.push(anim)
  }
  finish(){
    this.doc.buffers[0].byteLength=this.length
    const j=Buffer.from(JSON.stringify(this.doc)),padding=Buffer.alloc((4-j.length%4)%4,32)
    const header=Buffer.alloc(20),b=Buffer.alloc(8)
    header.write('glTF');header.writeUInt32LE(2,4)
    header.writeUInt32LE(28+j.length+padding.length+this.length,8)
    header.writeUInt32LE(j.length+padding.length,12);header.write('JSON',16)
    b.writeUInt32LE(this.length);b.write('BIN\0',4)
    return Buffer.concat([header,j,padding,b,...this.chunks])
  }
}
// The mount points do not move independently. Extend only the shoulder, neck,
// pack and stance sockets in their parent coordinates, without changing keys.
function mountTable(suit,{bone}){
  const transforms=world(suit.doc)
  const byName=new Map(suit.doc.nodes.map((n,i)=>[n.name.replace(/^R\d+_/,''),i]))
  const fixed=new Map(),sockets=new Map()
  const anchor=n=>transforms[byName.get(n)]
  const pos=n=>xyz(bone(n))
  const pelvis=pos('Bone_Hip'),delta=pelvis.clone().sub(xyz(anchor('Pelvis')))
  function socket(name,parent,translate){
    const frame=bone(parent).clone()
    const local=translate.clone().applyQuaternion(new Quaternion().setFromRotationMatrix(M().extractRotation(frame)).invert())
    local.divideScalar(V().setFromMatrixScale(frame).x)
    sockets.set(name,local.toArray())
  }
  function attach(part,joint,desired){
    const index=byName.get(part)
    if(index==null)throw Error('Missing pilot component '+part)
    const local=bone(joint).clone().invert().multiply(desired)
    fixed.set(index,{joint,local:trs(local),part})
  }
  function suitPose(k){const frame=anchor(k).clone();return frame.setPosition(xyz(frame).add(delta))}
  function shiftFrame(k,vec){
    const t=anchor(k).clone()
    return t.setPosition(xyz(t).add(vec))
  }
  attach('Pelvis','Bone_Hip',suitPose('Pelvis'))
  attach('Thorax','Bone Chest Top',suitPose('Thorax'))
  socket('Bone HEAD','Bone Chest Top',xyz(suitPose('Visor')).sub(pos('Bone HEAD')))
  attach('Visor','Bone HEAD',suitPose('Visor').setPosition(pos('Bone HEAD')))
  for(const side of ['R','L']){
    const arm='Bone Arm '+side,elbow='Bone 4arm '+side,wrist='Bone Hand '+side
    const hip='Bone Leg '+side,shin='Bone Shin '+side,ankle='Bone Foot '+side
    const key=stem=>stem+'_'+side
    const align=xyz(suitPose(key('Shoulder'))).sub(pos(arm))
    socket(arm,'Bone Chest Top',align)
    for(const [stem,joint] of [['Shoulder',arm],['Elbow',elbow],['Wrist',wrist]]){
      attach(key(stem),joint,suitPose(key(stem)).setPosition(pos(joint)))
    }
    // Gun and glove share the actual hand bone. The hand's roll must survive
    // recoil; do not infer the angle from two points on every tick.
    const grip=xyz(anchor(key('Pistol'))).sub(xyz(anchor(key('Wrist'))))
    attach(key('Pistol'),wrist,suitPose(key('Pistol')).setPosition(pos(wrist).add(grip)))
    // The boot is broader than the old boot. The offsets are static and the
    // two shins use their measured length directly, with no runtime leg IK.
    socket(hip,'Bone_Hip',V(side==='R'?-.043:.043,0,0))
    for(const [stem,joint,end] of [['Femur',hip,shin],['Shin',shin,ankle]]){
      const t=anchor(key(stem)).clone()
      const along=V(0,-1,0).transformDirection(t)
      const axis=pos(end).sub(pos(joint)).normalize()
      t.premultiply(M().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(along,axis)))
      attach(key(stem),joint,t.setPosition(pos(joint)))
    }
    const boot=anchor(key('Sole')).clone()
    // The right ankle sits about 41 mm higher in the initial staggered stance.
    // Seat it on the toe, not a per-frame ankle constraint.
    if(side==='R')boot.premultiply(M().makeRotationX(.16))
    attach(key('Sole'),ankle,boot.setPosition(pos(ankle)))
    // One original shoulder pod per side. Keep both folded fan rings, outer
    // armor and removable cartridge on that same original pivot on the ground.
    const pod='Pod_'+side
    const gimbal=suit.doc.nodes[byName.get(key('Rail'))].children[0]
    const ring=suit.doc.nodes[gimbal].children.find(i=>suit.doc.nodes[i].name.includes('U___gimbal'))
    const correction=xyz(transforms[ring]).add(delta).sub(pos(pod))
    socket(pod,'Bone Back',correction)
    for(const stem of ['Rail','Cartridge']){
      attach(key(stem),pod,shiftFrame(key(stem),delta.clone().sub(correction)))
    }
  }
  return {fixed,sockets}
}
function makeGround(bundle,suit,reference,base,{fixed,sockets},branch){
  const prefix=branch===0?'Live_':'Death_'
  const model=bundle.node({name:prefix+'Origin',...trs(base)},bundle.roots[branch])
  const joints=new Map(),remap=new Map()
  function copyRig(i,parent){
    const {name,children,rotation,scale,translation,matrix,mesh}=reference.doc.nodes[i]
    if(mesh!=null)return
    if(sockets.has(name))parent=bundle.node({name:prefix+'Mount_'+clean(name),translation:sockets.get(name)},parent)
    const j=bundle.node({name:prefix+clean(name),rotation,scale,translation,matrix},parent)
    joints.set(name,j);remap.set(i,j)
    for(const c of children??[])copyRig(c,j)
  }
  for(const i of reference.doc.scenes[0].nodes)copyRig(i,model)
  function plate(i,parent,local){
    const n=suit.doc.nodes[i]
    const j=bundle.node({name:prefix+n.name,mesh:n.mesh,...(local??trs(matrix(n)))},parent)
    for(const c of n.children??[])if(!fixed.has(c))plate(c,j)
  }
  for(const [i,{joint,local}]of fixed){
    if(!joints.has(joint))throw Error('Missing source joint '+joint)
    plate(i,joints.get(joint),local)
  }
  return remap
}
function makeAir(bundle,suit){
  const map=new Map()
  function visit(i,parent){
    const {children,...node}=suit.doc.nodes[i]
    const j=bundle.node(node,parent);map.set(i,j)
    for(const child of children??[])visit(child,j)
  }
  for(const i of suit.doc.scenes[0].nodes)visit(i,bundle.roots[1])
  return map
}
async function build(){
  const [suit,live,death]=await Promise.all([suitFile,REAPER_REFERENCE.live,REAPER_REFERENCE.death].map(load))
  const bundle=new Bundle()
  bundle.suit(suit)
  bundle.roots=groupNames.map((name,i)=>bundle.node({name,scale:i?[0,0,0]:[1,1,1]}))
  const bind=await calibration(live),mounts=mountTable(suit,bind)
  const liveNodes=makeGround(bundle,suit,live,bind.base,mounts,0)
  const airNodes=makeAir(bundle,suit)
  const deathNodes=makeGround(bundle,suit,death,bind.base,mounts,2)
  for(const clip of live.doc.animations)bundle.animation(live,clip.name,liveNodes,0)
  for(const item of units.reaper.clips)if(!item.source)bundle.animation(suit,item.key,airNodes,1)
  bundle.animation(death,'Death',deathNodes,2)
  const data=bundle.finish()
  const tmp=fileURLToPath(target)+'.tmp-'+process.pid
  await writeFile(tmp,data);await rename(tmp,target)
  console.log('01M',bundle.doc.animations.map(a=>a.name).join(' / '),data.length,'bytes')
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await build()
