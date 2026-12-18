// All events are functions of the clip phase, including the trails and debris.
// The contact plate, tracks and feet are attached to animated GLB nodes.
import {sample,newPose} from './model.mjs'
import {actor} from './scene.mjs'

const TAU=2*Math.PI
const sat=t=>Math.min(1,Math.max(t,0))
const curve=t=>{t=sat(t);return t*t*(3-2*t)}
const gate=(t,a,b,c,d)=>curve((t-a)/(b-a))*(1-curve((t-c)/(d-c)))
const hash=i=>{const h=Math.sin(i*173.93+5.18)*8573.3;return h-Math.floor(h)}
const offsets=new WeakMap()
const keys=144,contact=.484
function transform(m,j,x,y,z){
 const o=16*j
 return [0,1,2].map(r=>m[o+r]*x+m[o+4+r]*y+m[o+8+r]*z+m[o+12+r])
}
function anchors(model){
 if(offsets.has(model))return offsets.get(model)
 const pose=newPose(model)
 const feet=(clip,t)=>{
   const m=sample(model,pose,clip,t)
   return [transform(m,13,-.1,0,.88),transform(m,17,-.1,0,-.88)]
 }
 const steps=[feet(1,0)[0],feet(1,.5)[1]],brace=feet(2,.5)
 const poses=Array.from({length:keys+1},(_,j)=>{
   const m=sample(model,pose,2,j/keys)
   return m.slice(6*16,7*16)
 })
 function fist(t){
   const f=sat(t)*keys,j=Math.min(keys-1,Math.floor(f)),r=f-j
   const M=poses[j],N=poses[j+1]
   const B=M.map((x,k)=>x+(N[k]-x)*r)
   return (x=0,y=0,z=0)=>transform(B,0,1.76+x,2.72+y,1.90+z)
 }
 const rig={fist,steps,brace}
 offsets.set(model,rig)
 return rig
}
function fill(c,pts,color,a){
 if(a<.003)return
 c.globalAlpha=sat(a);c.fillStyle=color;c.beginPath()
 c.moveTo(...pts[0])
 for(let i=1;i<pts.length;i++)c.lineTo(...pts[i])
 c.closePath();c.fill()
}
const cyan=['#eaffff','#58ffffce','#19d6ff55','#066ce600']
const hot=['#fffdd5','#ffb449c0','#ff740933','#fb370500']
const dust=['#bbab93','#928c7ec4','#9a8d7355','#7a604400']
function halo(c,[x,y],r,colors,a){
 if(a<.003||r<=.25)return
 const g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,colors[0]);g.addColorStop(.18,colors[1])
 g.addColorStop(.50,colors[2]);g.addColorStop(1,colors[3])
 c.globalAlpha=sat(a);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
}
function shard(c,p,q,width,color,a){
 const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)
 if(len<.2||a<.003)return
 const nx=-dy*width/len,ny=dx*width/len
 const x=p[0]+dx*.21,y=p[1]+dy*.21
 fill(c,[p,[x+nx,y+ny],q,[x-nx,y-ny]],color,a)
}
function band(c,point,r,width,a,b,color,alpha,count=11){
 const front=[],back=[]
 for(let j=0;j<=count;j++){
   const u=j/count,th=a+(b-a)*u
   const w=width*Math.sqrt(Math.sin(u*Math.PI))
   front.push(point(th,r))
   back.push(point(th,r-w))
 }
 fill(c,front.concat(back.reverse()),color,alpha)
}
function footfall(c,P,px,p,age,seed,strength,group){
 if(age<0||age>.35)return
 const u=age/.35,alpha=strength*gate(u,0,.10,.14,1)
 const [x,y,z]=p
 // Plumes start at the heel and drift out, never following the raised foot.
 for(let j=0;j<(group?5:12);j++){
   const a=j*2.39996+seed,k=hash(j+31*seed)
   const r=.46+(.5+.25*k)*(1-(1-u)**3)
   const point=P([x+1.23*r*Math.cos(a),y+.06+k*u*.29,z+.85*r*Math.sin(a)])
   halo(c,point,px*(.17+.27*k+.18*u),dust,alpha*.19)
   if(!group){
     const p2=P([x+1.67*r*Math.cos(a),y+.02+k*u*(1-u)*1.2,z+1.1*r*Math.sin(a)])
     shard(c,p2,[p2[0]+px*.057*Math.cos(a),p2[1]+px*.032*Math.sin(a)],px*.014,'#efdaa5',alpha*.57)
   }
 }
}
function charge(c,P,px,plate,t,a,group){
 const k=curve((t-.16)/.235)
 const p=P(plate(.04))
 const ring=(angle,r)=>P(plate(.044,r*Math.cos(angle),r*Math.sin(angle)))
 halo(c,p,px*1.19,cyan,a*.54)
 halo(c,p,px*.47,cyan,a*.77)
 for(let i=0;i<6;i++){
   const start=i*TAU/6+k*1.72
   band(c,ring,.81-.14*k,.072,start,start+.72,'#42e5ff',a)
   band(c,ring,.80-.14*k,.027,start+.18,start+.72,'#f5ffff',a)
   const r=.72+.9*(1-k)
   if(!group)band(c,ring,r,.029,-start,-start+.44,'#49bbff',a*.78)
   const q=ring(start+.65,.66)
   halo(c,q,px*.23,cyan,a*.68)
 }
 if(!group)for(let i=0;i<13;i++){
   const angle=2.39996*i+hash(i)*.32
   const u=(t*4.4+hash(43+i))%1
   const r=.38+1.13*(1-u)**2
   shard(c,ring(angle,r),ring(angle+.13,r+(1-u)*.45),px*.014,'#acffff',a*Math.sin(u*Math.PI))
 }
}
function trails(c,P,px,rig,t,a,group,eye){
 // Shorten the fading tail where the opposite shoulder masks the rear of the ram.
 const occluded=curve((-eye[2]+.08)/.88)*(1-curve((eye[0]-.38)/.54))*curve((.90-eye[1])/.55)
 const end=Math.min(.49,t)
 const onset=.355+.116*curve((t-.50)/.127)
 const start=onset+(end-onset)*occluded*.648
 a*=1-occluded*.49
 const path=Array.from({length:group?7:15},(_,j)=>rig.fist(start+(end-start)*j/(group?6:14)))
 for(let k=0;k<8;k++){
   const theta=(k+.5)*TAU/8,Y=Math.cos(theta),Z=Math.sin(theta)
   const facing=Y*eye[1]+Z*eye[2]
   // The nearer tracks stay sharp; the rest are glimpsed behind the ram.
   const weight=a*(.22+.78*curve((facing+.35)/.77))
   if(weight<.02)continue
   const trace=(d)=>path.map((plate,j)=>{
     const f=j/(path.length-1),r=.69+.093*(1-f)+d*Math.sin(Math.PI*f)**.65
     return P(plate(-.06,Y*r,Z*r))
   })
   const edge=trace(.009),stem=trace(-.196)
   const grad=c.createLinearGradient(...edge[0],...edge.at(-1))
   grad.addColorStop(0,'#0065eb00');grad.addColorStop(.38,'#02a9fe60')
   grad.addColorStop(1,'#cfffff')
   fill(c,[...edge,...stem.reverse()],grad,weight*.75)
   fill(c,[...edge,...trace(-.036).reverse()],'#81ffff',weight)
   if(k%2===0)fill(c,[...trace(.112),...trace(.128).reverse()],'#34bbfa',weight*.68)
   halo(c,edge.at(-1),px*.32,cyan,weight*.69)
 }
}
function burst(c,P,px,hit,t,alpha,group,seed){
 const u=sat((t-contact)/.41),q=1-u
 const flash=gate(t,contact,.496,.513,.585)*alpha
 const size=group?.85:1,L=px*size
 const center=P(hit(.02))
 // The contact front expands in the plane perpendicular to the actual fist.
 const ring=(angle,r,x)=>P(hit(x,size*r*Math.cos(angle),size*r*Math.sin(angle)))
 const r=.52+1.61*(1-(1-sat(u*1.76))**3)
 const power=alpha*gate(u,0,.04,.12,.65)
 if(power>.001){
   const point=(a,r)=>ring(a,r,.06+.68*u)
   const point2=(a,r)=>ring(a,r,.12+1.22*u)
   for(let j=0;j<8;j++){
     const a=j*TAU/8+.34*u,b=a+.51+.22*hash(j+25)
     const radius=r*(.955+.069*hash(j))
     band(c,point,radius,.42*q,a,b,'#079eff',power*.35)
     band(c,point,radius,.153*q,a,b,'#34edff',power*.95)
     band(c,point,radius,.069*q,a+.12,b,'#e7ffff',power)
     if(!group)band(c,point2,radius+.15,.029,a+.23,b+.26,'#61daff',power*.83)
   }
 }
 halo(c,center,L*1.69,cyan,flash*.89)
 halo(c,center,L*.84,cyan,flash)
 halo(c,center,L*.34,cyan,alpha*q*q)
 for(let j=0;j<12;j++){
   const h=hash(j+66),a=j*TAU/12+.19*(h-.5)
   const len=(j%3===1?1.59:.74)+.59*h+u*.82
   const p=ring(a,len,.27*h)
   const origin=ring(a+.06,.09,.06)
   shard(c,origin,p,.14*L,'#22ccff',flash*.79)
   shard(c,origin,p,.051*L,'#f3ffff',flash)
 }
 if(flash>0){
   // Brief off-axis glare also reads when the plate is edge-on.
   const angle=-.097
   for(const side of [-1,1]){
     const tip=[center[0]+Math.cos(angle)*L*1.58*side,center[1]+Math.sin(angle)*L*1.58*side]
     shard(c,center,tip,.033*L,'#c7ffff',flash)
   }
 }
 // Two ejecta populations: warm ballistic sparks and cool, short-lived plates.
 for(let j=0;j<(group?17:39);j++){
   const k=seed*37+j,theta=j*2.39996+hash(seed)*1.5
   const spark=j%3!==0
   const life=sat((u-.016*hash(k+5))/(.44+.59*hash(k+7)))
   if(life<=0||life>=1)continue
   const v=.88+1.44*hash(k+3),thrust=1.92*hash(k+23)-.57
   const point=f=>{
     const s=1-(1-f)**2
     const p=hit(size*(.05+thrust*s),size*(.4+v*s)*Math.cos(theta),size*(.4+v*s)*Math.sin(theta))
     p[1]=Math.max(.034,p[1]-1.93*f*f)
     return P(p)
   }
   const p=point(life),end=point(Math.max(0,life-.155))
   const vis=alpha*gate(life,0,.052,.19,1)
   if(spark){
     shard(c,p,end,Math.max(.73,L*.023),'#ff7b22',vis)
     shard(c,p,end,Math.max(.46,L*.008),'#ffedad',vis)
     if(j%2)halo(c,p,L*.103,hot,vis*.83)
   }else{
     const scale=L*(.036+hash(k+42)*.091)*(1-.50*life)
     const a=theta+5*life,b=scale*(.14+.34*Math.abs(Math.sin(a)))
     const point2=(x,y)=>[p[0]+x*scale*Math.cos(a)-y*b*Math.sin(a),p[1]+x*scale*Math.sin(a)+y*b*Math.cos(a)]
     fill(c,[point2(-1,0),point2(-.48,1),point2(1,.29),point2(.28,-1)],'#50dfff',vis)
     shard(c,point2(-.94,0),point2(.8,.35),b*.49,'#eeffff',vis)
   }
 }
}
export function paintFX(c,view,models,s){
 const w=c.canvas.width,h=c.canvas.height
 c.clearRect(0,0,w,h)
 // During the short blending window the model has not reached its new pose.
 const fadeIn=s.transition?curve((s.transition.age-.060)/.060):1
 if(!s.effects||s.clip===0||!fadeIn)return
 const m=view.matrix,px=w/view.width,group=s.field,rig=anchors(models[0])
 c.save()
 for(let i=0;i<(group?12:1);i++){
   const {t,x,z}=actor(s,i)
   const P=([u,y,v])=>[(1+m[12]+m[0]*(u+x)+m[4]*y+m[8]*(v+z))*w*.5,
     (1-m[13]-m[1]*(u+x)-m[5]*y-m[9]*(v+z))*h*.5]
   c.globalCompositeOperation='source-over'
   if(s.clip===1){
     const j=t<.5?0:1,age=t-j*.5
     const p=[...rig.steps[j]]
     p[0]-=3.2*age
     footfall(c,P,px,p,age,i+j,fadeIn*(group?.64:.92),group)
     continue
   }
   if(t<.16||t>.905)continue
   for(let k=0;k<2;k++)footfall(c,P,px,rig.brace[k],t-.451-.027*k,2*i+k,fadeIn*1.17,group)
   c.globalCompositeOperation='lighter'
   const plate=rig.fist(t)
   const pt=plate(),body=[.04,2.84,0],o=P(body),p=P(pt)
   const depth=view.eye.reduce((n,k,j)=>n+k*(pt[j]-body[j]),0)
   const vis=fadeIn*(1-curve((-depth+.09)/.97)*curve((2.52-Math.hypot(o[0]-p[0],o[1]-p[1])/px)/1.21))
   if(vis<.008)continue
   const power=gate(t,.16,.37,.421,.493)*vis
   if(power>.001)charge(c,P,px,plate,t,power,group)
   const sweep=gate(t,.369,.445,.498,.617)*vis
   if(sweep>.001)trails(c,P,px,rig,t,sweep,group,view.eye)
   if(t>contact)burst(c,P,px,rig.fist(.5),t,vis,group,i)
 }
 c.restore()
}
