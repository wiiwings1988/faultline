// CP5 shield feasibility drawing, not a runtime model. Front body axes, m.
import {createCanvas} from '@napi-rs/canvas'
import {readFile,writeFile} from 'node:fs/promises'
import {Matrix4, Vector3, Box3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {posed,bvh,cross} from './cp5-upper-mesh.mjs'
import {draw} from './cp5-upper-plate.mjs'
const dir='output/Marine-12/CP5/'
const load=async f=>JSON.parse(await readFile(dir+f,'utf8'))
const a=await load('upper/anchors.json'),study=await load('shield-study.json')
const source=await localRig(),buf=await readFile(a.input)
const model=new Marine12Stage(await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),''))
const actor=new Marine12Motion(model,source)
const sheet=createCanvas(3000,1900),ctx=sheet.getContext('2d')
const paper='#f1f2ef',ink='#142e43',muted='#4d6275',rule='#b9c7d0',blue='#21598d',orange='#a25620',red='#ae3216'
function block(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function text(s,x,y,size=28,c=ink,align='left',font='Han',weight=500){
  ctx.font=weight+' '+size+'px '+font;ctx.textAlign=align;ctx.textBaseline='middle'
  ctx.fillStyle=c;ctx.fillText(s,x,y)
}
const v=(...p)=>new Vector3(...p),m=()=>new Matrix4()
const elbow=v(...a.standMatrices.BoneForeArmL.slice(12,15))
const along=v(...a.anchors.wristL.stand).sub(elbow).normalize()
const n=v(...a.mountNormal.stand)
const local=m().fromArray(a.standMatrices.BoneForeArmL).invert()
  .multiply(m().makeBasis(along.clone().cross(n).normalize(),along,n).setPosition(elbow))
const centre=m().makeTranslation(0,.186,0),rotate=m().makeRotationY(-80*Math.PI/180)
const trial=rotate.clone().multiply(centre).multiply(m().makeScale(1,450/482,1)).multiply(centre.clone().invert())
function modify(tris,xf){
  return tris.map(({pts})=>{
    const moved=pts.map(p=>p.clone().applyMatrix4(xf))
    return {pts:moved,color:'brass',box:new Box3().setFromPoints(moved)}
  })
}
block(0,0,3000,1900,paper)
block(78,46,9,111,blue)
text('左前臂短盾    /    只转安装面会怎样',111,81,53,ink,'left','Han',700)
text('同一姿势与镜头。金色为试算范围，红线为盾板或支座与其他部件相交的位置，含被遮住的交线。',113,153,27,muted)
text('机枪兵 12 B2    /    离线几何推演',2920,76,29,blue,'right')
text('原模型、安装孔和动作均未改动',2920,145,26,muted,'right')
block(78,205,2844,3,ink)
const poses=[
  [0,1.30,'Stand','待机    /    1.30 秒',.97,.16],
  [1,1/3,'Walk','跨步    /    0.333 秒',1.24,.24],
  [3,1/60,'Death','倒地起始    /    0.017 秒',1.25,.24]]
for(const [i,[clip,t,key,label,az,el]] of poses.entries()){
  source.sample(clip,t);actor.sample(key,t,false)
  source.root.updateMatrixWorld(true);model.root.updateMatrixWorld(true)
  const joint=actor.slot.source.root.getObjectByName('BoneForeArmL')
  const origin=joint.matrixWorld.clone().multiply(local),inv=origin.clone().invert()
  const original=posed(model.root,true)
  const center=v(0,.186,.08).applyMatrix4(origin)
  const start=368+853*i
  text(label,start+409,261,32,ink,'center','Han',700)
  const other=Object.keys(original).filter(k=>!['mount','shield','cuffL'].includes(k))
  const inView=['shield','mount','cuffL','gripL','pauldronL','bicepL','rifle','breast','collar','helmet','hips','belt','thighL','shinL','bootL','hipL']
  for(const j of [0,1]){
    const parts={...original}
    for(const item of ['mount','shield']){
      const xf=j===0?m():origin.clone().multiply(item==='mount'?rotate:trial).multiply(inv)
      parts[item]=modify(original[item],xf)
    }
    const hardware=bvh([...parts.shield,...parts.mount]),segments=[]
    for(const k of other)cross(hardware,bvh([...parts[k]]),segments)
    const top=309+j*506
    block(start,top,820,484,'#e3eaed')
    draw(parts,inView,az,el,start,top,820,484,{center,ppm:645,context:ctx,segments})
  }
}
text('现有 B2',82,516,37,blue,'left','Han',700)
text('原方向',82,585)
text('482 mm',82,638,30,muted,'left','Mono')
text('试算',82,1012,37,orange,'left','Han',700)
text('绕前臂转 -80°',82,1081)
text('450 mm',82,1134,30,muted,'left','Mono')
block(78,1345,2844,2,ink)
const table=[[0,482],[0,450],[-80,482],[-80,450]]
const labels=['角度 / 板长','待机','跑动','点射','倒地','有交线的取姿数']
const xx=[82,553,798,1028,1257,1602]
for(const [i,t] of labels.entries())text(t,xx[i],1405,27,muted,i?'center':'left')
for(const [i,[angle,length]] of table.entries()){
  const r=study.summary.find(s=>s.angle===angle&&s.length===length)
  block(78,1447+i*78,1718,1,rule)
  const values=[angle+'° / '+length+' mm',...Object.values(r.byClip),r.frames+' / '+study.frames.length]
  for(const [j,val] of values.entries())text(String(val),xx[j],1484+i*78,29,i===3?orange:ink,j?'center':'left','Mono')
}
text('为何保留现有盾座',1890,1404,34,ink,'left','Han',700)
text('试算方案绕开了跨步时的枪身，但盾面转向后下方。',1890,1480,28)
text('在倒地最初的 1/60 秒和 2/60 秒，盾仍与左腿相交。',1890,1540,28,red)
text('先按相交位置试改盾边和座架，尽量保留正面防护方向。',1890,1600,28)
text('本图未改造安装孔，也没有模拟连接强度或动态净空。',1890,1694,26,muted)
block(78,1787,2844,2,ink)
text('每秒取 60 个姿势并补取关键点。倒地前 1.8 秒同样取样，后段另取 5 点。只统计盾板、支座和其他分件的交线，排除安装臂甲的固定配合。',80,1840,26,muted)
await writeFile(dir+'shield-study.png',sheet.toBuffer('image/png'))
actor.dispose();model.dispose();source.dispose()
