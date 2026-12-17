import * as T from 'three'
import {group,mesh,plate,loft,box,cyl,pipe,ring,surface,spow,rod,ball} from './geo.mjs'
const {PI,cos,sin}=Math
// Ribs drawn as a shaped wrap. X, sagittal depth, vertical drop at front and armpits.
const stations=[
 [0,1,1,0],[.046,.988,.985,0],[.51,.829,.47,0],[.77,.715,.31,0],[.81,.675,.30,0],[.94,.421,.20,0],[1,.035,0,.05],
 [.984,-.33,0,.45],[.85,-.69,0,.85],[.56,-.92,0,1],[0,-1,0,1]
]
const hull=[
 // height, half width, front, back, prow, sides, offset 
 [1.514,.39,.319,.26,.016,.003,0],
 [1.536,.44,.351,.275,.018,0,0],
 [1.578,.466,.37,.29,.018,0,0],
 [1.612,.476,.391,.301,.023,0,0],
 [1.63,.49,.398,.312,.025,0,0],
 [1.738,.531,.508,.32,.086,-.016,0],
 [1.763,.548,.521,.333,.084,-.022,0],
 [1.792,.561,.526,.34,.080,-.022,0],
 [2.045,.65,.562,.35,.015,-.013,0],
 [2.19,.655,.567,.354,-.028,-.01,0],
 [2.257,.642,.544,.35,-.055,0,0],
 [2.315,.585,.508,.34,-.067,0,0],
 [2.395,.442,.399,.315,-.059,0,0],
 [2.415,.357,.328,.288,-.041,0,0],
 [2.414,.292,.27,.245,-.035,0,0]
]
const section=[...stations,...stations.slice(1,-1).reverse().map(([x,...rest])=>[-x,...rest]),stations[0]]
function sternum(i,j,shrink=1){
 const [x,z,h,b]=section[i],[y,w,f,d,v,dd]=hull[j]
 return [w*x*shrink,y+h*v+dd*(1-b),z*(z>0?f:d)*shrink]
}
function wrap(p,m,first,last,shrink=1){
 return mesh(p,surface(section.length-1,last-first,(u,v,i,j)=>sternum(i,j+first,shrink),false,true),m,'Cuirass')
}
function slope(x,y){
 // Local projection onto the central facet
 return .55-(x*.283)-Math.max(0,y-2.12)*.59 + Math.min(0,y-2.04)*.116
}
function louvres(p,m,s){
 const c=group(p,'Heat louvres')
 function f(u,v,d){
  const x=.165+v*.125+u*(.393-.136*v)
  const y=2.057+.135*u-.263*v+.021*u*v
  return [s*x,y,slope(x,y)+d+.026]
 }
 for(let i=0;i<3;i++){
  const j=i*.332
  const shell=[[0,.006],[.024,.012],[.055,.052],[.088,.061],[.126,.056],[.158,.022],[.171,.005],[.28,-.008],[.327,.003]]
  const origin=f(0,j+.02,.014)
  const blade=group(c,'Louvre_'+(s<0?'R':'L')+'_'+i,...origin)
  const part=(from,to,mat)=>{
   const g=surface(8,to-from,(u,v,a,b)=>{
    let [h,d]=shell[b+from]
    const k=Math.min(1,a,8-a)
    return f(u,j+h,d*k-.024*(1-k))
   },s>0)
   if(mat===m.steel||mat===m.tile){
    g.translate(-origin[0],-origin[1],-origin[2])
    mesh(blade,g,mat,'Rib')
   }else mesh(c,g,mat,'Rib')
  }
  part(0,2,m.dark);part(2,4,m.steel);part(4,6,m.tile);part(6,8,m.black)
 }
 const socket=group(c,s<0?'Vent_R':'Vent_L',...f(.518,.504,.057))
 return socket
}
function insignia(p,m,hull){
 const mark=group(p,'Faultline • cast crest',.316,2.208,.442)
 mark.rotation.order='YXZ';mark.rotation.set(-.28,.34,.274)
 const pieces=[
 [[-13,-9],[-2,10],[2,10],[-9,-9]],
 [[-7,-9],[3,8],[13,-9],[1,-9],[-1,-5],[6,-5],[3,.2],[-2.5,-9]],
 [[-26,5],[-12,5],[-14.4,1],[-23,1]],
 [[-22,-1],[-15.5,-1],[-18,-5],[-19.2,-5]],
 [[6.9,5],[25.5,5],[22.7,1],[9.1,1]],
 [[10.4,-1],[21.3,-1],[18.1,-5],[12.7,-5]]]
 for(const a of pieces)plate(mark,m.badge,a.map(([x,y])=>[x*.004,y*.004]),-.004,.018,.0028)
 // Conform each embossed vertex to the actual chest facets, in suit space.
 mark.updateMatrix()
 const ray=new T.Raycaster(),q=new T.Vector3(),r=new T.Vector3(0,0,-1)
 for(const piece of mark.children){
  const pos=piece.geometry.attributes.position
  for(let i=0;i<pos.count;i++){
   const h=pos.getZ(i)
   q.fromBufferAttribute(pos,i).applyMatrix4(mark.matrix)
   q.z=1;ray.set(q,r)
   const hit=ray.intersectObject(hull,false)[0]
   pos.setXYZ(i,q.x,q.y,(hit?hit.point.z:.46)+h+.0035)
  }
  piece.geometry.computeVertexNormals()
 }
 mark.position.set(0,0,0);mark.rotation.set(0,0,0)
 return mark
}
export function buildTorso(p,m){
 const c=group(p,'Heavy suit • torso')
 loft(c,m.black,[[1.455,.398,.29],[1.486,.428,.312],[1.556,.449,.34],[1.61,.429,.325]],40,2.35)
 wrap(c,m.dark,0,2);wrap(c,m.black,2,3);const shell=wrap(c,m.ivory,3,hull.length-1)
 // Fine keel highlight in the convex fold that runs up the centre.
 const seam=hull.slice(3,11).map((_,i)=>sternum(0,i+3,1.002))
 pipe(c,m.steel,seam,.0032,18,5)
 // Recessed collar. Its front rim dips below the pilot's chin.
 loft(c,m.black,[[2.206,.21,.20,0,.27],[2.306,.266,.262,0,.274],[2.311,.265,.248,0,.271]],40,2.28)
 const points=[[.189,-.106],[.266,-.103],[.29,-.054],[.299,-.006],[.294,-.002],[.282,-.002],[.271,-.010],[.188,-.056]]
 function band(first,last,mat){
  mesh(c,surface(48,last-first,(u,v,i,j)=>{
   const t=u*2*PI,[r,y]=points[j+first]
   return [r*sin(t),2.282+.107*Math.abs(sin(t))+.045*(1-cos(t))+y,.284+r*cos(t)]
  },false,true),mat)
 }
 band(0,3,m.ivory);band(3,5,m.steel);band(5,7,m.black)
 loft(c,m.dark,[[2.18,.477,.276,0,-.117],[2.368,.459,.263,0,-.143],[2.484,.404,.152,0,-.13],[2.50,.37,.13,0,-.137],[2.504,.341,.115,0,-.137]],36,3.4)
 for(const s of [-1,1]){
  // under-arm armor
  ball(c,m.black,[s*.535,2.073,-.035],[.277,.30,.33])
  for(let k=0;k<4;k++){
   const x=s*(.31+.071*k)
   rod(c,m.tile,[x,2.287,-.144],[x,2.37-.028*k,.154],.046,12)
   box(c,m.dark,[x,2.505,-.153],[.056,.02,.172],.008,1)
  }
  const path=[1.636,1.69,1.75,1.79,1.86,1.96,2.13].map((y,i)=>[s*(.46+.02*i),y,-.128])
  pipe(c,m.dark,path,.046,12)
  for(let j=0;j<3;j++){
   const t=box(c,j===0?m.dark:m.tile,[s*(.498+j*.036),1.676+j*.079,-.035],[.072,.058,.349],.018,1)
   t.rotation.z=-s*.4
  }
 }
 belly(c,shell,m)
 insignia(c,m,shell)
 return [-1,1].map(s=>louvres(c,m,s))
}
export {pauldron} from './shoulders.mjs'

// A replaceable ventral plate with a rolled return under the louvres. All
// heights are sampled on the original folded sternum, including the fasteners.
function belly(parent,shell,m){
 const ray=new T.Raycaster(),from=new T.Vector3(),dir=new T.Vector3(0,0,-1)
 function point(x,y,d){
  ray.set(from.set(x,y,1),dir)
  const h=ray.intersectObject(shell,false)[0]
  if(!h)throw new Error('breastplate projection outside hull')
  return [x,y,h.point.z+d]
 }
 const span=[0,.02,.128,.154,.19,.223,.276,.311,.352]
 const hi=[1.91,1.902,1.863,1.854,1.852,1.822,1.763,1.75,1.724]
 const lo=[1.661,1.663,1.659,1.657,1.658,1.662,1.666,1.673,1.694]
 for(const sign of [-1,1]){
  const f=(mat,d,expand,rows)=>{
   const g=surface(span.length-1,rows.length-1,(u,v,i,j)=>{
    const [k,h]=rows[j],x=span[i]+expand*u
    const y=(1-k)*(hi[i]+expand)+k*(lo[i]-expand)
    return point(sign*x,y,d+h+(1-u)*.004)
   },sign>0)
   mesh(parent,g,mat,'Sternum • overlap')
  }
  f(m.recess,.005,.013,[[0,0],[.09,.006],[.44,.005],[.72,.005],[1,0]])
  f(m.ivory,.013,.0,[[0,0],[.078,.014],[.19,.015],[.815,.012],[.93,.006],[1.,-.003]])
  f(m.steel,.012,.001,[[.003,0],[.019,.008],[.035,.009]])
  f(m.badge,.012,.001,[[.918,.01],[.94,.009],[.993,.001]])
  for(const [x,y,r,d] of [[.187,1.744,.018,.028],[.143,2.096,.0125,0],[.375,1.743,.013,0]]){
   const p=(z)=>point(sign*x,y,d+z)
   rod(parent,m.recess,p(-.012),p(.006),r,12)
   rod(parent,m.steel,p(.004),p(.01),r*.704,8,r*.62)
   rod(parent,m.recess,p(.0095),p(.0102),r*.34,6)
  }
 }
}
