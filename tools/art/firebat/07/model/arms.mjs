import * as T from 'three'
import {box,plate,group,ball,cyl,rod,loft,mesh,ring,surface} from './geo.mjs'
const V=T.Vector3, Y=new V(0,1,0),{sin,cos,PI}=Math
function hoop(p,m,y,r,h=.037,b=.011){
 b=Math.min(b,h*.33)
 return loft(p,m,[[y-h/2,r-b,r-b],[y-h/2+b,r,r],[y+h/2-b,r,r],[y+h/2,r-b,r-b]],36)
}
function gasket(p,m,a,b,k,r){
 const rr=[]
 for(let i=0;i<k;i++){
  for(const [t,d] of [[0,-.017],[.2,0],[.64,.002],[.86,-.003]])rr.push([a+(b-a)*(i+t)/k,r+d,r+d])
 }
 loft(p,m,rr,24)
}
function segment(p,m,lo,hi,y1,y2,r,slope=0,base=0,thickness=.018){
 const a=group(p,'Inset')
 const fn=(u,v,dr)=>{
  const theta=lo+(hi-lo)*u
  const y=y1+(y2-y1)*v
  const R=r+slope*(y-base)+dr
  return [sin(theta)*R,y,cos(theta)*R]
 }
 const g=surface(14,4,(u,v,i,j)=>fn(u,v,(i===0||i===14||j===0||j===4)?-thickness:0))
 mesh(a,g,m)
 return a
}
function serial(parent,m){
 const p=group(parent,'07 • stencil',0,-.466,.346)
 const shapes=[
  [[-12,-5],[-12,5],[-9,8],[-6.7,8],[-6.7,4.8],[-8.1,3.7],[-8.1,-3.7],[-6.7,-4.9],[-6.7,-8],[-9,-8]],
  [[-5.9,8],[-3.7,8],[-1,5],[-1,-5],[-3.7,-8],[-5.9,-8],[-5.9,-4.9],[-4.9,-3.7],[-4.9,3.7],[-5.9,4.9]],
  [[1,8],[12,8],[12,4.1],[5,-8],[1,-8],[8,4.4],[4.4,4.4],[4.4,2],[1,2]]]
 for(const a of shapes){
  const ob=plate(p,m.pale,a.map(([x,y])=>[x*.011,y*.011]),.001,.0025,0)
  const at=ob.geometry.attributes.position
  for(let i=0;i<at.count;i++){
   const x=at.getX(i)
   at.setZ(i,at.getZ(i)+Math.sqrt(.346**2-x*x)-.346)
  }
 }
}
// The seven facets sit between the existing strips of light. Their narrow
// inner faces light up when the collar fans out, preserving the rest shape.
function crown(g,m){
 const petals=[]
 for(let i=0;i<7;i++){
  const a=(i+.5)*PI*2/7
  const p=group(g,'Petal_'+i,.28*sin(a),-.95,.28*cos(a))
  p.rotation.order='YXZ'
  p.rotation.y=a
  const rows=[
   [0,.275,.055],[-.025,.285,.069],[-.182,.256,.057],
   [-.23,.247,.057],[-.273,.245,.044],[-.292,.234,.034]
  ]
  const pt=(k,u,offset)=>{
   const [y,r,w]=rows[k],x=(2*u-1)*w
   return [x,y,Math.sqrt(r*r-x*x)-.28+offset]
  }
  // Cast spine and a bevel across the leading edge.
  for(let k=0;k<rows.length-1;k++){
   const skin=k<3?m.cast:m.steel
   mesh(p,surface(4,1,(u,v,j,b)=>pt(k+1-b,u,[0,.009,.011,.009,0][j])),skin)
   mesh(p,surface(2,1,(u,v,j,b)=>pt(k+b,u,-.021)),m.cast)
   for(const side of [0,1])
    mesh(p,surface(1,1,(u,v,j,b)=>pt(k+b,side,-.021*j),side===1),skin)
  }
  for(const k of [0,5])
   mesh(p,surface(4,1,(u,v,j,b)=>pt(k,u,b?-.021:[0,.009,.011,.009,0][j]),k===5),m.steel)
  mesh(p,surface(1,1,(u,v)=>[(u-.5)*(.051-.021*v),-.073-.148*v,-.029-.028*v]),m.lamp)
  petals.push(p)
 }
 return amount=>{
  for(const petal of petals)petal.rotation.x=-amount*.73
 }
}
function gauntlet(p,m,s){
 const hero=s<0
 const g=group(p,hero?'07 • main':'Auxiliary')
 if(!hero)g.scale.set(.872,.862,.872);else g.scale.set(1.047,1.016,1.047)
 loft(g,m.dark,[[-.923,.235,.235],[-.88,.299,.299],[-.826,.309,.309],[-.183,.317,.317],[-.159,.3,.30],[-.098,.259,.259],[-.044,.22,.22]],40)
 hoop(g,m.black,-.154,.311,.053)
 hoop(g,m.steel,-.177,.32,.024)
 hoop(g,m.ivory,-.227,.337,.101,.016)
 hoop(g,m.black,-.30,.324,.033)
 hoop(g,m.ivory,-.684,.34,.128,.013)
 hoop(g,m.dark,-.793,.33,.081)
 hoop(g,m.steel,-.843,.307,.037)
 for(const a of [0,PI*.5,PI,PI*1.5]){
  segment(g,hero?m.tile:m.dark,a-.711,a+.711,-.627,-.275,.332,0,0,.018)
  for(const yy of [-.593,-.31]){
   for(const k of [-1,1]){
    const t=a+k*.568
    rod(g,m.black,[.326*sin(t),yy,.326*cos(t)],[.336*sin(t),yy,.336*cos(t)],.019,10)
    rod(g,m.steel,[.334*sin(t),yy,.334*cos(t)],[.339*sin(t),yy,.339*cos(t)],.012,6)
   }
  }
 }
 if(hero){
  segment(g,m.tile,-.5,.5,-.609,-.293,.345,0,0,.013)
  serial(g,m)
  // A stepped rebate frames the enamel stencil. The retaining strips catch
  // a thin highlight as the sleeve rolls, leaving the numerals unobstructed.
  for(const sign of [-1,1]){
   segment(g,m.recess,sign*.56-.061,sign*.56+.061,-.609,-.293,.348,0,0,.012)
   segment(g,m.steel,sign*.56-.036,sign*.56+.036,-.577,-.33,.355,0,0,.011)
  }
  for(const s of [-1,1])for(let j=0;j<3;j++){
    const theta=s*1.28+.057*j, y=-.525+.072*j
    segment(g,m.recess,theta-.327,theta+.327,y-.029,y+.027,.34,0,0,.006)
    segment(g,m.cast,theta-.305,theta+.305,y-.017,y+.027,.351,0,0,.014)
  }
 }else{
  for(let i=0;i<5;i++)hoop(g,m.black,-.588+.061*i,.334,.027)
  segment(g,m.dark,-.05,1.24,-.755,-.181,.357,0,0,.014)
  segment(g,m.recess,.021,1.175,-.696,-.230,.367,0,0,.015)
  segment(g,m.cast,.066,1.133,-.68,-.25,.374,0,0,.018)
  for(let k=0;k<3;k++){
   const h=-.535+.071*k,lo=.248+.032*k
   segment(g,m.recess,lo,.945,h-.025,h+.025,.378,0,0,.008)
   segment(g,m.steel,lo,.945,h+.009,h+.025,.381,0,0,.007)
  }
 }
 // Dark tapered, recessed emissive end. Interior remains hollow from all angles.
 loft(g,m.tile,[[-1.226,.201,.201],[-1.20,.215,.215],[-.953,.267,.267],[-.92,.272,.272],[-.89,.273,.273]],40)
 hoop(g,m.black,-.931,.278,.043)
 hoop(g,m.steel,-.954,.276,.017)
 hoop(g,m.dark,-1.204,.227,.042)
 hoop(g,m.steel,-1.229,.212,.015)
 for(let i=0;i<7;i++){
  const a=i*PI*2/7
  segment(g,m.black,a-.178,a+.178,-1.192,-.952,.233,.206,-1.225,.022)
  segment(g,m.lamp,a-.101,a+.101,-1.17,-.978,.236,.206,-1.225,.004)
 }
 cyl(g,m.black,[0,-1.239,0],.185,.012,40)
 ring(g,m.lamp,[0,-1.244,0],.15,.012,40)
 cyl(g,m.dark,[0,-1.246,0],.131,.007,40)
 cyl(g,m.lamp,[0,-1.25,0],.093,.005,32)
 const fx=group(g,hero?'Flare_R':'Flare_L',0,-1.255,0)
 for(let h=0;h<9;h++){
  const t=h*Math.PI*2/9
  for(const y of [-.208,-.676]){
   const A=r=>[r*sin(t),y,r*cos(t)]
   rod(g,m.dark,A(.329),A(.346),.014,6)
   rod(g,m.steel,A(.346),A(.347),.009,6)
  }
 }
 const q=group(g,'Hose seat',s*.285,-.29,-.163)
 q.rotation.z=-s*1.35;q.rotation.x=-.411
 cyl(q,m.black,[0,0,0],.129,.104,24)
 hoop(q,m.steel,.044,.123,.027)
 return {fx,q,fan:hero?crown(g,m):null}
}
function hose(p,m,s){
 const a=new V(s*.736,2.08,-.55)
 const pts=[a,new V(s*1.095,2.117,-.556),new V(s*1.265,1.864,-.355),new V(),new V(),new V()]
 const curve=new T.CatmullRomCurve3(pts)
 const N=19,links=[]
 const section=[[-.75,.073,.073],[-.47,.084,.084],[-.42,.092,.092],[-.348,.095,.095],[.338,.094,.094],[.442,.089,.089],[.503,.077,.077],[.755,.074,.074]]
 for(let i=0;i<N;i++){
  const b=loft(p,i%6===0?m.dark:m.tile,section,16)
  b.name='Flex_'+(s<0?'R':'L')+'_'+i
  links.push(b)
 }
 curve.arcLengthDivisions=55
 return (end,k)=>{
  pts[5].copy(end)
  pts[4].copy(end).add(new V(s*.108,.024,-.067))
  pts[3].copy(end).add(new V(s*.155,.16,-.245))
  pts[2].set(s*(1.407+.109*k),1.934+.105*k,-.35+.24*k)
  curve.updateArcLengths()
  let u=a
  for(let i=0;i<N;i++){
   const l=links[i],v=curve.getPointAt((i+1)/N)
   l.position.copy(u).lerp(v,.5);l.scale.y=u.distanceTo(v)*1.034
   l.quaternion.setFromUnitVectors(Y,v.clone().sub(u).normalize())
   u=v
  }
 }
}
export function buildArm(parent,m,s){
 const hum=group(parent,'Upper '+(s<0?'R':'L'),s*.825,2.17,.024)
 ball(hum,m.black,[0,0,0],[.256,.246,.24])
 gasket(hum,m.dark,-.426,-.092,8,.213)
 hoop(hum,m.ivory,-.27,.226,.099,.016)
 for(let i=0;i<4;i++){
  const a=i*Math.PI/2
  segment(hum,m.dark,a-.129,a+.129,-.37,-.19,.235)
 }
 const joint=group(parent,s<0?'Elbow_R':'Elbow_L')
 ball(joint,m.black,[0,0,0],[.209,.21,.197])
 rod(joint,m.tile,[-.209,0,0],[.209,0,0],.168,24)
 rod(joint,m.steel,[s*.211,0,0],[s*.224,0,0],.126,24)
 rod(joint,m.dark,[s*.223,0,0],[s*.237,0,0],.103,20)
 const {fx,q,fan}=gauntlet(joint,m,s),flex=hose(parent,m,s)
 return {fx,pose(k,t,recoil,open,aim){
  fan?.(open)
  const a=.124+.78*k
  joint.position.set(s*(1.005+.023*k),2.17-.45*Math.cos(a)+.012*Math.sin(t+s),.024+.45*Math.sin(a))
  const v=joint.position.clone().sub(hum.position)
  hum.quaternion.setFromUnitVectors(new V(0,-1,0),v.normalize())
  const elevate=(s<0?.143:.116)+k*(s<0?1.371:1.391)
  joint.rotation.order='YXZ'
  joint.rotation.set(-elevate+.008*Math.sin(t*2+s)+.013*recoil, -s*.065*(1-k)+aim*k, -s*.047*(1-k))
  joint.updateMatrix();fx.parent.updateMatrix();q.updateMatrix()
  const end=new V(0,.047,0).applyMatrix4(q.matrix).applyMatrix4(fx.parent.matrix).applyMatrix4(joint.matrix)
  flex(end,k)
 }}
}
