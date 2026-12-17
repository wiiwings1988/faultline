import type {Pos,Rock} from '../../../../domain/shared.ts'
import {smooth,wave,snowBase} from './surface.ts'

export type SnowSite={
  rocks:readonly Rock[]
  pads:readonly Pos[]
  shore?:readonly Pos[]
}

// Bake only when the prevailing wind preset changes. An individual gust
// bends grass and blows particles, but cannot move an entire snow bank.
export function shapeSnow(bed:Float32Array,columns:number,rows:number,cell:number,
  site:SnowSite,angle:number,strength:number) {
  const wind=angle*Math.PI/180,c=Math.cos(wind),s=Math.sin(wind)
  const transport=smooth(0,1.8,strength)
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const x=i*cell,z=j*cell
    const a=x*c+z*s,b=z*c-x*s
    const basin=wave(863,x/223,z/172)
    const roll=wave(463,x/96,z/105)
    // Long, curved wind-packed shelves, with a shallow approach and a
    // shorter slip face. Their crests break up into narrow feathered lips.
    const bend=64*(roll-.5)+18*(wave(376,x/53,z/39)-.5)
    const sheet=wave(391,(a+bend)/164,(b+bend)/58)
    const feather=wave(941,a/77,(b+bend*.53)/16)
    const drift=.58*sheet+.28*basin+.14*roll
    const ridge=smooth(.34,.70,drift)
    const lip=smooth(.48,.63,drift)*(1-smooth(.63,.75,drift))
    const scour=1-smooth(.17,.38,drift)
    const powder=(snowBase(x,z)-3.6)*.65+1.05*(feather-.5)
    const level=2.15+1.55*basin+powder+ridge*(4.8+2.6*transport)
      +lip*feather*(1.8+transport)-scour*(2.3+.7*transport)
    bed[j*columns+i]=Math.max(.08,level)
  }
  // Only visit the neighbourhood of each feature, not all obstacles per
  // texel. Coordinates are anchored to the original continuous land surface.
  function patch(x:number,z:number,rx:number,rz:number,visit:(k:number,dx:number,dz:number)=>void){
    const x0=Math.max(0,Math.ceil((x-rx)/cell)),x1=Math.min(columns-1,Math.floor((x+rx)/cell))
    const z0=Math.max(0,Math.ceil((z-rz)/cell)),z1=Math.min(rows-1,Math.floor((z+rz)/cell))
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)visit(j*columns+i,i*cell-x,j*cell-z)
  }
  for(const rock of site.rocks){
    const reach=rock.r+120
    patch(rock.x,rock.y,reach,reach,(k,dx,dz)=>{
      const distance=Math.hypot(dx,dz)
      const downwind=(dx*c+dz*s)/Math.max(1,distance)
      const d=distance-rock.r+(wave(855,(rock.x+dx)/37,(rock.y+dz)/29)-.5)*14
      const lee=smooth(-.52,.92,downwind)
      const foot=smooth(-28,3,d)*(1-smooth(5,44+lee*64,d))
      const packed=(4.7+lee*(6+6*transport))*foot
      const swept=transport*(1-lee)*smooth(7,22,d)*(1-smooth(22,58,d))
      bed[k]=Math.min(17,Math.max(.12,bed[k]*(1-.52*swept)+packed))
    })
  }
  // Shallow, irregular service yards keep ramps, treads and small vehicles
  // legible. The mask comes from the fixed map, never from unit radii.
  for(const pad of site.pads){
    patch(pad.x,pad.y,233,220,(k,dx,dz)=>{
      const margin=Math.max(Math.abs(dx),Math.abs(dz)*1.08,(Math.abs(dx)+Math.abs(dz))*.67)
      const yard=1-smooth(69,204,margin+22*(wave(88,dx/64,dz/50)-.5))
      bed[k]*=1-.62*yard
    })
  }
  // At the edge taper down to the cliff lip. The already clipped mesh
  // determines where land ends; this pass never generates cells in water.
  const shore=site.shore
  if(shore)for(let i=0;i<shore.length;i++){
    const a=shore[i],b=shore[(i+1)%shore.length],dx=b.x-a.x,dz=b.y-a.y
    const lengthSq=dx*dx+dz*dz
    if(lengthSq<.01)continue
    patch((a.x+b.x)*.5,(a.y+b.y)*.5,Math.abs(dx)*.5+30,Math.abs(dz)*.5+30,(k,x,z)=>{
      const u=Math.max(-.5,Math.min(.5,(x*dx+z*dz)/lengthSq))
      const d=Math.hypot(x-dx*u,z-dz*u)
      bed[k]=Math.min(bed[k],.18+17*smooth(0,30,d))
    })
  }
}
