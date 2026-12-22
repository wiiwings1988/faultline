// Dimensioned shop drawing from the profiles in layout.mjs. This step has
// no mesh, reference character, camera capture or generated model as input.
import {writeFile} from 'node:fs/promises'
import {createCanvas, GlobalFonts} from '@napi-rs/canvas'
import {Euler,Vector3} from 'three'
import {mount,shoulder,elbow,strike,layout} from './layout.mjs'

const parts=layout()
const colour={
  joint:0x555764,steel:0x92949a,edge:0xdbddd9,light:0xf1e2ce,plate:0xd6cabe,
  brass:0xebac58,team:0x326ae6,navy:0x1b3981,bolt:0x78736c,slot:0x202129,
  rubber:0x2c303a,decal:0xfff3d8,
}
const V=(...v)=>new Vector3(...v)
const rad=Math.PI/180
function corners([y,x,z,w,d,c]){
  const a=w/2,b=d/2
  return [[-a+c,b],[a-c,b],[a,b-c],[a,-b+c],[a-c,-b],[-a+c,-b],[-a,-b+c],[-a,b-c]]
    .map(([i,j])=>V(x+i,y,z+j))
}
function rings(part){
  if(part.profile)return part.profile.map(corners)
  if(part.r){
    const {segments:n,from,to,r}=part
    const normal=V(...to).sub(V(...from)).normalize()
    const a=V(0,0,1),b=V().crossVectors(normal,a)
    return [from,to].map(p=>Array.from({length:n},(_,i)=>{
      const ang=2*Math.PI*i/n
      return V(...p).addScaledVector(a,Math.cos(ang)*r).addScaledVector(b,Math.sin(ang)*r)
    }))
  }
  const {p,dimensions:[w,h,d],cut:c,rotation}=part
  const rot=new Euler(...rotation.map(a=>rad*a))
  const rows=c ? [[-h/2,w-2*c,d-2*c,0],[-h/2+c,w,d,c],[h/2-c,w,d,c],[h/2,w-2*c,d-2*c,0]]
    : [[-h/2,w,d,0],[h/2,w,d,0]]
  return rows.map(([y,x,z,k])=>corners([y,0,0,x,z,k]).map(v=>v.applyEuler(rot).add(V(...p))))
}
const supersample=2
function elevation(azimuth,elevation,scale,spread=false){
  const w=450*supersample,h=640*supersample
  const image=createCanvas(w,h),ctx=image.getContext('2d')
  const rgb=ctx.createImageData(w,h),px=rgb.data,depth=new Float32Array(w*h).fill(-1e4)
  const geomOwner=new Uint16Array(w*h)
  const az=azimuth*rad,el=elevation*rad
  const x=V(Math.cos(az),0,-Math.sin(az))
  const z=V(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
  const y=V().crossVectors(z,x)
  const light=V(-.42,-.73,.58).normalize(),glint=light.clone().add(V(0,0,1)).normalize()
  const tones=paint=>[colour[paint]>>16,(colour[paint]>>8)&255,colour[paint]&255]
  const py=spread?247:109
  function project(p,offset=0){
    const v=p.clone().add(V(0,py+offset,0))
    return V(w*.5+v.dot(x)*scale*supersample,h*.5-v.dot(y)*scale*supersample,v.dot(z))
  }
  function triangle(a,b,c,tint,id){
    const u=b.clone().sub(a),v=c.clone().sub(a),n=V().crossVectors(u,v)
    if(Math.abs(n.z)<.001)return
    const div=1/n.z
    n.x*=scale*supersample;n.y*=scale*supersample
    n.normalize()
    if(n.z<0)n.negate()
    const value=.65+.40*Math.max(0,n.dot(light))+.11*n.z-.04*n.y
    const shine=43*Math.pow(Math.max(0,n.dot(glint)),19)
    const paint=tint.map(t=>value*t+shine)
    const l=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),r=Math.min(w-1,Math.ceil(Math.max(a.x,b.x,c.x)))
    const top=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),bot=Math.min(h-1,Math.ceil(Math.max(a.y,b.y,c.y)))
    for(let j=top;j<=bot;j++)for(let i=l;i<=r;i++){
      const dx=i+.5-a.x,dy=j+.5-a.y
      const f=(dx*v.y-dy*v.x)*div,g=(dy*u.x-dx*u.y)*div
      if(f<0||g<0||f+g>1)continue
      const k=j*w+i,d=a.z+f*u.z+g*v.z
      if(d<=depth[k])continue
      depth[k]=d;geomOwner[k]=id
      for(let ch=0;ch<3;ch++)px[k*4+ch]=paint[ch]
      px[k*4+3]=255
    }
  }
  const offset=spread?{fork:0,drive:-72,cuff:-157,hand:-273}:{fork:0,drive:0,cuff:0,hand:0}
  for(const [id,part] of parts.entries()){
    const rows=rings(part).map(row=>row.map(p=>project(p,offset[part.group])))
    const tone=tones(part.paint)
    const tri=(a,b,c)=>triangle(a,b,c,tone,id+1)
    for(const row of [rows[0],rows.at(-1)]){
      for(let i=2;i<row.length;i++)tri(row[0],row[i-1],row[i])
    }
    for(let i=1;i<rows.length;i++)for(let j=0;j<rows[i].length;j++){
      const k=(j+1)%rows[i].length,front=rows[i],rear=rows[i-1]
      tri(front[j],front[k],rear[k])
      tri(rear[j],rear[k],front[j])
    }
  }
  // A subtle contact line separates nested profiles at arm's length.
  for(let i=w;i<depth.length-w;i++){
    if(!geomOwner[i])continue
    let shade=1
    for(const d of [1,w,-1,-w]){
      if(geomOwner[i]!==geomOwner[i+d])shade=Math.min(shade,.62)
      if(depth[i+d*4]-depth[i]>3)shade*=.89
    }
    for(let j=0;j<3;j++)px[i*4+j]*=shade
  }
  ctx.putImageData(rgb,0,0)
  return image
}

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2320,H=1740
const board=createCanvas(W,H),c=board.getContext('2d')
const ivory='#ecede9',dim='#9dacbb',brass='#f1ba6f',ink='#0e161f',mint='#8ee3d4'
function text(x,y,word,size=22,tint=ivory,align='left',mono=false){
  c.font=size+'px '+(mono?'Mono':'Han')
  c.fillStyle=tint
  c.textAlign=align
  c.fillText(word,x,y)
}
function line(x,y,X,Y,stroke='#47576c',width=1,dash=[]){
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=width
  c.setLineDash(dash);c.strokeStyle=stroke;c.stroke();c.setLineDash([])
}
function axis(x,y,w,h){
  line(x-w/2,y,x+w/2,y,'#53677b',1,[12,6,2,6])
  line(x,y-h/2,x,y+h/2,'#53677b',1,[12,6,2,6])
}
function cross(x,y,tint=brass){
  c.strokeStyle=tint;c.lineWidth=2;c.beginPath();c.arc(x,y,10,0,Math.PI*2);c.stroke()
  line(x-17,y,x+17,y,tint);line(x,y-17,x,y+17,tint)
}
function measure(x,top,bottom,len){
  line(x,top,x,bottom,mint,1)
  for(const y of [top,bottom])line(x-8,y+7,x+8,y-7,mint,2)
  c.save();c.translate(x-9,(top+bottom)/2);c.rotate(-Math.PI/2)
  text(0,0,len,20,mint,'center',true);c.restore()
}
function arm(x,y,az,el,s,spread=false){
  axis(x,y,392,el===90||el===-90?267:570)
  const image=elevation(az,el,s,spread)
  c.drawImage(image,x-225,y-320,450,640)
}
c.fillStyle=ink;c.fillRect(0,0,W,H)
text(54,57,'ANVIL 07    /    03    •    GAUNTLET',22,brass,'left',true)
text(54,119,'铁卫  ·  砧式 07     液压动力拳',43)
text(W-54,59,'左臂装配设定    /    角色自身方向',23,ivory,'right')
text(W-54,109,'右臂沿人体中线镜像    ·    尺寸单位 mm    ·    设计图，不含模型返图',21,dim,'right')

const titles=['手背   正视','掌侧   背视','外侧   左视','拇指侧   右视','上视  /  击面仰视','战场前斜俯视','战场后斜俯视','安装次序']
const sub=['击面中心位于肘轴正下方','拇指扣住食指与中指','黄铜压盖锁住液压双缸','内侧靠近穿戴者，拇指向内','上、下视图沿同一横轴对正','40°   ·   队色沿前臂延伸至手背','40°   ·   队色与护腕跨视图连续','肩叉与前臂分别绕肩轴、肘轴转动']
const views=[[0,0],[180,0],[90,0],[-90,0],null,[35,40],[140,40],[65,0]]
const s=.81
for(const [i,label] of titles.entries()){
  const x=52+(i%4)*554,y=162+Math.floor(i/4)*719,cx=x+277,cy=y+362
  c.save()
  c.beginPath();c.rect(x,y,554,719);c.clip()
  const bg=c.createRadialGradient(cx,cy,5,cx,cy,449)
  bg.addColorStop(0,'#283a4b');bg.addColorStop(1,'#121e2a');c.fillStyle=bg;c.fillRect(x,y,554,719)
  for(let q=-6;q<=6;q++)line(cx+q*40.5,y+69,cx+q*40.5,y+652,'#304050',.6)
  for(let q=-7;q<=7;q++)line(x+22,cy+q*40.5,x+532,cy+q*40.5,'#304050',.6)
  text(x+26,y+47,'0'+(i+1),22,brass,'left',true);text(x+75,y+47,label,26)
  text(cx,y+691,sub[i],19,dim,'center')
  if(i===4){
    arm(cx,cy-143,0,90,s);arm(cx,cy+142,0,-90,s)
    text(x+38,cy-143,'上',18,mint)
    text(x+38,cy+142,'下',18,mint)
    cross(cx,cy+142)
  }else if(i===7){
    const ax=x+171
    arm(ax,cy,...views[i],.60,true)
    for(const [j,[tag,y0]] of [
      ['A   肩叉',143],['B   驱动缸',-193],['C   护腕',-443],['D   拳套',-646],
    ].entries()){
      const v=cy-(247+y0)*.60
      line(ax+77,v,x+350,v,brass,1.2,[5,4])
      text(x+368,v+7,tag,19,j%2?ivory:brass)
    }
  }else{
    arm(cx,cy,...views[i],s)
    if(i===0||i===2){
      const heights=[shoulder,elbow,strike].map(p=>cy-(p[1]+109)*s)
      for(const h of heights){
        line(cx+55,h,x+506,h,mint,1,[6,5]); cross(cx,h)
      }
      measure(x+486,heights[0],heights[1],'167')
      measure(x+486,heights[1],heights[2],'440')
    }
  }
  c.restore()
  c.strokeStyle='#405064';c.lineWidth=1;c.strokeRect(x+.5,y+.5,554,719)
}
text(54,1656,'左肘轴   (+'+mount[0]+', '+mount[1]+', '+mount[2]+')       左击面   (+'+mount[0]+', '+(mount[1]+strike[1])+', '+mount[2]+')',21,mint)
text(54,1702,'抬臂后击面朝前，四指收拢。两只手的拇指各自朝向胸口。',22,ivory)
for(const [i,[key,name]] of [['team','玩家色'],['plate','暖白铸甲'],['steel','铸钢击面'],['brass','黄铜压盖'],['rubber','缓冲层']].entries()){
  const x=1265+i*203
  c.fillStyle='#'+colour[key].toString(16).padStart(6,'0');c.fillRect(x,1653,41,31)
  text(x+56,1677,name,21,ivory)
}
await writeFile(new URL('../../../../docs/units/sc2_marauder/Anvil-03-Fists.png',import.meta.url),board.toBuffer('image/png'))
