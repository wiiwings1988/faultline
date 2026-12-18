// PLACEHOLDER_SC2 • offline drawings of the B2 boot in the live motion desk.
// Blender invokes this once to collect posed mesh coordinates, then with
// --compose to lay out the six transparent stills. Never modifies the GLB.
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'
import {localRig} from './local-rig.mjs'

const root=new URL('../../../../',import.meta.url)
const target=new URL('docs/units/marine/Marine-12-B2-Toes.png',root)
const walk=referenceClips.findIndex(c=>c.key==='Walk')
const period=referenceClips[walk].duration
const {min,max,abs,hypot,ceil,round}=Math
const sides=['R','L'],count=160
const width=916,height=778
const px=(p,side)=>side==='R'?p.z:-p.z
const p=new Vector3()

function eachMesh(stage,side,names,draw){
  for(const name of names){
    const item=stage.root.getObjectByName(name+side)
    if(!item)throw Error('机枪兵 12 B2 缺少脚部装配件 '+name+side)
    item.traverseVisible(node=>{if(node.isMesh)draw(node,name)})
  }
}
function lowest(stage,side){
  let floor=Infinity
  eachMesh(stage,side,['boot'],mesh=>{
    const {count}=mesh.geometry.attributes.position
    for(let i=0;i<count;i++){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
      floor=min(floor,p.y)
    }
  })
  return floor
}
function metrics(stage,motion,side,t){
  const info=motion.toeInfo?.[side]
  if(!Number.isFinite(info?.angle)||!info.pivot||!info.tip)
    throw Error('需要接入前掌实时驱动及 toeInfo 后再生成返图')
  const axis=info.tip.clone().sub(info.pivot)
  return {t,angle:info.angle,low:lowest(stage,side),tipY:info.tip.y,
    profile:hypot(axis.y,axis.z)/max(1e-8,axis.length())}
}

// The two feet are half a cycle apart. Choose one leg, keep it for all
// columns, and find the shoulder of the release curve before the next step.
function choose(history){
  const best=(arr,score)=>arr.reduce((a,b)=>score(b)>score(a)?b:a)
  const sideCandidates=sides.map(side=>{
    const frames=history[side]
    const peak=best(frames,v=>v.angle)
    const index=frames.indexOf(peak)
    const loop=frames.slice(index).concat(frames.slice(0,index))
    // Find the swing above the deck and the following low, unflexed plant.
    // Do not use a hard-coded left/right stance offset or relocate the foot.
    const up=best(loop.slice(4,round(count*.78)),v=>v.low)
    const flight=loop.indexOf(up)
    const landingRange=loop.slice(flight+3,count-5)
    const lower=best(landingRange,v=>-v.low)
    const plant=landingRange.find(v=>v.low<=max(.008,lower.low+.006)&&v.angle<max(1,peak.angle*.10))??lower
    const land=loop.indexOf(plant)
    const riseRoom=max(.015,up.low-peak.low)
    // Prefer a visible partial release while the sole rises away from the
    // floor. There is no invented intermediate angle if the solver snaps shut.
    const release=best(loop.slice(3,min(land-2,flight+1)),v=>{
      const bend=v.angle/max(.001,peak.angle)
      const air=(v.low-peak.low)/riseRoom
      return -abs(bend-.43)+.42*min(1,air/.26)+.20*v.profile-(v.low<=.003 ? .22 : 0)
    })
    const clarity=peak.angle*peak.profile+.27*release.angle*release.profile
    return {side,clarity,frames:[peak,release,plant]}
  })
  const chosen=best(sideCandidates,v=>v.clarity)
  if(chosen.frames[0].angle<=.001)throw Error('未取得有效 Walk 前掌弯折，停止出图')
  return chosen
}

function geometry(stage,side){
  const result=[]
  let left=Infinity,right=-Infinity,lo=Infinity,hi=-Infinity
  eachMesh(stage,side,['boot','shin'],(mesh,name)=>{
    const {geometry:g,material:m}=mesh
    if(Array.isArray(m))throw Error('脚部材质需要按 GLB primitive 分开')
    const a=g.attributes,positions=[],colors=[]
    const boot=name==='boot'
    for(let i=0;i<a.position.count;i++){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
      positions.push(p.x,p.y,p.z)
      colors.push(m.color.r*(a.color?.getX(i)??1),m.color.g*(a.color?.getY(i)??1),
        m.color.b*(a.color?.getZ(i)??1))
      if(boot){
        const x=px(p,side)
        left=min(left,x);right=max(right,x)
        lo=min(lo,p.y);hi=max(hi,p.y)
      }
    }
    const faces=g.index?Array.from(g.index.array):Array.from({length:a.position.count},(_,i)=>i)
    result.push({positions,colors,faces,mat:m.name,roughness:m.roughness,metalness:m.metalness})
  })
  if(!Number.isFinite(lo+hi+left+right))throw Error('未取得战靴边界')
  return {meshes:result,box:{left,right,lo,hi}}
}

async function collect(){
  const raw=await readFile(new URL('assets/units/marine/12/Marine-12-B2.glb',root))
  const asset=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
  const reference=await localRig(),stage=new Marine12Stage(asset)
  const motion=new Marine12Motion(stage,reference)
  function sample(t,enabled){
    reference.sample(walk,t)
    reference.root.updateMatrixWorld(true)
    motion.sample('Walk',t,false,enabled)
    motion.root.updateMatrixWorld(true)
    // The motion adapter owns the shared joints, including any extra toe
    // transform. Consume their current state without rebuilding the pose.
    for(const skin of new Set(stage.meshes.map(o=>o.skeleton)))skin.update()
  }
  const history={R:[],L:[]}
  for(let i=0;i<count;i++){
    const t=i*period/count
    sample(t,true)
    for(const side of sides)history[side].push(metrics(stage,motion,side,t))
  }
  const {side,frames}=choose(history),shots=[]
  const columns=[]
  for(const [col,frame] of frames.entries()){
    const rows=[]
    for(const enabled of [false,true]){
      sample(frame.t,enabled)
      const {box,meshes}=geometry(stage,side)
      const info=motion.toeInfo?.[side]
      const projection=v=>[px(v,side),v.y]
      const id=col+'-'+Number(enabled)
      shots.push({id,meshes})
      rows.push({id,box,angle:enabled?info.angle:0,
        pivot:enabled?projection(info.pivot):null,tip:enabled?projection(info.tip):null})
    }
    const x0=min(...rows.map(r=>r.box.left)),x1=max(...rows.map(r=>r.box.right))
    const title=col===0?'蹬地 · 弯折峰值':col===1?
      (frame.low>.003?'离地 · 前掌回弹':'离地过渡 · 前掌回弹'):
      (frame.low<=.01?'着地 · 下一步':'回落 · 临近地面')
    columns.push({t:frame.t,rows,cx:(x0+x1)/2,span:x1-x0,title})
  }
  // Uniform pixel scale and ground line. Only pan along the travel axis,
  // once per column. Fit the complete boot plus the lower shank even if a
  // sole extends below the nominal plane. No per-row alignment or lifting.
  const boxes=columns.flatMap(c=>c.rows.map(r=>r.box))
  const y0=min(-.067,min(...boxes.map(b=>b.lo))-.042)
  const y1=max(.81,max(...boxes.map(b=>b.hi))+.094)
  const pixelsPerMetre=min(width/(max(...columns.map(c=>c.span))+.14),height/(y1-y0))
  const cy=y0+height/(2*pixelsPerMetre)
  const meta={width,height,side,period,columns,cy,pixelsPerMetre}
  motion.dispose();stage.dispose();reference.dispose()
  process.stdout.write(JSON.stringify({meta,shots}))
}

async function compose(dir){
  const {createCanvas,GlobalFonts,loadImage}=await import('@napi-rs/canvas')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
  let data=''
  for await(const chunk of process.stdin)data+=chunk
  const {side,period,columns,cy,pixelsPerMetre:k}=JSON.parse(data)
  const ink='#142e43',paper='#f1f2ef',blue='#21598d',warm='#af541e',gray='#506a79',rule='#bac9cf'
  const left=205,top=252,pad=30,strip=72,cell=height+strip
  const W=left+3*width+pad,H=top+2*cell+89
  const page=createCanvas(W,H),g=page.getContext('2d')
  function label(s,x,y,size,c=ink,align='left',mono=false){
    g.fillStyle=c;g.textAlign=align;g.textBaseline='middle'
    g.font=(mono?'500 ':'600 ')+size+'px '+(mono?'Mono':'Han')
    g.fillText(s,x,y)
  }
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function line(x,y,u,v,c,w=1.5,dash=[]){
    g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash);g.beginPath()
    g.moveTo(x,y);g.lineTo(u,v);g.stroke();g.setLineDash([])
  }
  function ring(x,y,r,c){
    g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill()
    g.strokeStyle='#fffefa';g.lineWidth=2.3;g.stroke()
  }
  const ground=height/2+cy*k
  const foot=side==='R'?'右':'左'
  rect(0,0,W,H,paper)
  label('机枪兵 12 B2   /   前掌弯折',68,65,52)
  label('角色'+foot+'脚外侧正投影，足尖向'+foot+'。同列共用姿势与机位，只切换前掌。',70,128,28,gray)
  label('WALK   /   '+period.toFixed(3)+' s',W-65,63,31,blue,'right',true)
  ring(W-679,128,8,warm);label('弯折轴心',W-657,128,26)
  line(W-457,128,W-395,128,blue,3,[9,7]);label('Y = 0 地面',W-379,128,26)
  line(W-192,128,W-134,128,warm,3);label('前掌',W-116,128,26)
  line(53,167,W-44,167,ink,2.5)
  for(const [col,shot] of columns.entries()){
    const x=left+col*width
    label(shot.title,x+width*.5-90,211,32,ink,'center')
    label(shot.t.toFixed(4)+' s',x+width*.5+223,211,27,blue,'center',true)
    for(const [row,item] of shot.rows.entries()){
      const y=top+row*cell,c=row?warm:blue
      const image=await loadImage(join(dir,item.id+'.png'))
      rect(x,y,width,height,'#e7eceb')
      // The transparent render has no ground mesh. Keep the reference line
      // behind the boot so a penetrated or floating sole stays visible.
      rect(x,y+ground,width,height-ground,'#d9e1e2')
      line(x,y+ground,x+width,y+ground,blue,2.7,[11,8])
      g.drawImage(image,x,y)
      if(item.pivot){
        const xy=([u,v])=>[x+width/2+(u-shot.cx)*k,y+ground-v*k]
        const a=xy(item.pivot),b=xy(item.tip)
        line(...a,...b,'#fffefa',5.6)
        line(...a,...b,warm,2.8)
        ring(...a,8.4,warm);ring(...b,4.4,warm)
      }
      const mm=round(item.box.lo*10000)/10,sign=mm>0?'+':''
      label('相对弯折',x+70,y+height+35,25,gray)
      label(item.angle.toFixed(1)+'°',x+208,y+height+35,33,c,'left',true)
      label('靴底最低点',x+429,y+height+35,25,gray)
      label(sign+mm.toFixed(1)+' mm',x+width-63,y+height+35,29,ink,'right',true)
      if(col===0){
        label(row?'实时前掌':'原姿势',left/2,y+height*.5,34,c,'center')
        label(row?'ON':'OFF',left/2,y+height*.5+53,29,c,'center',true)
        line(left-5,y,left-5,y+height,c,6)
      }
    }
    if(col>0)line(x,top,x,top+2*cell-14,paper,4)
  }
  line(55,top+2*cell,W-45,top+2*cell,ink,2)
  label('角度取前掌相对战靴的实际弯折量。高度为靴底相对 Y = 0 的有符号距离，负值表示低于地面。',67,H-45,25,gray)
  label('按步态顺序排列，时间取原片段内秒数。',W-54,H-45,24,gray,'right')
  await writeFile(target,page.toBuffer('image/png'))
  console.log(target.pathname)
}

if(process.argv[2]==='--compose')await compose(process.argv[3])
else await collect()
