// Source analysis only. Nothing here is consumed by the client or the build.
import {readFile,mkdir} from 'node:fs/promises'
import {pose,death,base} from './reference.mjs'
import {vec,stand,H,size,mesh,palette,canvas,save,origin} from './panels.mjs'
const path='docs/units/sc2_marauder/Marauder-01B-'
const d=JSON.parse(await readFile(new URL(path+'Dimensions.json',base)))
const dead=await death()
const ink='#1c2c36',muted='#556b74',detail='#65818b',accent='#a84920',teal='#106965',paper='#f2f4f1'
const W=2472,w=760,h=774,margin=72,step=784,K=424
const f=v=>v.toFixed(3)
let c,g
function text(s,x,y,sz=22,col=ink,bold=false,align='left',font='Han'){
 g.font=(bold?'bold ':'')+sz+'px '+font;g.fillStyle=col;g.textAlign=align;g.textBaseline='middle';g.fillText(s,x,y)
}
function mono(s,x,y,size=20,col=muted,align='left'){text(s,x,y,size,col,false,align,'Mono')}
function line(x,y,u,v,col,width=1,dash=[]){
 g.strokeStyle=col;g.lineWidth=width;g.beginPath();g.setLineDash(dash);g.moveTo(x,y);g.lineTo(u,v);g.stroke();g.setLineDash([])
}
function fill(x,y,dx,dy,col){g.fillStyle=col;g.fillRect(x,y,dx,dy)}
function dot(x,y,r,fg,bg='#fbfdfa',stroke=3){
 g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=bg;g.fill();g.strokeStyle=fg;g.lineWidth=stroke;g.stroke()
}
function diamond(x,y,col){
 g.save();g.translate(x,y);g.rotate(Math.PI/4);fill(-8,-8,16,16,'#fffaf2');g.strokeStyle=col;g.lineWidth=4;g.strokeRect(-8,-8,16,16);g.restore()
}
function arrow(x,y,u,v,col){
 line(x,y,u,v,col,3)
 const a=Math.atan2(v-y,u-x)
 for(const sign of [-1,1])line(u,v,u-14*Math.cos(a+sign*.48),v-14*Math.sin(a+sign*.48),col,3)
}
const centre=i=>[margin+i%3*step,218+Math.floor(i/3)*(h+20)]
function title(page,name,deck,rows=2){
 ;[c,g]=canvas(W,218+rows*(h+20)+110,paper)
 fill(margin,39,12,93,teal)
 text('劫掠者',104,83,60,ink,true)
 text('／',312,86,48,'#a7b9b9')
 text(name,386,84,49,ink,true)
 mono('FAULTLINE    /    HUMAN     +     MARAUDER',W-margin,60,22,ink,'right')
 mono('01B     •     SOURCE STUDY     /     0'+page+' — 03',W-margin,105,23,teal,'right')
 line(margin,146,W-margin,146,'#97a9ae',2)
 text(deck,margin,181,23,muted)
 mono('PLACEHOLDER_SC2   /   LOCAL',W-margin,181,20,muted,'right')
}
function tile(i,title,tag,note){
 const [x,y]=centre(i)
 fill(x,y,w,h,'#e4eaea');fill(x,y,w,62,'#d9e3e3')
 mono(String(i+1).padStart(2,'0'),x+22,y+32,21,teal)
 text(title,x+76,y+31,27,ink,true)
 mono(tag,x+w-21,y+31,19,muted,'right')
 fill(x,y+h-62,w,62,'#edf0ee')
 text(note,x+21,y+h-32,21,muted)
 for(const u of [0,1]){
   for(const v of [0,1]){
    const xx=x+u*w,yy=y+62+v*(h-124)
    line(xx,yy,xx+(1-2*u)*13,yy,'#a1b5b7',2);line(xx,yy,xx,yy+(1-2*v)*13,'#a1b5b7',2)
   }
 }
 return [x,y]
}
function grid(i,k,offset=0){
 const [x,y]=centre(i),cx=x+w/2,cy=y+387+offset,inc=k*H/10
 g.save();g.beginPath();g.rect(x+3,y+65,w-6,h-130);g.clip()
 for(let j=-11;j<=11;j++){
  line(cx+j*inc,y+62,cx+j*inc,y+h-62,j===0?'#9aafb1':'#dae1e1',j===0?1.5:1)
  line(x,cy+j*inc,x+w,cy+j*inc,'#d6e0df')
 }
 g.restore()
 return [cx,cy]
}
function scale(i,x,y,k,lab){
 const n=k*H*.2
 line(x,y,x+n,y,ink,3);line(x,y-7,x,y+7,ink,2);line(x+n,y-7,x+n,y+7,ink,2);line(x+n/2,y-4,x+n/2,y+4,ink,1.5)
 mono(lab,x+n/2,y-22,17,ink,'center')
}
function dim(x1,y1,x2,y2,lab){
 g.save();g.translate(x1,y1);g.rotate(Math.atan2(y2-y1,x2-x1));const l=Math.hypot(x2-x1,y2-y1)
 line(0,0,l,0,teal,2)
 for(let d of [0,l])line(d-6,6,d+6,-6,teal,2)
 const len=lab.length*13+26
 fill(l/2-len/2,-15,len,30,'#e4eaea')
 mono(lab,l/2,0,21,teal,'center')
 g.restore()
}
function footer(note,legend=true){
 const y=c.height-67
 if(legend){
  const items=[['右前臂',1],['左前臂',2],['背舱与软管',3],['肩部',4],['腿与靴',5]]
  let x=margin
  for(const [label,i] of items){
   fill(x,y-9,19,19,palette[i]);text(label,x+31,y,21)
   x+=label.length*21+64
  }
 }
 text(note,W-margin,y,22,muted,false,'right')
}
async function publish(key){
 await save(c,path+key+'.png')
 const [small,pen]=canvas(W/2,c.height/2)
 pen.imageSmoothingQuality='high';pen.drawImage(c,0,0,small.width,small.height)
 await mkdir(new URL('output/Marauder-01/',base),{recursive:true})
 await save(small,'output/Marauder-01/'+key+'-review.png')
}
function bonechain(proj,state,sides){
 const joint=k=>proj(state.joints[k])
 function segment(a,b){
  const [x,y]=joint(a),[u,v]=joint(b)
  line(x,y,u,v,'#16303e',7);line(x,y,u,v,'#f4f3db',3)
 }
 function chain(keys){
  for(let i=1;i<keys.length;i++)segment(keys[i-1],keys[i])
  for(const key of keys){const [u,v]=joint(key);dot(u,v,7,ink,'#ffda7c',3)}
 }
 chain(['BoneWaist','BoneBack01','BoneBack02','BoneHead','Bone06'])
 for(const s of sides){
  chain(['BoneBack02','BoneArm'+s,'BoneForeArm'+s])
  chain(['BoneWaist','BoneLeg'+s,'BoneCalf'+s,'BoneFoot'+s,'BoneToe'+s])
 }
}
function ports(proj,fr,sides,showRef=false){
 for(const k of sides){
  const {major,minor}=d.ports[k]
  const a=fr?fr[k]:major
  const tip=vec(...a.tip),dir=vec(...(a.axis??a.forward))
  const rear=tip.clone().addScaledVector(dir,-major.length)
  const [x,y]=proj(tip),[u,v]=proj(rear),[m,n]=proj(tip.clone().addScaledVector(dir,.08))
  line(u,v,x,y,ink,7);line(u,v,x,y,'#ffe8c3',3)
  arrow(x,y,m,n,accent)
  dot(x,y,9,'#fff',accent,3)
  if(!fr){const [l,r]=proj(vec(...minor.tip));dot(l,r,6,ink,'#fff9ce',2)}
  if(showRef){const [r,s]=proj(vec(...d.ports[k].position));diamond(r,s,teal)}
 }
}
title(1,'原模结构底图','全装待机首帧  /  六视图统一正投影与比例尺     ·     H 从右靴最低点量至背部斜筒最高点     ·     左右以穿戴者为准')
const views=[
 ['正面','FRONT','最大宽度位于两侧前臂外壳。',0,0],
 ['角色右侧','RIGHT','面朝右。侧面可见背架、肘位和垂下的发射器。',-90,0],
 ['背面','REAR','左右背舱之外，中央高背壳也参与顶部轮廓。',180,0],
 ['角色左侧','LEFT','面朝左。手臂姿态有差异，不能直接镜像右视。',90,0],
 ['顶视','TOP    +Z ↓','下方为面向。观察肩宽、前臂外摆和胸背深度。',0,90],
 ['仰视','BOTTOM    +Z ↑','上方为面向。观察脚底接触与发射器底面。',0,-90]
]
for(let i=0;i<views.length;i++){
 const [name,tag,note,a,b]=views[i]
 const [x,y]=tile(i,name,tag,note),[cx,cy]=grid(i,K)
 if(i<4)line(x+24,cy+H*K/2,x+w-24,cy+H*K/2,'#809699',2)
 mesh(g,stand,cx,cy,K,a,b)
 if(i===0){
  dim(cx-size.x*K/2,y+85,cx+size.x*K/2,y+85,'W  '+f(size.x/H)+' H')
  dim(x+36,cy+H*K/2,x+36,cy-H*K/2,'H  '+H.toFixed(4))
 }
 if(i===1)dim(cx-size.z*K/2,y+85,cx+size.z*K/2,y+85,'D  '+f(size.z/H)+' H')
 if(i===4)scale(i,x+29,y+h-99,K,'0.20 H')
}
footer('网格 0.10 H    ·    1,580 顶点    /    1,330 三角面    /    58 蒙皮关节    ·    色块按主权重分组')
await publish('Structure')

title(2,'装配与炮轴','黄色圆点为姿态关节，橙点为大端面中心，浅点为小端面，青色菱形为原始静态武器标记。分件保留装配位置。',3)
for(const [i,name,a,tag,sides] of [
 [0,'正面骨链',0,'FRONT',['R','L']],[1,'右臂与右腿',-90,'RIGHT',['R']],[2,'左臂与左腿',90,'LEFT',['L']]
]){
 const [x,y]=tile(i,name,tag,i===0?'双侧肩轴间距  '+f(stand.joints.BoneArmR.distanceTo(stand.joints.BoneArmL))+'    ·    暖色点线为几何炮轴。':'青色标记位于根层，不能直接作为随动炮口。')
 const [cx,cy]=grid(i,K)
 const proj=mesh(g,stand,cx,cy,K,a,0,{wire:true})
 bonechain(proj,stand,sides)
 ports(proj,null,sides,true)
}
for(const [i,name,a,e,tag,only,note] of [
 [3,'双前臂与端面',0,-33,'BARRELS',[1,2],'由下向上观察 33°。每臂两处端面，功能以武器定义为准。'],
 [4,'背舱与侧管',159,15,'PACK',[3],'左右背舱与软管按主权重分离，中央高背壳留在躯干组。'],
 [5,'躯干与承重链',-27,10,'CORE',[0,4,5,6],'仅隐藏双前臂与背舱组。顶部仍保留约 98.3% 全高。'],
 [6,'战场前斜俯',-28,40,'FRONT   40°',null,'近侧为角色右臂。枪口和肩甲需要分别可读。'],
 [7,'战场后斜俯',152,40,'REAR   40°',null,'同一姿势转过 180°，比较背舱与前臂投影。']
]){
 const [x,y]=tile(i,name,tag,note),[cx,cy]=grid(i,K,i===6?-13:0)
 const proj=mesh(g,stand,cx,cy,K,a,e,{only})
 if(i===3)ports(proj,null,['L','R'])
}
{
 const [x,y]=tile(8,'发射器截面','WIDTH  ×  DEPTH','单位为原模长度。数值含侧甲，面片开口不代表内壁。')
 const axis=[.25,.50,.75]
 for(const [i,t]of axis.entries()){
  const px=x+141+240*i
  mono(100*t+'%',px,y+110,21,muted,'center')
 }
 for(const [j,side] of ['R','L'].entries()){
  const section=d.sections['launcher'+side]
  const wAxis=vec(...section.widthAxis),vAxis=vec(...section.thicknessAxis),start=vec(...section.start),end=vec(...section.end)
  const normal=end.clone().sub(start).normalize(),color=j?'#166e68':'#215a8a'
  const vertices=stand.vertices.map(p=>{const a=p.clone().sub(start);return vec(a.dot(wAxis),a.dot(vAxis),a.dot(normal)/section.length)})
  const yy=y+270+j*260
  for(const [i,t] of axis.entries()){
   const xx=x+141+240*i,project=v=>[xx+v.x*313,yy-v.y*313],idx=stand.indices
   line(xx-95,yy,xx+95,yy,'#9fb2b6',1.5,[7,5]);line(xx,yy-89,xx,yy+89,'#9fb2b6',1.5,[7,5])
   for(let m=0;m<idx.length;m+=3){
     const tri=Array.from(idx.subarray(m,m+3))
     if(tri.filter(n=>section.parts.includes(stand.bones[n])).length<2)continue
     const pts=[]
     for(let k=0;k<3;k++){
      const p=vertices[tri[k]],q=vertices[tri[(k+1)%3]]
      if((t-p.z)*(t-q.z)>0||p.z===q.z)continue
      pts.push(project(p.clone().lerp(q,(t-p.z)/(q.z-p.z))))
     }
     if(pts.length>1)line(...pts[0],...pts[1],color,3.6)
   }
   const m=section.stations[i*5+5]
   mono(f(m.width)+' × '+f(m.thickness),xx,yy+118,21,color,'center')
   if(i===0)text(j?'左臂':'右臂',x+26,yy-95,21,color,true)
  }
 }
}
footer('截面从肘部投影沿炮轴向端面取样    ·    分组切面为估算    /    详细站位见尺寸表')
await publish('Assembly')
title(3,'动作关键帧','近侧臂为发射侧    /    姿势只取样，不推断命中时刻    ·    橙点为大端面中心，青色菱形为根层原始标记')
const ks=K
for(const [i,p,name,az,el,side,note]of [
 [0,2,'右臂前送',-72,6,'R','右侧主口到达最前位置。'],
 [1,3,'右臂回摆',-72,6,'R','主口已退至身体侧后，注意避开右侧背管。'],
 [2,1,'跨步',-29,9,null,'左右踝前后相距 0.680，核对膝甲与前臂的间隙。'],
 [3,4,'左臂前送',72,6,'L','左侧主口到达最前位置。'],
 [4,5,'左臂回摆',72,6,'L','留意左肩、肘部与胸侧的挤压关系。'],
 [5,6,'退场取姿',0,16,null,'仅取整身几何。原点未贴地，虚线为模型世界零面。']
]){
 const fr=d.poses[p],a=fr.clip==='Death'?dead(fr.clip,fr.seconds):pose(fr.clip,fr.seconds)
 const [x,y]=tile(i,name,fr.clip.toUpperCase()+'   '+fr.seconds.toFixed(4)+' s',note)
 let [cx,cy]=grid(i,ks)
 const center=i===5?a.box.getCenter(vec()):vec(.044,.57,.095)
 const y0=cy+ks*center.y*Math.cos(el*Math.PI/180)
 line(x+21,y0,x+w-21,y0,'#8aa2a7',1.8,[7,5])
 const proj=mesh(g,a,cx,cy,ks,az,el,{center})
 if(side){
   ports(proj,fr,[side],true)
   const [elbowX,elbowY]=proj(vec(...fr[side].elbow))
   dot(elbowX,elbowY,8,ink,'#ffda7c')
   mono('Z  '+(fr[side].tip[2]>0?'+':'')+fr[side].tip[2].toFixed(3),x+25,y+106,23,accent)
   mono('Ref  '+(d.ports[side].position[2]).toFixed(3),x+25,y+140,20,teal)
 }
 if(i===2)scale(i,x+26,y+h-104,ks,'0.20 H')
}
footer('同一标尺    ·    前送与回摆同机位    /    蓝绿标识角色左右    ·    动作采样 240 Hz')
await publish('Motion')
