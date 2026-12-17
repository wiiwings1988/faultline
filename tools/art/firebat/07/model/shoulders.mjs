import * as T from 'three'
import {group,mesh,surface} from './geo.mjs'
const {PI,sin,cos,atan2,acos,sqrt,abs}=Math
const tau=2*PI
const V=T.Vector3

function dome(left,a,b,d){
 const x=sin(a)*sin(b),y=cos(b),z=cos(a)*sin(b)
 const side=.92*x+.392*y
 const cut=left?.22*Math.max(0,side-.852)+.78*Math.max(0,side-.891):0
 const xx=x-.92*cut,yy=y-.392*cut
 return [(left?1:-1)*(xx*(.45+d)-.066*yy),yy*(.535+d)-.118*xx*(.45+d),z*(.50+d)]
}
// Metres along the front-outboard cheek and vertically. dr is the height
// above the casting. The relief and the shell use the same cut plane.
export function castAt(u,v,dr=0){return dome(true,.679+u/.423,1.12-v/.53,.009+dr)}

// One azimuthal chart per dome. Run the crown paint and cast spines through
// the same chart as the underlying metal to keep scoring continuous.
function polarUV(g,s){
 const {position:q,uv}=g.attributes
 for(let i=0;i<q.count;i++){
  const X=s*q.getX(i),y=(q.getY(i)+.118*X)/(.535-.118*.066)
  const x=(X+.066*y)/.45,z=q.getZ(i)/.5,r=Math.hypot(x,z)
  const k=r>1e-6?atan2(r,y)/r:1,Z=z*k
  const u=s*(.705+.418*x*k)
  const v=2.764-Z*(.383+.071*Math.tanh(Z*3))
  uv.setXY(i,.5+u/3.36,(v+.05)/3.36)
 }
 g.userData.shoulderUV=true
 return g
}

// Machine the narrow annular seats into the external faces. Their light and
// dark facets are deliberately separate, so the bevel still reads from above.
function socket(parent,m,center,normal,r,angle){
 const local=group(parent,'Recessed socket',...center)
 local.quaternion.setFromUnitVectors(new V(0,1,0),normal)
 const band=(mat,n,rows)=>{
  mesh(local,surface(n,rows.length-1,(u,v,i,j)=>{
   const a=angle+tau*u,[radius,y]=rows[j]
   return [r*radius*sin(a),r*y,r*radius*cos(a)]
  },false,true),mat,'Machined seat')
 }
 band(m.recess,12,[[1.08,-.22],[1.04,.06],[.74,.06]])
 band(m.edge,12,[[1.04,.06],[.90,.17],[.79,.14]])
 band(m.recess,12,[[.80,.14],[.72,.067],[0,.065]])
 band(m.steel,6,[[.72,.064],[.684,.234],[.56,.266],[.29,.266]])
 band(m.recess,6,[[.30,.27],[.23,.135],[0,.135]])
}

export function pauldron(p,m,s){
 const left=s>0
 const shell=group(p,left?'Cast iron shell':'Cobalt shell',s*.741,2.105,.048)
 const base=left?m.cast:m.ivory
 const bottom=a=>1.55+.111*cos(a)+.114*sin(a)
 // The iron casting has a planed shoulder at the outer apex. Its transition
 // into the dome is a shallow chamfer, not a row of individually domed panels.
 const at=(a,b,d)=>dome(left,a,b,d)
 const rim=(a,v,d)=>at(a,v*bottom(a),d)
 const layer=(mat,rows)=>{
  const g=surface(72,rows.length-1,(u,v,i,j)=>{
   const [h,d]=rows[j]
   return rim(u*tau,h,d)
  },left,true)
  mesh(shell,rows.length>10?polarUV(g,s):g,mat,'Skirt')
 }
 const rows=Array.from({length:23},(_,i)=>[i*.858/22,.009])
 layer(base,[...rows,[.872,.009],[.876,.008]])
 // The step from the hollow casting to the ground steel lip is continuous
 // around the skirt, including its upturned leading and rear edges.
 layer(left?m.bronze:m.steel,[[.876,.008],[.882,.005],[.887,-.001]])
 layer(m.recess,[[.887,-.001],[.889,-.005],[.902,-.005],[.906,.008]])
 layer(left?m.cast:m.dark,[[.906,.008],[.916,.023],[.928,.026]])
 layer(left?m.bronze:m.dark,[[.928,.026],[.971,.026]])
 layer(m.edge,[[.971,.026],[.979,.024],[.989,.017]])
 layer(m.dark,[[.989,.017],[1.001,.005],[1.005,-.036],[.989,-.054]])
 layer(m.recess,[[.989,-.054],[.91,-.054],[.67,-.054],[.1,-.054]])
 // x runs across the dome. t runs over it, from the rear to the brow.
 function chord(x,t,d){
  const q=sqrt(1-x*x),a=atan2(x,q*sin(t)),b=acos(q*cos(t))
  return at(a,b,d)
 }
 if(left){
  // Two broad-rooted cast ribs. Each crown terminates on an angled toe.
  // Very narrow steel cuts catch a moving specular line along either ridge.
  function rib(x,width,depth,tip){
   const profile=[[-1,0],[-.855,.09],[-.63,.78],[-.48,.97],[.48,.97],[.63,.78],[.855,.09],[1,0]]
   const stations=[-1,-.985,-.95,-.92,...Array.from({length:33},(_,i)=>.055*(i-16)),.92,.95,.985,1]
   for(let n=0;n<profile.length-1;n++){
    const mat=n===2||n===4?m.edge:n===0||n===6?m.dark:m.cast
    const g=surface(1,stations.length-1,(u,v,i,j)=>{
     const t=stations[j],[w,h]=profile[n+i],f=Math.min(1,(1-abs(t))*15)
     const pos=x-t*.125+width*w*(1-.215*t*t)
     return chord(pos,t*tip+.063+.029*w,.006+f*(.005+h*depth))
    },true)
    mesh(shell,polarUV(g,s),mat,'Cast spine')
   }
  }
  rib(-.206,.142,.045,1.202)
  rib(.114,.094,.035,.628)
 }else{
  // Preserve the large enamel team marking and its fine parallel stroke.
  for(const [lo,hi] of [[.035,.143],[-.014,.012]]){
   const g=surface(6,52,(u,v)=>{
    const x=(lo+(hi-lo)*u-.182*(v-.5))/.461
    const t=(v-.5)*2.77+.094,q=sqrt(1-x*x),a=atan2(x,q*sin(t))
    const b=Math.min(bottom(a)*.872,acos(q*cos(t)))
    return at(a,b,.012)
   },false)
   mesh(shell,polarUV(g,s),m.team,'Shoulder ID')
  }
 }
 // Each fastener follows the actual cast slope rather than the radial vector.
 for(const u of (left?[-.11,.259,.346,.437,.535]:[-.068,.093,.18,.315,.44,.547])){
  const a=tau*u,t=.816
  const q=rim(a,t,.009)
  const ax=new V(...rim(a+.002,t,.009)).sub(new V(...rim(a-.002,t,.009)))
  const ay=new V(...rim(a,t+.002,.009)).sub(new V(...rim(a,t-.002,.009)))
  const normal=ay.cross(ax).normalize().multiplyScalar(s)
  socket(shell,m,q,normal,left?.028:.021,a+.28)
 }
 return shell
}
