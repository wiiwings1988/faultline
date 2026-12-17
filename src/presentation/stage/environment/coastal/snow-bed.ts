import type {Pos,Rock} from '../../../../domain/shared.ts'
import {smooth,wave} from '../terrain/surface.ts'
import type {SnowBed} from '../terrain/snow-state.ts'

type Shelf={
  rocks:readonly Rock[],starts:readonly Pos[],shore:readonly Pos[],
  rockHeightAt:(x:number,z:number)=>number,
  tufts:readonly {x:number,z:number,size:number}[],
  layout:{data:Uint8Array,width:number,height:number}
}

// The layout's alpha channel is an idealised, constant-width service route.
// Sample it between texel centres so a worn shoulder can wander smoothly
// across the route without inheriting the four-unit raster's steps.
function roadAt({data,width,height}:Shelf['layout'],x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z)
  if(i<0||j<0||i>=width-1||j>=height-1)return 0
  const k=(j*width+i)*4+3,next=k+width*4,u=x-i,v=z-j
  return ((data[k]*(1-u)+data[k+4]*u)*(1-v)+(data[next]*(1-u)+data[next+4]*u)*v)/255
}

// A single, map-anchored pack. The two cached coefficients are how much
// snow settles here and how much is lost before the substrate disappears.
// Changing the amount can therefore grow a bank sideways as well as upwards.
export class CoastalSnowBed implements SnowBed {
  private readonly site:Shelf
  private pack?:{gain:Float32Array,loss:Float32Array,angle:number,force:number}
  constructor(site:Shelf){this.site=site}

  settle(base:Float32Array,cols:number,rows:number,cell:number,depth:number,angle:number,force:number){
    if(!this.pack||this.pack.angle!==angle||this.pack.force!==force){
      this.pack=this.bake(cols,rows,cell,angle,force)
    }
    const {gain,loss}=this.pack
    for(let k=0;k<base.length;k++){
      base[k]=Math.max(0,Math.min(24,gain[k]*depth-loss[k]))
    }
  }

  private bake(cols:number,rows:number,cell:number,angle:number,force:number){
    const {rocks,starts,rockHeightAt,tufts,shore,layout}=this.site
    const n=cols*rows,gain=new Float32Array(n),loss=new Float32Array(n)
    const stone=new Float32Array(n),margin=new Float32Array(n).fill(60)
    const plants=new Float32Array(n),apron=new Float32Array(n)
    const wx=Math.cos(angle*Math.PI/180),wz=Math.sin(angle*Math.PI/180)
    const wind=smooth(0,1.9,force),transport=smooth(0,.85,force)
    function patch(x:number,z:number,rx:number,rz:number,visit:(k:number,dx:number,dz:number)=>void){
      const x0=Math.max(0,Math.ceil((x-rx)/cell)),x1=Math.min(cols-1,Math.floor((x+rx)/cell))
      const z0=Math.max(0,Math.ceil((z-rz)/cell)),z1=Math.min(rows-1,Math.floor((z+rz)/cell))
      for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)visit(j*cols+i,i*cell-x,j*cell-z)
    }
    // Public disks bound the work, but the height of the continuous rock
    // mesh, including notches between adjoining faces, determines shelter.
    for(const r of rocks)patch(r.x,r.y,r.r,r.r,(k,x,z)=>{
      stone[k]=rockHeightAt(r.x+x,r.y+z)
    })
    for(let i=0;i<shore.length;i++){
      const a=shore[i],b=shore[(i+1)%shore.length],dx=b.x-a.x,dz=b.y-a.y
      const d2=dx*dx+dz*dz
      if(d2<.01)continue
      patch((a.x+b.x)*.5,(a.y+b.y)*.5,Math.abs(dx)*.5+60,Math.abs(dz)*.5+60,(k,x,z)=>{
        const u=Math.max(-.5,Math.min(.5,(dx*x+dz*z)/d2))
        margin[k]=Math.min(margin[k],Math.hypot(x-u*dx,z-u*dz))
      })
    }
    // Powder is caught between tussocks, with small disconnected lobes
    // behind them. Use the same planted roots as the animated grass.
    for(const {x,z,size} of tufts){
      const r=size*.65
      patch(x+wx*wind*r,z+wz*wind*r,2*r,2*r,(k,dx,dz)=>{
        const a=(dx*wx+dz*wz)/(r*(1+.9*wind)),b=(dz*wx-dx*wz)/r
        plants[k]=Math.max(plants[k],size*.29*smooth(1,.08,a*a+b*b))
      })
    }
    // Match the landing apron's elliptical rim and its rectangular ramp.
    // No actor centre, selection radius or hidden unit enters this field.
    for(const p of starts)patch(p.x,p.y,175,175,(k,x,z)=>{
      const distance=Math.min(Math.hypot(x,z/.91)-136,Math.max(Math.abs(x)-74,Math.abs(z-118)-23))
      const chipped=24*(wave(80,(x+p.x)/21,(z+p.y)/19)-.5)+11*(wave(27,x/9,z/8)-.5)
      apron[k]=smooth(16,-14,distance+chipped)
    })
    // Probe upstream over several distances. Bilinear samples prevent a
    // jagged outline when the prevailing wind crosses the sampling grid.
    const height=(x:number,z:number)=>{
      const i=Math.floor(x),j=Math.floor(z)
      if(i<0||i>=cols-1||j<0||j>=rows-1)return 0
      const k=j*cols+i,u=x-i,v=z-j
      return (stone[k]*(1-u)+stone[k+1]*u)*(1-v)+(stone[k+cols]*(1-u)+stone[k+cols+1]*u)*v
    }
    const vx=wx/cell,vz=wz/cell
    const sx=(layout.width-1)/(cols-1),sz=(layout.height-1)/(rows-1)
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*cols+i,x=i*cell,z=j*cell
      const site=4*(Math.round(j*sz)*layout.width+Math.round(i*sx))
      const yard=layout.data[site]/255
      // Domain warping follows no preferred direction. Open expanses stay
      // quiet, while the breaks between scoured soil and snow are ragged.
      const u=x+32*(wave(519,x/69,z/72)-.5),v=z+27*(wave(31,x/65,z/60)-.5)
      const broad=wave(796,(u+.51*v)/150,(v-.51*u)/150)
      const patchy=wave(901,(u-.72*v)/58,(v+.72*u)/58)
      const clod=wave(51,u/15,v/16),grit=wave(7,(x+.48*z)/7,(z-.48*x)/7)
      const breaks=.45*broad+.3*patchy+.17*clod+.08*grit
      const bare=smooth(.55,.77,breaks)
      // Roads favour scattered scuffs on exposed soil, not a depression
      // running from one pad to the next. Break the shoulders at different
      // scales and allow undisturbed snow to cross the full track.
      const offsetX=1.22*(u-x)+15*(clod-.5)+6*(grit-.5)
      const offsetZ=1.22*(v-z)+14*(patchy-.5)-8*(grit-.5)
      const route=roadAt(layout,(i+offsetX/cell)*sx,(j+offsetZ/cell)*sz)
      const pressure=.48*patchy+.29*clod+.16*broad+.07*grit
      const scuff=route*smooth(.28,.68,pressure)*(3.45+2.33*patchy)
      const wear=yard*.7
      const surface=5.45+1.55*(.5-broad)+1.08*(patchy-.5)+.86*(clod-.5)+.4*(grit-.5)
      const upwind=Math.max(height(i-vx*10,j-vz*10),height(i-vx*24,j-vz*24)*.85,
        height(i-vx*48,j-vz*48)*.56,height(i-vx*78,j-vz*78)*.23)
      const across=height(i+vx*17,j+vz*17)
      const lee=transport*smooth(3,31,upwind-stone[k])
      const exposed=transport*smooth(2,27,across-stone[k])*(1-lee)
      const hollow=smooth(3,23,.25*(height(i-4,j)+height(i+4,j)+height(i,j-4)+height(i,j+4))-stone[k])
      // A rounded shoulder with a short broken lip. Isolated lee pockets
      // remain deep; a convex windward foot can expose the mineral bed.
      const ledge=smooth(.13,.76,lee+.45*(patchy-.5)+.27*(clod-.5))*lee
      const bank=(4.2*hollow+(6+9*wind)*ledge)*(.76+.38*patchy+.12*clod)
      const grass=plants[k]*(.36+.95*smooth(.26,.77,.6*patchy+.4*clod))
      const rim=smooth(0,11,margin[k])
      const shelter=Math.max(lee,hollow,smooth(1,7,grass))
      gain[k]=rim*(surface*(1-.32*wear-.25*apron[k])+Math.max(grass,bank)+.25*Math.min(grass,bank))
      loss[k]=rim*(.58+1.55*wear+apron[k]*(1.23+1.98*clod)
        +(bare*(4.6+1.8*wind)+Math.max(0,scuff-2.2*yard)
        +exposed*(1.7+4.2*wind))*(1-.94*shelter))
    }
    return {gain,loss,angle,force}
  }
}
