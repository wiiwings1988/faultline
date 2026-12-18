// PLACEHOLDER_SC2 • private pose input. Only the two original project suits
// are rendered. fit-plate.py streams the projection and joint data over stdout.
import {readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'

const rad=Math.PI/180
const views=[
  {name:'hero',clip:0,time:1.30,az:.39,el:.135,label:'主视角'},
  {name:'right',clip:0,time:1.30,az:-Math.PI/2,el:0,label:'角色右侧 · 水平正投影'},
  {name:'field',clip:0,time:1.30,az:-42*rad,el:40*rad,label:'前斜俯 · 40°'},
  {name:'walk',clip:1,time:.15,az:.81,el:.135,label:'跨步',stamp:'WALK   0.15 s'},
  {name:'attack',clip:2,time:11/60,az:-.99,el:.135,label:'点射',stamp:'ATTACK   11/60 s'},
  {name:'rear',clip:0,time:1.30,az:138*rad,el:40*rad,label:'后斜俯 · 40°',stamp:'STAND   1.30 s'}
]
const files={B:'assets/units/marine/12/Marine-12-B.glb',B2:'assets/units/marine/12/Marine-12-B2.glb'}
const dimensions={fit:[1000,984],poses:[1000,1060]}

async function suit(path,rig){
  const bytes=await readFile(path)
  // No browser decoders are needed to measure the geometry. Blender imports
  // all materials and textures from the original binary, not this parser.
  const loader=new GLTFLoader().register(parser=>({
    name:'FitPlateGeometry',
    beforeRoot(){
      for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
    }
  }))
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const stage=new Marine12Stage(gltf)
  return new Marine12Motion(stage,rig)
}

function pose(motion){
  const result={}
  for(const joint of motion.asset.meshes[0].skeleton.bones){
    const transform=joint.name==='Root'?joint.matrixWorld:joint.matrix
    const p=new Vector3(),q=new Quaternion(),s=new Vector3()
    transform.decompose(p,q,s)
    result[joint.name]={translation:p.toArray(),rotation:q.toArray(),scale:s.toArray()}
  }
  return result
}

function bounds(motion,{az,el}){
  const x=new Vector3(Math.cos(az),0,-Math.sin(az))
  const y=new Vector3(-Math.sin(az)*Math.sin(el),Math.cos(el),-Math.cos(az)*Math.sin(el))
  const p=new Vector3()
  let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity,floor=-.004
  for(const mesh of motion.asset.meshes){
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
      const u=p.dot(x),v=p.dot(y)
      floor=Math.min(floor,p.y-.002)
      left=Math.min(left,u);right=Math.max(right,u)
      low=Math.min(low,v);high=Math.max(high,v)
    }
  }
  return {left,right,low,high,floor}
}

async function study(){
  const rig=await localRig()
  const actors={B:await suit(files.B,rig),B2:await suit(files.B2,rig)}
  const poses={B:{},B2:{}},cameras=[]
  for(const [i,view] of views.entries()){
    rig.sample(view.clip,view.time)
    rig.root.updateMatrixWorld(true)
    const clip=referenceClips[view.clip].key
    const boxes=[]
    // No correction or fitting pass. Both suits reference the same driven
    // joints, with their own bind matrices. One camera window per pair.
    for(const key of i<3?['B','B2']:['B2']){
      const motion=actors[key]
      motion.sample(clip,view.time,false)
      motion.root.updateMatrixWorld(true)
      poses[key][clip]??=pose(motion)
      boxes.push(bounds(motion,view))
    }
    const left=Math.min(...boxes.map(p=>p.left)),right=Math.max(...boxes.map(p=>p.right))
    const low=Math.min(...boxes.map(p=>p.low)),high=Math.max(...boxes.map(p=>p.high))
    const [w,h]=i<3?dimensions.fit:dimensions.poses
    cameras.push({...view,clip,w,h,x:(left+right)/2,y:(low+high)/2,floor:Math.min(...boxes.map(p=>p.floor)),
      span:Math.max((right-left)/.90,(high-low)*w/(.875*h))})
  }
  // Keep one physical pixels-per-metre scale for the six comparison cells.
  // The three action studies also share a scale, including the rear view.
  for(const group of [cameras.slice(0,3),cameras.slice(3)]){
    const span=Math.max(...group.map(v=>v.span))
    const floor=Math.min(...group.map(v=>v.floor))
    for(const camera of group){camera.span=span;camera.floor=floor}
  }
  for(const motion of Object.values(actors)){
    motion.dispose()
    motion.asset.dispose()
  }
  rig.dispose()
  process.stdout.write(JSON.stringify({files,poses,cameras}))
}

async function publish(directory){
  const {createCanvas,GlobalFonts,loadImage}=await import('@napi-rs/canvas')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
  for(const fit of [true,false]){
    const [w,h]=fit?dimensions.fit:dimensions.poses
    const rowLabels=fit?['B','B2']:['B2']
    const side=fit?128:0,head=fit?111:116,foot=78
    const width=side+3*w,height=head+rowLabels.length*h+foot
    const canvas=createCanvas(width,height),g=canvas.getContext('2d')
    const ink='#142e43',gray='#4f6678',paper='#f1f2ef'
    function label(str,x,y,size,color=ink,mono=false,align='center'){
      g.fillStyle=color;g.font=(mono?'500 ':'700 ')+size+'px '+(mono?'Mono':'Han')
      g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y)
    }
    const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
    rect(0,0,width,height,paper)
    const columns=fit?views.slice(0,3):views.slice(3)
    for(const [col,view] of columns.entries()){
      const cx=side+w*(col+.5)
      if(fit)label(view.label,cx,head*.5,37)
      else{
        label(view.label,cx,39,35)
        label(view.stamp,cx,85,25,gray,true)
      }
      for(const [row,key] of rowLabels.entries()){
        const render=await loadImage(resolve(directory,key+'-'+view.name+'.png'))
        g.drawImage(render,side+col*w,head+row*h)
      }
    }
    if(fit){
      label('12',side*.5,head*.5,32,gray,true)
      for(const [j,key] of rowLabels.entries()){
        const color=key==='B'?'#21598d':'#a8561e'
        label(key,side*.5,head+h*(j+.5),57,color,true)
        rect(side-7,head+h*j,7,h,color)
      }
      rect(0,head+h,width,3,paper)
    }
    for(const c of [1,2])rect(side+c*w-1,head,2,rowLabels.length*h,paper)
    const bottom=height-foot/2
    label(fit?'机枪兵 12   /   同帧装配对照':'机枪兵 12 B2   /   原骨架动作',43,bottom,28,ink,false,'left')
    label(fit?'STAND   1.30 s':'WALK    /    ATTACK    /    STAND',width-46,bottom,26,gray,true,'right')
    label(fit?'各列共用机位，两排等尺。':'三帧等尺，保留整身和枪盾。',width/2,bottom,26,gray)
    const path=new URL('../../../../docs/units/marine/Marine-12-B2-'+(fit?'Fit':'Poses')+'.png',import.meta.url)
    await writeFile(path,canvas.toBuffer('image/png'))
    console.log(path.pathname)
  }
}

if(process.argv[2]==='--publish')await publish(process.argv[3])
else await study()
