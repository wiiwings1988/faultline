import {SphereGeometry} from 'three'
import {group,mesh,surface,rod,box} from '../../../firebat/07/model/geo.mjs'
import {pilot} from './pilot.mjs'
export {paintPilot} from './complexion.mjs'

const {PI,sin,cos}=Math
const lip=1.356
const shellStart=1.495
const shellEnd=2.995

// Both pressure shells use the same +Z polar axis. Keeping the optical
// surface separate lets the renderer tint its edges without tinting the man.
function dome(p,mat,high,front) {
  const start=front ? 0 : shellStart
  // Keep the front optical curve smooth. The rear is a hidden gasket under
  // individual ceramic plates and needs only enough facets to seal the gaps.
  const geometry=new SphereGeometry(1,front?(high?60:24):(high?24:12),front?(high?17:7):(high?7:4),
    0,2*PI,start,front?lip:PI-start)
  geometry.rotateX(PI/2)
  geometry.scale(...(front ? [200,211,234] : [199,210,223]))
  return mesh(p,geometry,mat)
}

// Gasket profiles progress from the lining, through the lens seat, and
// back down over the outer shell. Coordinates are millimetres, [radius,z].
function bead(p,mat,high,profile) {
  mesh(p,surface(high?48:24,profile.length-1,(u,v,i,j)=>{
    const [r,z]=profile[j], a=u*PI*2
    return [r*sin(a),r*1.055*cos(a),z]
  },false,true),mat)
}

// Six removable crown plates sit in a continuous dark seal. The locking band
// overlaps the rear edge of the ceramic cheeks at the maintenance split.
function crown(p,m,high){
  for(let k=0;k<6;k++){
    const sweep=(u,b,r)=>{
      const a=(u+k+.5)*PI/3+(.5-u)*(high?.024:.035)
      return [r*sin(a)*sin(b),(r+11)*cos(a)*sin(b),(r+27)*cos(b)]
    }
    const panel=(from,to,n)=>{
      mesh(p,surface(high?10:4,n,(u,v)=>{
        const edge=u===0||u===1||v===0||v===1
        const b=from+(to-from)*v
        return sweep(u,b,edge?(high?202:204):206)
      }),m.ivory)
    }
    panel(shellStart,2.2,high?7:3)
    panel(2.25,shellEnd,high?7:2)
    if(high){
      mesh(p,surface(10,2,(u,v)=>sweep(u,2.19+.071*v,203+3*sin(v*PI))),m.steel)
      for(const u of [.08,.92]){
        for(const b of [1.59,2.128,2.32]){
          rod(p,m.iron,sweep(u,b,199),sweep(u,b,207),5,6)
        }
      }
    }
  }
}

function casing(p,m,high){
  dome(p,m.iron,high,false)
  bead(p,m.rubber,high,[[94,-139],[168,24],[185,52],[198,50]])
  bead(p,m.brass,high,[[192,55],[201,55],[206,46]])
  bead(p,m.steel,high,[[204,49],[208,42],[207,12]])
  if(high){
    bead(p,m.rubber,high,[[205,37],[209,35],[209,29],[206,27]])
    bead(p,m.iron,high,[[169,34],[175,43],[187,52]])
  }
  crown(p,m,high)
  rod(p,m.iron,[0,0,-235],[0,0,-220],35,high?24:10)
  if(high){
    rod(p,m.steel,[0,0,-237],[0,0,-233],28,20)
    rod(p,m.iron,[0,0,-239],[0,0,-235],14,6)
    for(let k=0;k<12;k++){
      const a=PI/6*(k+.5)
      const lock=group(p,'',sin(a)*207,cos(a)*218,32)
      lock.rotation.z=-a
      box(lock,m.brass,[0,0,0],[17,8,36],0)
      rod(lock,m.iron,[0,2,0],[0,6,0],5,6)
      rod(lock,m.brass,[0,5,0],[0,7,0],2.7,6)
    }
  }
  for(const s of [-1,1]){
    const pin=x=>[s*x,-6,13]
    rod(p,m.iron,pin(189),pin(211),49,high?24:8)
    rod(p,m.steel,pin(209),pin(216),36,high?24:8)
    rod(p,m.rubber,pin(215),pin(218),20,high?18:6)
    if(high){
      rod(p,m.brass,pin(216),pin(220),13,6)
      for(const a of [-.38,.38]){
        const tab=box(p,m.steel,[s*204*cos(a),213*sin(a),35],[10,24,39],2,1)
        tab.rotation.z=s*a
      }
    }
  }
}

export function helmet(parent,m,high){
  const p=group(parent,'PressureHelmet')
  p.scale.setScalar(.001)
  pilot(p,m,high)
  casing(p,m,high)
  const glass=dome(p,m.visor,high,true)
  glass.castShadow=glass.receiveShadow=false
}
