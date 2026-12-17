import * as T from 'three'
import {group} from './geo.mjs'
import {buildTorso,pauldron} from './cuirass.mjs'
import {batRelief} from './relief.mjs'
import {buildPack} from './pack.mjs'
import {buildHelmet} from './helmet.mjs'
import {buildLegs} from './legs.mjs'
import {buildArm} from './arms.mjs'
import {materials,finish} from './finish.mjs'
const V=T.Vector3,clamp=x=>Math.max(0,Math.min(x,1))
function ease(x,a,b){const u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
export const durations={Idle:2,Basic:1,Push:1,Vent:2}
const turn=Math.PI*2
// Time is local to the clip. Push loops indefinitely and has no built-in
// cooldown. Releasing early and actually overheating are different events.
export function stateAt(t,mode='Idle'){
 const u=turn*t/durations[mode]
 switch(mode){
 case 'Idle':return {u,right:0,left:0,open:0,vent:0,fire:0,aim:0}
 case 'Basic':{
  const k=1-ease(t,.25,.62)+ease(t,.8,1)
  return {u,right:0,left:k,open:0,vent:0,fire:1-ease(t,.21,.25)+ease(t,.96,1),aim:-.192}
 }
 case 'Push':return {u,right:1,left:1,open:1+.035*Math.sin(u*4),vent:.12,fire:1,aim:0}
 case 'Vent':return {u,right:1-ease(t,.05,.4),left:1-ease(t,.02,.33),
  open:1-ease(t,.03,.32),vent:(.12+.88*ease(t,0,.22))*(1-ease(t,1.61,2)),fire:1-ease(t,0,.06),aim:0}
 default:throw new Error('Unknown F07 motion '+mode)
 }
}
export function buildActor(ao=true){
 const m=materials(),root=group(null,'F07'),body=group(root,'Chassis')
 buildLegs(root,m)
 const pivot=group(body,'Rig',0,-1.49,0)
 const head=buildHelmet(pivot,m)
 head.position.set(0,2.49,.312)
 buildPack(pivot,m)
 const vents=buildTorso(pivot,m)
 const sides=[-1,1]
 const shoulders=sides.map(s=>pauldron(pivot,m,s))
 batRelief(shoulders[1],m)
 const arms=sides.map(s=>buildArm(pivot,m,s))
 const bones=[body,head,...shoulders]
 const louvres=[]
 pivot.traverse(o=>{
  if(/^(Elbow_|Upper |Flex_|Petal_|Louvre_)/.test(o.name))bones.push(o)
  if(o.name.startsWith('Louvre_'))louvres.push(o)
 })
 const flames=arms.map(()=>({p:new V(),d:new V()})),steam=arms.map(()=>({p:new V(),d:new V()}))
 function pose(t,mode='Idle'){
  const {u,right,left,open,fire:f,vent,aim}=stateAt(t,mode)
  const k=.64*right+.36*left
  body.position.y=1.455+.009*Math.sin(u*2)-.021*k-.024*vent
  body.rotation.set(.041*k+.006*Math.sin(u)+.042*vent,.009*Math.sin(u*2),-.008*k)
  head.rotation.set(.055*k-.012*Math.cos(u*2)-.032*vent,.095*Math.sin(u*2)*(1-k)+aim*left,.014*Math.cos(u*3))
  for(const b of louvres){
   const side=b.name.startsWith('Louvre_R')?-1:1
   b.rotation.set(-.64*vent,side*-.24*vent,.015*side*vent)
  }
  for(let i=0;i<2;i++){
   const s=sides[i],l=i?left:right
   shoulders[i].rotation.set(-l*.31,0,l*s*.096)
   shoulders[i].position.y=2.105+.033*l+.023*vent
   arms[i].pose(l,u*2,l*f*Math.sin(5*u+i),open,aim)
  }
  m.lamp.emissiveIntensity=1.94+.16*Math.sin(5*u)+f*(1.42+.39*Math.cos(31*u))
  root.updateMatrixWorld(true)
  for(let i=0;i<2;i++){
   const a=arms[i].fx,b=vents[i]
   a.getWorldPosition(flames[i].p);flames[i].d.set(0,-1,0).transformDirection(a.matrixWorld)
   b.getWorldPosition(steam[i].p);steam[i].d.set(sides[i]*.44,.096,-.886).transformDirection(b.matrixWorld)
  }
 }
 function team(hex){
  m.team.color.set(hex).lerp(new T.Color(0x72747b),.15).multiplyScalar(.81)
  m.lamp.emissive.set(hex);m.lamp.color.set(hex)
 }
 pose(0)
 finish(root,bones,ao)
 return {root,m,head,bones,flames,steam,pose,team}
}
