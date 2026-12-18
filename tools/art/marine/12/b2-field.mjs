// PLACEHOLDER_SC2 • local static art review. No game build, exported rig or
// animation clips. Run from the workspace root with Node and the local GLBs.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createCanvas,GlobalFonts,ImageData} from '@napi-rs/canvas'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'
import {units} from '../../../showcase/catalog.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'
import {PLACEHOLDER_SC2} from '../../../showcase/units/sc2-reference.mjs'

const fitting=process.argv.includes('--fit')
const directory='output/Marine-12/B2'+(fitting?'/fit':'')
await mkdir(directory,{recursive:true})
const model=units.marine12.models.high,bytes=await readFile(model)
const rig=await localRig()
const asset=new Marine12Stage(await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''))
const marine=new Marine12Motion(asset,rig)
const candidatePath='assets/units/marine/12/Marine-12-B2.glb'
const candidate=fitting?await readFile(candidatePath):null
const variant=fitting?new Marine12Stage(await new GLTFLoader().parseAsync(
  candidate.buffer.slice(candidate.byteOffset,candidate.byteOffset+candidate.length),'')):null
const b2=fitting?new Marine12Motion(variant,rig):null
const {cos,sin,PI,hypot,abs,min,max,round,ceil,floor}=Math
const rear=2.343,front=rear-PI,elevation=.70
const shots=[
  ['待机 · 前斜俯',0,1.30,front,'1.30'],
  ['待机 · 后斜俯',0,1.30,rear,'1.30'],
  ['跨步',1,.15,rear,'0.15'],
  ['点射',2,11/60,front,'11/60'],
  ['倒地',3,1.20,rear,'1.20']
]
const tint=['#21598d','#c16a24'],paper='#f1f2ef',ink='#142e43',soft='#506a7a'
const subtle='#c2ced1',light='#e4e9e8',overlap='#a6b5bc'
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
const vec=()=>new Vector3()
const hash=data=>createHash('sha256').update(data).digest('hex')
const tags=['empty','upper','legs','waist','gun','guard','helmet']

// On the reference, the right hand and the gun share one bone. Resolve
// welded connected components so glove and gun never get counted as one.
function sizes(geometry){
  const pos=geometry.attributes.position,keys=new Map()
  const root=Array.from({length:pos.count},(_,i)=>i)
  function id(i){
    while(root[i]!==i){root[i]=root[root[i]];i=root[i]}
    return i
  }
  const merge=(i,j)=>{root[id(i)]=id(j)}
  for(let i=0;i<pos.count;i++){
    const key=vec().fromBufferAttribute(pos,i).toArray().map(n=>round(n*1e5)).join('/')
    if(keys.has(key))merge(i,keys.get(key))
    else keys.set(key,i)
  }
  const ix=geometry.index.array
  for(let i=0;i<ix.length;i+=3){merge(ix[i],ix[i+1]);merge(ix[i],ix[i+2])}
  const counts=new Map()
  for(let i=0;i<ix.length;i+=3){
    const k=id(ix[i]);counts.set(k,(counts.get(k)??0)+1)
  }
  return i=>counts.get(id(i))
}
const groups=new WeakMap()
function region(mesh,own){
  if(groups.has(mesh))return groups.get(mesh)
  const geo=mesh.geometry,ix=geo.index.array,{position,skinIndex,skinWeight}=geo.attributes
  const tris=new Uint8Array(ix.length/3)
  const count=!own?sizes(geo):null
  const part=[mesh,mesh.parent].map(o=>o.name)
  const gun=part.includes('rifle'),shield=part.some(key=>key==='mount'||key==='shield')
  const vertices=new Uint8Array(position.count)
  for(let i=0;i<vertices.length;i++){
    let k=0
    for(let n=1;n<4;n++)if(skinWeight.getComponent(i,n)>skinWeight.getComponent(i,k))k=n
    const bone=mesh.skeleton.bones[skinIndex.getComponent(i,k)].name
    vertices[i]=shield||/^Shield/.test(bone)?5:
      (gun||(!own&&bone==='BoneHandR'&&count(i)===80))?4:
      bone==='BoneHead'?6:/^Bone(Leg|Calf|Foot)/.test(bone)?2:
      /^(Root|BoneWaist|BoneHip)/.test(bone)?3:1
  }
  for(let i=0;i<ix.length;i+=3){
    const a=vertices[ix[i]],b=vertices[ix[i+1]],c=vertices[ix[i+2]]
    tris[i/3]=b===c?b:a
  }
  groups.set(mesh,tris)
  return tris
}

function project(root,own,yaw){
  const cx=cos(yaw),sx=sin(yaw),cy=cos(elevation),sy=sin(elevation)
  const chunks=[],p=vec()
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
  root.updateMatrixWorld(true)
  root.traverseVisible(node=>{
    if(!node.isMesh)return
    const g=node.geometry,pts=new Float64Array(3*g.attributes.position.count)
    const parts=region(node,own)
    for(let i=0;i<pts.length;i+=3){
      node.getVertexPosition(i/3,p).applyMatrix4(node.matrixWorld)
      const x=p.x*cx+p.z*sx,z=p.z*cx-p.x*sx,y=z*sy-p.y*cy
      pts[i]=x;pts[i+1]=y;pts[i+2]=z*cy+p.y*sy
      x0=min(x0,x);x1=max(x1,x);y0=min(y0,y);y1=max(y1,y)
    }
    chunks.push({pts,ix:g.index.array,parts})
  })
  return {chunks,x0,x1,y0,y1}
}

const frames=shots.map(([title,clip,time,yaw,clock])=>{
  const key=referenceClips[clip].key
  rig.sample(clip,time)
  marine.sample(key,time,false)
  b2?.sample(key,time,false)
  const a=fitting?project(asset.root,true,yaw):project(rig.root,false,yaw)
  const b=project(fitting?variant.root:asset.root,true,yaw)
  const x0=min(a.x0,b.x0),x1=max(a.x1,b.x1),y0=min(a.y0,b.y0),y1=max(a.y1,b.y1)
  return {title,key,time,yaw,clock,subjects:[a,b],x0,y0,x1,y1,width:x1-x0,height:y1-y0}
})
b2?.dispose();variant?.dispose()
marine.dispose();asset.dispose();rig.dispose()

// All positions are in the reference's world frame. Use a single shared
// crop origin for a pair and a single pixels-per-unit value for all ten.
const ppm=4*floor(min(...frames.map(f=>min(479/f.width,371/f.height)))/4)
const ss=3
function raster({chunks},rect){
  const {w,h,cx,cy,scale}=rect
  const z=new Float32Array(w*h).fill(-Infinity)
  const labels=new Uint8Array(w*h),masks=new Uint8Array(w*h),tone=new Uint8Array(w*h)
  for(const {pts,ix,parts} of chunks){
    const p=new Float64Array(pts.length)
    for(let i=0;i<p.length;i+=3){
      p[i]=(pts[i]-cx)*scale+w*.5;p[i+1]=(pts[i+1]-cy)*scale+h*.5;p[i+2]=pts[i+2]*scale
    }
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
      const x=p[a],y=p[a+1],d=p[a+2]
      const u=p[b]-x,v=p[b+1]-y,t=p[b+2]-d
      const s=p[c]-x,r=p[c+1]-y,q=p[c+2]-d
      const area=u*r-v*s
      if(abs(area)<1e-7)continue
      const left=max(0,ceil(x+min(0,u,s))),right=min(w-1,floor(x+max(0,u,s)))
      const top=max(0,ceil(y+min(0,v,r))),bottom=min(h-1,floor(y+max(0,v,r)))
      const nx=v*q-t*r,ny=t*s-u*q
      const diffuse=(-nx*.43-ny*.64+area*.64)*Math.sign(area)/hypot(nx,ny,area)
      const part=parts[i/3],shade=round(146+94*max(0,diffuse))
      for(let j=top;j<=bottom;j++)for(let k=left;k<=right;k++){
        const e=((k-x)*r-(j-y)*s)/area,f=((j-y)*u-(k-x)*v)/area
        if(e<0||f<0||e+f>1)continue
        const off=j*w+k,depth=d+t*e+q*f
        masks[off]|=1<<part
        if(depth<=z[off])continue
        z[off]=depth;labels[off]=part;tone[off]=shade
      }
    }
  }
  const visible=Array(tags.length).fill(0),uncovered=Array(tags.length).fill(0)
  let total=0,guardOverLegs=0,guardOnly=0,upperAlone=0
  for(let i=0;i<labels.length;i++)if(labels[i]){
    visible[labels[i]]++;total++
    if(labels[i]===5&&(masks[i]&(1<<2)))guardOverLegs++
    if(masks[i]===(1<<5))guardOnly++
    if(masks[i]&((1<<1)|(1<<6)))upperAlone++
    for(let t=1;t<tags.length;t++)if(masks[i]&(1<<t))uncovered[t]++
  }
  const report=counts=>Object.fromEntries(tags.slice(1).map((tag,k)=>[tag,counts[k+1]/scale**2]))
  return {z,labels,tone,visible:report(visible),uncovered:report(uncovered),total:total/scale**2,
    guardOverLegs:guardOverLegs/scale**2,guardOnly:guardOnly/scale**2,upperAlone:upperAlone/scale**2}
}
function measure(frame){
  const rect={cx:(frame.x0+frame.x1)/2,cy:(frame.y0+frame.y1)/2,
    w:(ceil(frame.width*ppm)+8)*ss,h:(ceil(frame.height*ppm)+8)*ss,scale:ppm*ss}
  const layers=frame.subjects.map(s=>raster(s,rect))
  const data=layers.map(({total,visible,uncovered,guardOverLegs,guardOnly,upperAlone},i)=>{
    const {x0,x1,y0,y1}=frame.subjects[i]
    return {x0,x1,y0,y1,width:x1-x0,height:y1-y0,total,visible,uncovered,upper:visible.upper+visible.helmet,
      legs:visible.legs,guard:visible.guard,guardOverLegs,guardOnly,withoutGuard:total-guardOnly,
      upperAlone,legsAlone:uncovered.legs}
  })
  const differences=Object.fromEntries(['upper','legs','guard','total','withoutGuard','upperAlone','legsAlone']
    .map(k=>[k,100*(data[1][k]/data[0][k]-1)]))
  return {rect,layers,data,differences}
}
for(const f of frames){
  Object.assign(f,measure(f))
  delete f.subjects
}
const viewport={width:1920,height:1080}
const zoom=max(viewport.width/1060,min(viewport.width/630,viewport.height/(1450*sin(elevation))))
const pxm=14*zoom,step=28*zoom
const data={
  sources:[PLACEHOLDER_SC2.live,PLACEHOLDER_SC2.fall,model,...(fitting?[candidatePath]:[])],
  sha256:[hash(await readFile(PLACEHOLDER_SC2.live)),hash(await readFile(PLACEHOLDER_SC2.fall)),hash(bytes),...(fitting?[hash(candidate)]:[])],
  elevation,yaw:{rear,front},display:{ppm,ss,viewport,zoom,pxm,spacing:step},
  method:'Shared native joint poses. Orthographic raster. Both use 14 map units/m. Areas in projected m². Visible is depth-tested; uncovered is each region rendered alone. Upper = chest, head, back, arms and gloves. Legs = thigh, calf, foot. Relative change in %. Waist, gun and guard separate. Shield mount included. guardOverLegs counts visible shield pixels on the standalone leg projection. guardOnly counts the shield outside the rest of the silhouette.',
  frames:frames.map(({title,key,time,yaw,data,differences})=>({title,key,time,yaw,...(fitting?{B:data[0],B2:data[1]}:{original:data[0],B:data[1]}),differences}))
}
await writeFile(directory+'/field.json',JSON.stringify(data,null,2))

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
GlobalFonts.registerFromPath('/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf','DIN')
const base=tint.map(rgb),neutral=rgb(overlap)
function silhouettes(frame){
  const {rect:{w,h},layers:[a,b]}=frame
  const canvases=[]
  for(let k=0;k<3;k++){
    const pixels=new Uint8ClampedArray(4*w*h)
    const map=k===0?a:b
    const mix=fitting?[null,rgb('#365ca1'),rgb('#b8b3ac'),rgb('#6d7179'),rgb('#8c8984'),rgb('#275195'),rgb('#f0b144')]:k===0?
      [null,base[0],rgb('#6f9dbf'),rgb('#6d8190'),rgb('#253f58'),rgb('#96c0dd'),rgb('#cedee9')]:
      [null,base[1],rgb('#dea275'),rgb('#7a7270'),rgb('#46382e'),rgb('#f5bd83'),rgb('#f6d7b6')]
    for(let i=0;i<w*h;i++){
      const at=4*i
      if(k===2){
        const present=a.labels[i],other=b.labels[i]
        if(!present&&!other)continue
        const c=present&&other?neutral:present?base[0]:base[1]
        pixels[at]=c[0];pixels[at+1]=c[1];pixels[at+2]=c[2];pixels[at+3]=255
        continue
      }
      const t=map.labels[i]
      if(!t)continue
      const shade=map.tone[i]/193
      let outline=false,seam=false,relief=0
      for(const d of [-1,1,w,-w]){
        if(!map.labels[i+3*d])outline=true
        if(map.labels[i+2*d]!==t||map.z[i]-map.z[i+2*d]>13)seam=true
        relief+=min(1,max(0,(map.z[i+d*12]-map.z[i]-12)/35))
      }
      const factor=outline?.50:seam?.65:shade*(1-relief*.085)
      const c=mix[t]
      for(let j=0;j<3;j++)pixels[at+j]=c[j]*factor
      pixels[at+3]=255
    }
    const layer=createCanvas(w,h)
    layer.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
    canvases.push(layer)
  }
  frame.images=canvases
}
for(const frame of frames)silhouettes(frame)
function board(width,height){
  const sheet=createCanvas(width,height),g=sheet.getContext('2d')
  g.lineCap='round';g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
  function fill(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
  function line(x,y,xx,yy,color=subtle,stroke=1.6,dash=[]){
    g.lineWidth=stroke;g.strokeStyle=color;g.setLineDash(dash)
    g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke();g.setLineDash([])
  }
  function text(label,x,y,size,color=ink,align='left',face='Han',bold=false){
    g.font=size+'px '+face;g.textBaseline='middle';g.textAlign=align;g.fillStyle=color
    if(bold){g.lineWidth=.043*size;g.strokeStyle=color;g.strokeText(label,x,y)}
    g.fillText(label,x,y)
  }
  function stamp(frame,kind,x,y,magnification=ppm){
    const panel=frame.images[kind]
    const k=magnification/(ss*ppm),w=k*panel.width,h=k*panel.height
    g.drawImage(panel,x-w*.5,y-h*.5,w,h)
  }
  function cross(x,y,d=5){
    line(x-d,y,x+d,y,'#b1c1c7',1.2);line(x,y-d,x,y+d,'#b1c1c7',1.2)
  }
  function key(x,y,title,color,size){
    fill(x,y-size*.42,size*.85,size*.85,color)
    text(title,x+size*1.28,y,size,soft)
  }
  fill(0,0,width,height,paper)
  return {fill,line,text,stamp,key,cross,save:name=>writeFile(directory+'/'+name+'.png',sheet.toBuffer('image/png'))}
}
const pct=n=>(n>0?'+':n<0?'-':'')+abs(n).toFixed(1)+'%'
const frontAttack=frames[3].data
const guardFraction=frontAttack.map(v=>100*v.guardOverLegs/v.legsAlone)

async function overview(){
  const {fill,line,text,stamp,cross,key,save}=board(3000,1900)
  const left=75,right=2925,x0=338,col=(right-x0)/5
  fill(left,45,10,114,tint[0])
  text('战场剪影对照',111,80,61,ink,'left','Han',true)
  text('机枪兵　 /　 '+(fitting?'12 B 与 12 B2':'原模型与 12 B')+'　 /　 俯角 40°　 /　 同一帧骨骼、同一投影比例',114,147,27,soft)
  text('风暴矿脊　·　主矿朝向与反向',right,71,32,ink,'right','Han',true)
  text('离线正交投影    /    保留枪盾    /    非游戏截图',right,140,26,soft,'right')
  line(left,199,right,199,ink,3)
  const rows=[503,910,1317]
  const words=fitting?[['原装配','12 B','前臂短盾'],['新小腿甲','12 B2','前臂短盾']]:[
    ['原模型','SC2','高盾随左肩','蓝色'],
    ['当前模型','12 B','短盾随前臂','橘色']
  ]
  for(const [k,cy] of rows.entries()){
    if(k<2){
      const [who,edition,note]=words[k],c=tint[k]
      fill(left,cy-103,61,6,c)
      text(edition,left,cy-37,61,c,'left','DIN')
      text(who,left,cy+27,33,ink,'left','Han',true)
      text(note,left,cy+83,25,soft)
    }else{
      text('原位叠合',left,cy-111,34,ink,'left','Han',true)
      key(left,cy-46,fitting?'仅 B':'仅原模',tint[0],26)
      key(left,cy+12,'轮廓重合',overlap,26)
      key(left,cy+70,fitting?'仅 B2':'仅 12 B',tint[1],26)
    }
  }
  for(const [i,f] of frames.entries()){
    const x=x0+(i+.5)*col
    line(x-col/2,221,x-col/2,1724)
    text(f.title,x,246,34,ink,'center','Han',true)
    text(f.key+'  '+f.clock+' s   /   '+(f.yaw===front?'前':'后'),x,298,24,soft,'center')
    for(const [k,y] of rows.entries()){
      cross(x-213,y-146);cross(x+213,y-146)
      cross(x-213,y+146);cross(x+213,y+146)
      stamp(f,k,x,y+32,ppm)
    }
  }
  for(const y of [331,739,1145,1547])line(left,y,right,y,y===1547?ink:subtle,y===1547?2.4:1.5)
  text('投影变化',left,247,29,ink,'left','Han',true)
  text(fitting?'B2 对 B':'12 B 对原模',left,298,23,soft)
  for(const [j,[title,id]] of [['整身含枪盾','total'],['上身可见区','upper'],['腿靴可见区','legs']].entries()){
    const y=1587+56*j
    text(title,left,y,26,j===0?ink:soft,'left','Han',j===0)
    if(j)line(x0,y-28,right,y-28,'#d5dcdb',1.2)
    for(const [i,f] of frames.entries()){
      const x=x0+(i+.5)*col
      const change=f.differences[id],bar=min(abs(change),100)*1.13
      line(x-191,y,x+37,y,'#d0d9da',7)
      line(x-77,y-11,x-77,y+11,'#90a1ab',2)
      line(x-77,y,x-77+Math.sign(change)*bar,y,change<0?tint[0]:tint[1],7)
      text(pct(change),x+180,y+1,31,j===0?ink:soft,'right','DIN')
    }
  }
  line(left,1742,right,1742,subtle,1.8)
  if(fitting){
    text('独立腿靴',left,1791,28,tint[0],'left','Han',true)
    text('去除上身与枪盾遮挡后，腿靴投影相对 B 的变化为  '+frames.map(f=>f.title+'  '+pct(f.differences.legsAlone)).join('    /    '),x0,1791,26,ink)
  }else{
  text('盾板遮挡',left,1791,28,tint[0],'left','Han',true)
  text('点射时，高盾覆盖腿靴投影的 '+guardFraction[0].toFixed(0)+'%，短盾覆盖 '+guardFraction[1].toFixed(0)+'%。只投影腿靴，12 B 的面积反而比原模小 '+abs(frames[3].differences.legsAlone).toFixed(1)+'%。',x0,1791,28,ink)
  }
  text('读图',left,1850,25,soft)
  text('上身含头、胸背和双臂，腿靴从大腿算起。可见区按最前表面计，受遮挡影响，不能直接推断三维体积。',x0,1850,25,soft)
  text('绕 Y 轴    前 -0.799    后 2.343 rad',right,1850,23,soft,'right')
  await save('field')
}
await overview()

// A second plate is an actual 1920 × 1080 pixel canvas at 100% zoom. Each
// formation member is offset by 28 world units across the facing, with an
// individual depth test per subpixel in overlaps. No sprite enlargement.
function formation(frame,kind,count){
  const {rect:{w,h,scale},layers,images,yaw,data}=frame
  const {z,labels}=layers[kind]
  const image=images[kind].getContext('2d').getImageData(0,0,w,h).data
  const offsets=Array.from({length:count},(_,i)=>{
    const amount=(i-(count-1)*.5)*step
    return [amount*cos(yaw),-amount*sin(yaw)*sin(elevation),-amount*sin(yaw)*cos(elevation)]
  })
  const width=ceil((w+1)*pxm/scale+abs(2*offsets[0][0]))+4
  const height=ceil((h+1)*pxm/scale+abs(2*offsets[0][1]))+4
  const pixels=new Uint8ClampedArray(width*height*4)
  const unit=scale/pxm,fs=6
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(x+y*width)*4
    let r=0,g=0,b=0,n=0
    for(let j=0;j<fs;j++)for(let k=0;k<fs;k++){
      let depth=-Infinity,at=-1
      const u=x+(j+.5)/fs-width/2,v=y+(k+.5)/fs-height/2
      for(const [dx,dy,dz] of offsets){
        const fx=round((u-dx)*unit+w/2),fy=round((v-dy)*unit+h/2)
        if(fx<0||fx>=w||fy<0||fy>=h)continue
        const t=fx+fy*w
        if(labels[t]&&z[t]+dz*unit>depth){depth=z[t]+dz*unit;at=t*4}
      }
      if(at>=0){r+=image[at];g+=image[at+1];b+=image[at+2];n++}
    }
    if(!n)continue
    pixels[i]=r/n;pixels[i+1]=g/n;pixels[i+2]=b/n;pixels[i+3]=255*n/fs**2
  }
  const pic=createCanvas(width,height)
  pic.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0)
  return pic
}

async function actual(){
  const sheet=createCanvas(viewport.width,viewport.height),g=sheet.getContext('2d')
  const {width,height}=viewport
  function text(s,x,y,size,c=ink,anchor='left',font='Han',bold=false){
    g.fillStyle=c;g.font=size+'px '+font;g.textAlign=anchor;g.textBaseline='middle'
    if(bold){g.strokeStyle=c;g.lineWidth=.86;g.strokeText(s,x,y)}
    g.fillText(s,x,y)
  }
  function line(x,y,a,b,c=subtle,size=1.25){
    g.lineWidth=size;g.strokeStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()
  }
  g.fillStyle=paper;g.fillRect(0,0,width,height)
  g.fillStyle=tint[0];g.fillRect(61,44,6,82)
  text('战场视距下的单兵与四人小组',89,65,39,ink,'left','Han',true)
  text('风暴矿脊   /   40° 斜俯   /   全员持枪带盾   /   离线等比投影',90,113,21,soft)
  text('1920 × 1080   /   100%',1857,69,30,tint[0],'right','DIN')
  text('请以原图大小查看，排版缩放会改变显示尺寸。',1857,113,19,soft,'right')
  line(60,159,1860,159,ink,2)
  const start=245,pitch=(1860-start)/4
  text('同帧对照',63,212,22,ink,'left','Han',true)
  for(const [k,cy] of [433,765].entries()){
    const c=tint[k]
    g.fillStyle=c;g.fillRect(61,cy-104,39,4)
    text(fitting?(k?'12 B2':'12 B'):(k?'12 B':'SC2'),60,cy-66,39,c,'left','DIN')
    text(fitting?(k?'新小腿甲':'原装配'):(k?'当前模型':'原模型'),61,cy-24,24,ink,'left','Han',true)
    text('单兵',182,cy-85,18,soft,'center')
    text('四人',182,cy+59,18,soft,'center')
    text(k||fitting?'前臂短盾':'左肩高盾',61,cy+25,19,soft)
  }
  for(let i=0;i<4;i++){
    const frame=frames[i],x=round(start+(i+.5)*pitch)
    line(start+i*pitch,178,start+i*pitch,907)
    text(frame.title,x,196,24,ink,'center','Han',true)
    text(frame.key+'   '+frame.clock+' s    /    '+(frame.yaw===rear?'主矿朝向':'反向'),x,235,18,soft,'center')
    for(const [k,cy] of [433,765].entries()){
      const single=formation(frame,k,1),squad=formation(frame,k,4)
      const y=cy-85
      g.drawImage(single,x-floor(single.width/2),y-floor(single.height/2))
      g.drawImage(squad,x-floor(squad.width/2),cy+59-floor(squad.height/2))
      const {y0,y1}=frame.data[k]
      const a=y+(y0-frame.rect.cy)*pxm,b=y+(y1-frame.rect.cy)*pxm
      line(x+59,a,x+59,b,soft,1)
      for(const h of [a,b])line(x+53,h,x+65,h,soft,1)
      text(round(b-a)+' px',x+74,(a+b)/2,17,soft,'left','DIN')
      line(x-132,cy-15,x+132,cy-15,'#d6dcdd')
    }
  }
  for(const y of [269,600,926])line(60,y,1860,y,y===926?ink:subtle,y===926?1.8:1.2)
  text('读图',61,974,21,tint[0],'left','Han',true)
  text('同一列使用相同关节姿势。单兵旁的尺寸含枪盾，四人沿角色横向排开，相邻中心间隔 28 个战场单位。',193,974,20,ink)
  text('比例',61,1023,21,soft,'left','Han',true)
  text('按主工程常规镜头估算，两套模型统一用 14 个战场单位 / 米。图示分色用于辨认剪影，未叠加地表、照明、血条和选圈。',193,1023,20,soft)
  await writeFile(directory+'/field-1x.png',sheet.toBuffer('image/png'))
}
await actual()
