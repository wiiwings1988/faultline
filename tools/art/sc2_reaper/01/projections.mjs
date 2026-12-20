// PLACEHOLDER_SC2. Local analysis drawings only; never ship the reference rig.
import {Box3,Vector3} from 'three'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {writeFile,mkdir} from 'node:fs/promises'
import {frame,nodeCount,indices,durations} from './source.mjs'

const wings=process.argv.includes('--wings')
const out=new URL('../../../../output/Reaper-01/',import.meta.url)
await mkdir(out,{recursive:true})
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
const W=2136,H=1944,w=666,h=501,k=316,canvas=createCanvas(W,H),g=canvas.getContext('2d')
const ink='#192d3c',blue='#155db5',orange='#b85315',green='#007864',quiet='#526779'
const rgb=[[58,126,204],[46,167,148],[224,134,61],[106,131,159],[173,189,202],[225,183,83]]
const part=bone=>/Fin_/.test(bone)?5:/Pod_|Back/.test(bone)?2:/Hand_R|4arm_R/.test(bone)?0:/Hand_L|4arm_L/.test(bone)?1:/Hip|Leg|Shin|Foot/.test(bone)?3:4
const wingPart=bone=>/^OutterFin_/.test(bone)?0:/^BackFin_|^Pod_|^Bone_Back/.test(bone)?2:/Hand_|4arm_/.test(bone)?1:/Hip|Leg|Shin|Foot/.test(bone)?3:4
const V=(...xs)=>new Vector3(...xs)
const light=V(-.51,.68,.57).normalize()
const fill=(x,y,a,b,c)=>{g.fillStyle=c;g.fillRect(x,y,a,b)}
function label(text,x,y,size,color=ink,bold=false,align='left'){
  g.fillStyle=color
  g.font=(bold?'700 ':'400 ')+size+'px Han'
  g.textAlign=align;g.textBaseline='middle'
  g.fillText(text,x,y)
}
const stand=frame('Stand'),base=stand.box.getCenter(V()),size=stand.box.getSize(V())
const packSize=f=>new Box3().setFromPoints(f.vertices.filter(v=>[2,5].includes(part(v.bone))).map(v=>v.point)).getSize(V())
const f=x=>x.toFixed(3)
function tile(slot,[title,clip,t,az,el,only]){
  const data=frame(clip,t)
  const x=48+(slot%3)*686,y=171+Math.floor(slot/3)*552
  const a=az*Math.PI/180,e=el*Math.PI/180
  const left=V(Math.cos(a),0,-Math.sin(a))
  const up=V(-Math.sin(e)*Math.sin(a),Math.cos(e),-Math.sin(e)*Math.cos(a))
  const look=V(Math.cos(e)*Math.sin(a),Math.sin(e),Math.cos(e)*Math.cos(a))
  const centre=clip==='Stand'?base:data.box.getCenter(V())
  function project(p){
    const v=p.clone().sub(centre)
    return V(w/2+k*v.dot(left),h/2-k*v.dot(up),k*v.dot(look))
  }
  fill(x,y,w,h,'#e3eaed')
  for(let i=-9;i<=9;i++){
    fill(x+w/2+i*k/10,y,1,h,'#d4dfe3')
    if(i>=-7&&i<=7)fill(x,y+h/2+20+i*k/10,w,1,'#d4dfe3')
  }
  if(!el&&clip==='Stand')fill(x,y+project(stand.box.min).y,w,2,'#9eb3be')
  const pts=data.vertices.map(({point,bone})=>Object.assign(project(point),{part:(wings?wingPart:part)(bone)}))
  // Orthographic depth buffer. Color is determined by the dominant joint.
  const image=g.createImageData(w,h),pixels=image.data,depth=new Float32Array(w*h).fill(-Infinity)
  for(let i=0;i<indices.length;i+=3){
    const A=pts[indices[i]],B=pts[indices[i+1]],C=pts[indices[i+2]]
    const region=B.part===C.part?B.part:A.part
    if(only&&!only.includes(region))continue
    const dx=B.x-A.x,dy=B.y-A.y,ex=C.x-A.x,ey=C.y-A.y,area=dx*ey-ex*dy
    if(Math.abs(area)<1e-5)continue
    const normal=V(dx,-dy,B.z-A.z).cross(V(ex,-ey,C.z-A.z)).normalize()
    const gain=.62+.53*Math.max(0,normal.dot(light))+.04*normal.y
    const xmax=Math.min(w-1,Math.ceil(Math.max(A.x,B.x,C.x)))
    const ymax=Math.min(h-1,Math.ceil(Math.max(A.y,B.y,C.y)))
    for(let v=Math.max(0,Math.floor(Math.min(A.y,B.y,C.y)));v<=ymax;v++){
      for(let u=Math.max(0,Math.floor(Math.min(A.x,B.x,C.x)));u<=xmax;u++){
        const j=((u+.5-A.x)*ey-(v+.5-A.y)*ex)/area
        const l=((v+.5-A.y)*dx-(u+.5-A.x)*dy)/area,m=1-j-l
        if(Math.min(l,m,j)<0)continue
        const z=A.z*m+B.z*j+C.z*l,idx=v*w+u
        if(z<depth[idx])continue
        depth[idx]=z
        const edge=Math.min(j,l,m)<.014?.83:1
        for(let c=0;c<3;c++)pixels[idx*4+c]=rgb[region][c]*gain*edge
        pixels[idx*4+3]=255
      }
    }
  }
  const plate=createCanvas(w,h)
  plate.getContext('2d').putImageData(image,0,0)
  g.drawImage(plate,x,y)
  if(wings||only||clip==='Attack'||clip==='Spell')for(const [name,p] of data.joints){
    const gun=name.startsWith('Ref_Weapon_')
    if(wings){
      if(!/^OutterFin_[LR]$/.test(name))continue
    }else{
      if(gun&&only&&!only.includes(0))continue
      if(!gun&&!(only?.includes(2)&&/^Pod_[LR]$/.test(name)))continue
    }
    const pos=project(p)
    g.beginPath();g.arc(x+pos.x,y+pos.y,9,0,Math.PI*2)
    g.strokeStyle='#fff';g.lineWidth=6;g.stroke()
    g.strokeStyle=ink;g.lineWidth=2.4;g.stroke()
  }
  fill(x,y,w,43,'#d6e2e8')
  label('0'+(slot+1),x+14,y+23,20,blue,true)
  label(title,x+59,y+23,23,ink,true)
  label(clip+(clip==='Bind'?'':'   '+f(t)+' s'),x+w-14,y+23,19,quiet,false,'right')
}
async function page(key,heading,subtitle,rows,footer){
  fill(0,0,W,H,'#f8f9f7')
  label(heading,48,53,43,ink,true)
  label(subtitle,49,115,24,quiet)
  label('REAPER     /     01      +      '+key.toUpperCase(),W-48,53,24,blue,true,'right')
  const keyColors=wings?[['外鳍',blue],['前臂与枪',green],['舱与后鳍',orange]]:[['右手与枪',blue],['左手与枪',green],['双舱与鳍',orange]]
  for(const [i,[word,c]] of keyColors.entries()){
    const x=1470+i*210;fill(x,104,24,20,c);label(word,x+36,115,23,c,true)
  }
  fill(48,148,W-96,3,ink)
  rows.forEach((row,i)=>tile(i,row))
  fill(48,1803,W-96,2,ink)
  label(footer,48,1844,26,ink,true)
  label('项目内已有参考模型   /   只读结构测量   ·   各格均为正投影，每格 0.1 模型单位。颜色标示主导骨，左右按角色自身。',48,1903,22,quiet)
  label('PLACEHOLDER_SC2',W-48,1903,20,quiet,true,'right')
  await writeFile(new URL('Reaper-01-'+key+'.png',out),canvas.toBuffer('image/png'))
}
if(wings){
  const poses=[['待机','Stand',0,180,40],['行进','Walk',.333,180,40],['投弹','Spell',.198,-135,30]]
  const rows=[]
  const spans=[]
  for(const [title,clip,t,az,el] of poses){
    rows.push([title+' · 挂载',clip,t,az,el],[title+' · 隐去外鳍',clip,t,az,el,[1,2,3,4]],
      [title+' · 外鳍与转轴',clip,t,az,el,[0]])
    const pose=frame(clip,t)
    const after=new Box3().setFromPoints(pose.vertices.filter(v=>wingPart(v.bone)===2).map(v=>v.point))
    spans.push(title+'  '+f(packSize(pose).x)+' → '+f(after.getSize(V()).x))
  }
  await page('Wings','死神    /    飞羽分件可行性','同帧正投影。蓝色为可分离候选，白圈为外鳍原轴。中栏只隐去外鳍，尚未设计空槽。',rows,
    '背包在模型 X 轴上的宽度    '+spans.join('       '))
}else{
await page('Structure','死神    /    原模结构底图','待机首帧，保留武器及背包。统一比例，手臂与背包拆分图仍在装配位置。',[
  ['正面','Stand',0,0,0],['角色左侧','Stand',0,90,0],['背面','Stand',0,180,0],
  ['角色右侧','Stand',0,-90,0],['顶部','Stand',0,0,90],['背包与舱轴','Stand',0,180,24,[2,5]],
  ['前斜俯视 40°','Stand',0,35,40],['后斜俯视 40°','Stand',0,-145,40],['前臂、双枪与枪口','Stand',0,15,18,[0,1]]
], '含装备    宽  '+f(size.x)+'     高  '+f(size.y)+'     深  '+f(size.z)+'             双舱轴距  '+f(stand.joints.get('Pod_L').distanceTo(stand.joints.get('Pod_R')))+'            '+nodeCount+' 个蒙皮关节     /     '+indices.length/3+' 个三角面')
await page('Motion','死神    /    动作空间','同一把标尺，动作页按各帧中心平移。白圈标枪口或舱轴。片段取姿不代表局内已触发。',[
  ['行进','Walk',.333,-32,9],['射击 · 双手抬起','Attack',0,30,10],['投弹 · 右臂上举','Spell',.198,-30,4],
  ['起跳','Jump Start',.401,180,8],['空中收拢','Jump',.2,180,8],['落地展开','Jump End',.524,180,8],
  ['落地 · 舱与鳍','Jump End',.524,180,8,[2,5]],['投弹 · 双枪净空','Spell',.198,0,0,[0,1]],['狙杀退场','Death Silentkill',1.3,-24,22]
], '背包与鳍的横向投影宽度          待机  '+f(packSize(stand).x)+'            空中  '+f(packSize(frame('Jump',.2)).x)+'            落地  '+f(packSize(frame('Jump End',.524)).x)+'            以上为指定时刻的外廓，非碰撞半径')
}
console.log('Reaper: reference sheets',Object.keys(durations).length,'clips')
