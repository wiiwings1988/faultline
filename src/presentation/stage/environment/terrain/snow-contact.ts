import {D, type Entity} from '../../../../domain/shared.ts'
import {smooth} from './surface.ts'

// Body-local X is across the chassis, +Z points forward. Poses contain only
// values. The snow surface never reaches into the model hierarchy or skeleton.
export type Sole = {x:number,z:number,width:number,length:number,cut:number,
  yaw?:number,heel?:number,toe?:number,tread?:boolean,gait?:boolean}
export type SnowPose = Entity & {soles?:readonly Sole[]}
const plate=(x:number,z:number,width:number,length:number,cut:number):Sole=>({x,z,width,length,cut})
const pair=(x:number,z:number,width:number,length:number,cut:number)=>
  [plate(-x,z,width,length,cut),plate(x,z,width,length,cut)]
const tracks=(x:number,z:number,width:number,length:number,cut:number)=>
  pair(x,z,width,length,cut).map(foot=>({...foot,tread:true}))
const foundation=(width:number,length:number)=>plate(0,0,width,length,width*.2)

// The dimensions are those of the actual underside plates in the industrial
// blueprints. No combat radius or selection radius enters a snow impression.
const soles:Partial<Record<Entity['kind'],Sole[]>>={
  firebat:[{...plate(-6.4,2.5,7.3,11,1.8),yaw:-.095},{...plate(6.6,-.55,7.3,11,1.8),yaw:.321}],
  marine:pair(4.45,1.05,5.88,8.26,1.1),
  striker:pair(7.1,.7,9.7,14.2,2.2),
  worker:tracks(10.5,-1,8.5,27,3),
  ranger:tracks(11.4,0,8.7,34,2.5),
  // Chassis without a model-supplied contact rig use paired running bands.
  // In particular an SCV is tracked only when its current skin says so.
  sc2_siege_tank:tracks(17,0,10,35,2.5),
  sc2_siege_tank_sieged:tracks(17,0,10,35,2.5),
  sc2_cyclone:tracks(14,0,8,31,2.2),
  sc2_hellion:tracks(12.5,0,5.8,24,1.8),
  hq:[foundation(165,142),plate(0,63,48,34,6)],
  bay:[foundation(131,109),plate(8,48,59,34,6)],
  relay:[foundation(77,60)],
  turret:[foundation(70,62)],
  ore:[plate(0,0,58,58,0)]
}
soles.sc2_marine=soles.marine
soles.sc2_firebat=soles.firebat
soles.medic=soles.marine

const none:readonly Sole[]=[]
export function snowFeet(e:SnowPose):readonly Sole[]{
  if(e.flying||e.burrowed||e.hp<=0||e.started===false||(e.cliffJumpTicks??0)>0)return none
  if(e.soles)return e.soles
  const spec=D[e.kind]
  return soles[e.kind]??=(spec.building?[foundation(spec.r*1.65,spec.r*1.5)]:
    pair(spec.r*.36,0,spec.r*.38,spec.r*.62,spec.r*.1))
}

// The turret can aim independently. Ground movement uses the chassis.
export function snowHeading(e:SnowPose):number{
  switch(e.kind){
    case 'sc2_siege_tank':case 'sc2_siege_tank_sieged':case 'sc2_cyclone':case 'sc2_thor':
      return e.hullAngle??e.angle
    default:return e.angle
  }
}

export function soleLoad(heel:number,toe:number,t:number):number{
  return 1-smooth(.25,1.6,heel+(toe-heel)*Math.max(0,Math.min(1,t)))
}

// Nine faces around the mineral seam's stone footing.
const faces=Array.from({length:9},(_,i)=>{
  const a=(i+.5)*Math.PI*2/9
  return {x:Math.cos(a),z:Math.sin(a)}
})
function seam(x:number,z:number){
  let d=-Infinity
  for(const v of faces)d=Math.max(d,v.x*x+v.z*z)
  return d-29*Math.cos(Math.PI/9)
}

export type SnowDirtyRect = {x0:number,x1:number,z0:number,z1:number}

export function pressSnow(
  e:SnowPose,
  contact:Float32Array,
  columns:number,
  rows:number,
  cell:number,
  dirty?:SnowDirtyRect,
){
  const feet=snowFeet(e)
  if(!feet.length)return
  const spec=D[e.kind]
  const mobile=!spec.building
  // The turret head turns independently of its stationary bottom plate.
  const yaw=mobile?Math.PI/2-snowHeading(e):(e.kind==='ore'||e.kind==='sc2_mineral')?e.id*1.725:0
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const foot of feet){
    const cx=e.x+c*foot.x+s*foot.z,cz=e.y-s*foot.x+c*foot.z
    const a=yaw+(foot.yaw??0),ux=Math.cos(a),uz=Math.sin(a)
    const w=foot.width*.5,l=foot.length*.5,edge=cell*(mobile?.45:.7)
    const rx=Math.abs(ux)*w+Math.abs(uz)*l+edge,rz=Math.abs(uz)*w+Math.abs(ux)*l+edge
    const x0=Math.max(0,Math.ceil((cx-rx)/cell)),x1=Math.min(columns-1,Math.floor((cx+rx)/cell))
    const z0=Math.max(0,Math.ceil((cz-rz)/cell)),z1=Math.min(rows-1,Math.floor((cz+rz)/cell))
    const heel=foot.heel??0,toe=foot.toe??0
    if(Math.min(heel,toe)>=1.6||x0>x1||z0>z1)continue
    const flatLoad=heel===toe?soleLoad(heel,toe,0):undefined
    if(dirty){
      if(x0<dirty.x0)dirty.x0=x0
      if(x1>dirty.x1)dirty.x1=x1
      if(z0<dirty.z0)dirty.z0=z0
      if(z1>dirty.z1)dirty.z1=z1
    }
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const dx=i*cell-cx,dz=j*cell-cz,x=dx*ux-dz*uz,z=dz*ux+dx*uz
      const u=Math.abs(x)-w,v=Math.abs(z)-l
      const distance=e.kind==='ore'?seam(x,z):Math.max(u,v,(u+v+foot.cut)*Math.SQRT1_2)
      if(distance>=edge)continue
      const load=flatLoad??soleLoad(heel,toe,.5+z/Math.max(.01,foot.length))
      const k=j*columns+i
      contact[k]=Math.max(contact[k],load*(1-smooth(-.4,edge,distance)))
    }
  }
}
