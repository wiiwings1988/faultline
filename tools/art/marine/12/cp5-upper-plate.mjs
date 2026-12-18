// CP5. Orthographic drafting from the actual posed B2 triangles. Colour is
// analytical; intersection lines and joint centres are drawn through surfaces.
import {createCanvas,GlobalFonts,ImageData} from '@napi-rs/canvas'
import {Vector3} from 'three'
import {writeFile} from 'node:fs/promises'
const {sin,cos,max,min,ceil,floor,hypot,abs}=Math
const v=(...a)=>new Vector3(...a)
const paper='#f1f2ef',ink='#142e43',muted='#526b79',rule='#b1c2c8'
const blue='#21598d',orange='#b4521b',teal='#10695f',alert='#cc4320'
const colors={
  armor:[181,171,156],white:[224,214,188],blue:[54,105,166],iron:[100,105,107],
  steel:[207,205,195],rubber:[63,68,72],black:[50,57,62],bore:[32,40,47],
  gold:[237,168,53],brass:[183,135,65]
}
const fonts='/System/Library/Fonts/'
GlobalFonts.registerFromPath(fonts+'Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath(fonts+'Menlo.ttc','Mono')
const sheet=createCanvas(3000,1900),g=sheet.getContext('2d')
function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function text(s,x,y,size=26,color=ink,align='left',font='Han',bold=false){
  g.textAlign=align;g.textBaseline='middle';g.font=(bold?'700 ':'500 ')+size+'px '+font
  g.fillStyle=color
  if(bold&&font==='Han'){g.strokeStyle=color;g.lineWidth=.027*size;g.strokeText(s,x,y)}
  g.fillText(s,x,y)
}
const mono=(s,x,y,size,color=ink,align='center')=>text(s,x,y,size,color,align,'Mono')
function path(p,c=rule,w=1.8){
  g.beginPath();g.lineCap='round';g.lineJoin='round';g.strokeStyle=c;g.lineWidth=w
  g.moveTo(...p[0]);for(const a of p.slice(1))g.lineTo(...a)
  g.stroke()
}
function dot(p,r,color){g.beginPath();g.arc(...p,r,0,2*Math.PI);g.fillStyle=color;g.fill()}
function mark(p,x,y,t,side='left',color=teal){
  const s=side==='left'?-1:1,pts=[p,[x+s*48,y],[x+s*12,y]]
  path(pts,'#fcfcf9ed',5);path(pts,color,2)
  dot(p,10,paper);dot(p,7,color);dot(p,2.4,paper)
  text(t,x,y,25,ink,side,'Han',true)
}
function section(x,y,code,title){
  mono(code,x,y,28,teal,'left')
  text(title,x+69,y,33,ink,'left','Han',true)
}

export function draw(parts,keys,az,el,x,y,width,height,options={}){
  const right=v(cos(az),0,-sin(az))
  const eye=v(sin(az)*cos(el),sin(el),cos(az)*cos(el))
  const up=eye.clone().cross(right)
  const triangles=keys.flatMap(k=>parts[k])
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const {pts} of triangles)for(const p of pts){
    const a=p.dot(right),b=-p.dot(up)
    x0=min(x0,a);x1=max(x1,a);y0=min(y0,b);y1=max(y1,b)
  }
  const cx=options.center?.dot(right)??(x0+x1)*.5
  const cy=options.center?-options.center.dot(up):(y0+y1)*.5
  const ppm=options.ppm??min((width-16)/(x1-x0),(height-16)/(y1-y0))
  const project=p=>[x+width/2+(p.dot(right)-cx)*ppm,y+height/2+(-p.dot(up)-cy)*ppm]
  const ss=2,w=width*ss,h=height*ss
  const depth=new Float32Array(w*h).fill(-Infinity),ids=new Uint8Array(w*h)
  const shade=new Uint8Array(w*h),rgb=Object.values(colors),lookup=Object.keys(colors)
  const cache=new Map()
  function screen(p){
    if(!cache.has(p)){
      const [a,b]=project(p)
      cache.set(p,[(a-x)*ss,(b-y)*ss,p.dot(eye)*ppm*ss])
    }
    return cache.get(p)
  }
  for(const {pts,color} of triangles){
    const [a,b,c]=pts.map(screen)
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2],d=dx*ey-ex*dy
    if(abs(d)<.000001)continue
    const nx=dy*ez-ey*dz,ny=ex*dz-ez*dx
    const light=max(0,(.58*d-.48*nx-.65*ny)*Math.sign(d)/hypot(nx,ny,d))
    const l=112+139*light,tag=lookup.indexOf(color)+1||1
    const left=max(0,ceil(min(a[0],b[0],c[0]))),end=min(w-1,floor(max(a[0],b[0],c[0])))
    const top=max(0,ceil(min(a[1],b[1],c[1]))),base=min(h-1,floor(max(a[1],b[1],c[1])))
    for(let j=top;j<=base;j++)for(let i=left;i<=end;i++){
      const s=((i-a[0])*ey-(j-a[1])*ex)/d,t=((j-a[1])*dx-(i-a[0])*dy)/d
      if(s<0||t<0||s+t>1)continue
      const off=i+j*w,z=a[2]+s*dz+t*ez
      if(z<=depth[off])continue
      depth[off]=z;ids[off]=tag;shade[off]=l
    }
  }
  const rgba=new Uint8ClampedArray(4*w*h)
  for(let i=0;i<ids.length;i++){
    if(!ids[i])continue
    const color=rgb[ids[i]-1]
    let k=shade[i]/204
    for(const d of [-1,1,w,-w]){
      if(!ids[i+2*d]||depth[i]-depth[i+2*d]>12)k*=.73
      if(depth[i+12*d]-depth[i]>15)k*=.87
    }
    for(let c=0;c<3;c++)rgba[4*i+c]=k*color[c]
    rgba[4*i+3]=255
  }
  const image=createCanvas(w,h)
  image.getContext('2d').putImageData(new ImageData(rgba,w,h),0,0)
  const g=options.context??sheet.getContext('2d')
  g.drawImage(image,x,y,width,height)
  if(options.segments){
    g.save();g.beginPath();g.rect(x,y,width,height);g.clip()
    for(const [col,weight] of [['#fff8e5',5.3],[alert,3.1]]){
      g.beginPath();g.lineWidth=weight;g.strokeStyle=col
      for(const [a,b] of options.segments){
        g.moveTo(...project(a));g.lineTo(...project(b))
      }
      g.stroke()
    }
    g.restore()
  }
  return project
}
const sample=(samples,clip,t)=>samples.find(f=>f.clip===clip&&abs(f.time-t)<.00001)

export async function drawUpper(folder,plates,samples){
  const stand=plates.Stand,walk=plates.Walk,fall=plates.Death
  rect(0,0,3000,1900,paper)
  rect(78,54,12,110,teal)
  text('B2 上肢装配   /   握枪与短盾',122,84,57,ink,'left','Han',true)
  text('两只手分别跟随左右手骨，枪随右手，盾与盾座随左前臂。保留原骨架动作，未做握点校正。',124,153,29,muted)
  mono('MARINE   /   CP5',2921,78,34,blue,'right')
  text('离线姿势投影    ·    '+samples.length+' 个取样时刻',2921,148,26,muted,'right')
  path([[78,206],[2922,206]],ink,3)
  path([[1660,232],[1660,1775]])
  section(78,263,'01','持枪定位    /    待机 1.30 秒')
  section(1703,263,'02','短盾装配    /    沿左前臂外侧观察')
  const p=draw(stand.parts,Object.keys(stand.parts),.39,.135,286,308,1150,584)
  for(const [key,x,y,s,caption] of [
    ['wristR',235,612,'right','右腕轴'],['palmR',235,724,'right','右掌心'],
    ['rearGrip',481,887,'right','后握把中心'],['trigger',677,904,'left','扳机'],
    ['foregrip',1166,907,'left','护木托点'],['muzzle',1503,789,'left','枪口'],
    ['wristL',1477,540,'left','左腕轴'],['palmL',1477,654,'left','左掌心']
  ])mark(p(stand.points[key]),x,y,caption,s,key.startsWith('wrist')?orange:teal)
  text('橙点是腕轴，绿点为设计定位点。枪口取 Ref_Weapon，掌心取手套的掌部球心。',81,967,25,muted)
  const cuff=draw(stand.parts,['cuffL','gripL'],1.36,.29,1703,329,490,482)
  mark(cuff(stand.points.mountUpper),2209,428,'肘侧座孔')
  mark(cuff(stand.points.mountLower),2209,625,'腕侧座孔')
  draw(stand.parts,['shield','mount','cuffL','gripL'],1.36,.29,2411,329,486,482)
  text('卸下盾座与盾板',1947,867,27,ink,'center','Han',true)
  text('带盾装配',2654,867,27,ink,'center','Han',true)
  const pitch=stand.points.mountUpper.distanceTo(stand.points.mountLower)*1000
  text('两座孔中心距 '+pitch.toFixed(0)+' mm。安装柱根沿前臂轴距肘心 144 和 228 mm。',1703,929,25,muted)
  text('盾板外面的大紧固件与内侧两处装配点分开记录。',1703,968,25,muted)
  path([[78,1010],[2922,1010]],ink,2.4)
  section(78,1065,'03','左掌相对护木的偏移    /    毫米')
  section(1703,1065,'04','硬件交线    /    局部放大')
  const columns=[102,453,666,850,1040,1247,1477]
  rect(78,1115,1540,59,'#dbe4e6')
  ;['片段','秒','沿枪轴','向瞄具','向枪右侧','总偏移','左手套离枪'].forEach((item,i)=>
    text(item,columns[i],1145,24,ink,i?'center':'left','Han',true))
  const selected=[['Stand',1.30,'待机'],['Walk',.15,'跨步'],['Walk',1/3,'跨步'],
    ['Attack',11/60,'点射'],['Attack',.6,'点射'],['Death',.10,'倒地']]
  selected.forEach(([key,t,cn],index)=>{
    const row=sample(samples,key,t)
    const y=1216+index*65
    const values=[t,...row.palmShiftFromStandMm,row.shiftMm,row.contactPairs.gripL_rifle.gapMm]
    text(cn+'  /  '+key,columns[0],y,25,ink)
    values.forEach((x,i)=>{
      const coord=i>0&&i<4
      const s=abs(x)>.049?(coord&&x>0?'+':'')+x.toFixed(i===0?3:1):'0.0'
      mono(s,columns[i+1],y,26,i===4?teal:ink)
    })
    path([[78,y+32],[1618,y+32]],rule,1.2)
  })
  text('以待机 1.30 秒的掌心相对位置为零点。总偏移含沿枪滑动，不能当成手套离枪距离。',81,1627,25,muted)
  text('离枪距离取左手套与枪表面最小距离。0 表示两者接触或相交，不能证明握姿正确。',81,1672,25,muted)
  text('倒地 0.10 秒时左手套已离枪，右手与枪仍由同一根骨骼驱动。',81,1717,25,muted)
  function detail(study,parts,cross,x,az,el,size){
    const {envelopeWorldMetres:[a,b]}=study.record.contactPairs[cross]
    const center=v(...a).lerp(v(...b),.5)
    rect(x,1115,580,395,'#e3e9e9')
    draw(study.parts,parts,az,el,x,1115,580,395,{center,ppm:size,segments:study.highlight[cross]})
  }
  detail(walk,['shield','mount','rifle','cuffL'],'shield_rifle',1703,.83,.24,1100)
  detail(fall,['pauldronL','shield','mount','cuffL'],'pauldronL_shield',2322,1.24,.2,865)
  text('跨步 1/3 秒   ·   短盾与枪身',1993,1555,25,ink,'center','Han',true)
  text('倒地 0.60 秒   ·   左肩甲与短盾',2612,1555,25,ink,'center','Han',true)
  text('跨步取样 7 帧均见盾枪交线，待机与点射取样未见。',1703,1627,25,muted)
  text('倒地 0.40、0.60、1.20、1.77 秒左肩甲与短盾相交。',1703,1672,25,muted)
  text('另见跨步 0.45 秒右肩甲与头盔相交，需从右侧复看。',1703,1717,25,muted)
  path([[78,1782],[2922,1782]],ink,2.5)
  text('判读边界',79,1841,25,teal,'left','Han',true)
  text('红线是两件三角面的空间交线，包含被遮挡部分。腕环、握持和肘部套接另看。仅覆盖列明的姿势，未判断全动作净空或局内可见程度。',260,1841,25,muted)
  await writeFile(folder+'upper.png',sheet.toBuffer('image/png'))
}
