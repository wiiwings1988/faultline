import {cliffChart} from './warcraft-depth.mjs'
import {seeded,wave} from '../terrain/surface.ts'

// Bedding follows the surveyed contour. Bound the entire footprint, not just
// the centre: even a very narrow walkable shoulder must remain unobstructed.
function fits(grid,x,z,nx,nz,length,depth) {
  const tx=-nz,tz=nx
  const rx=Math.abs(tx)*length+Math.abs(nx)*depth
  const rz=Math.abs(tz)*length+Math.abs(nz)*depth
  if(x-rx<0||z-rz<0||x+rx>=grid.width*16||z+rz>=grid.height*16)return false
  const reach=8*(Math.abs(nx)+Math.abs(nz))
  for(let j=Math.floor((z-rz)/16);j<=Math.floor((z+rz)/16);j++){
    for(let i=Math.floor((x-rx)/16);i<=Math.floor((x+rx)/16);i++){
      const k=j*grid.width+i
      if(!grid.walk[k]&&!grid.ramps[k]&&!grid.wet[k])continue
      // Reject a traversable cell if its square intersects the actual
      // oriented footprint. An axis-aligned rectangle would also reject
      // empty corners, leaving breaks on narrow diagonal cliff strips.
      const dx=i*16+8-x,dz=j*16+8-z
      if(Math.abs(dx*nx+dz*nz)>depth+reach)continue
      if(Math.abs(dx*tx+dz*tz)>length+reach)continue
      return false
    }
  }
  return true
}

function stratum(rocks,grid,bed,x,z,nx,nz,length,depth,h,rng,masonry=false) {
  const tx=-nz,tz=nx
  let fit=false
  for(let i=0;i<5;i++){
    if(fits(grid,x,z,nx,nz,length+1,depth+1)){fit=true;break}
    // Preserve the strike of the ledge when fitting a narrow shoulder.
    length*=.84
    depth*=.68
    h*=.84
  }
  if(!fit||length<5||depth<3)return false
  const tint=(grid.tileset==='I'?-.24:grid.tileset==='B' ? .17 : -.07)+rng()*.19
  const light=.8+.34*rng()
  // Chiselled coping and natural strata have different fracture profiles.
  const profile=masonry?
    [[-1,-.5,.46],[-.89,.58,.79],[-.75,.6,1.08],[-.7,.5,.65],
      [-.59,.96,.82],[-.52,1,1.09],[.81,.74,1.08],[1,-.4,.72]]:
    [[-1,-.44,.54],[-.81,.45,.71],[-.69,.54,.96],[-.61,.36,.55],
      [-.51,.73,.83],[-.26,1,1.12],[.64,.48,1.06],[1,-.55,.72]]
  const slices=length>22?7:4
  let prev
  for(let i=0;i<=slices;i++){
    const t=i/slices,u=length*(2*t-1)
    const bevel=masonry?Math.min(1,Math.sin(Math.PI*t)*2.2):Math.sin(Math.PI*t)
    const span=depth*(masonry ? .88+.09*rng() : .53+.34*bevel+.13*rng())
    const fissure=1-(i===1?.13:i===slices-1?.19:0)
    const cap=h*(.78+.22*rng())
    const row=profile.map(([v,y])=>{
      const d=v*span*fissure
      const X=x+tx*u+nx*d,Z=z+tz*u+nz*d
      const rise=(y+.095*(rng()-.5))*cap*bevel
      return [X,bed(X,Z)+rise-(1-bevel)*2.5,Z]
    })
    if(prev)for(let j=0;j<row.length-1;j++){
      const face=[prev[j],row[j],row[j+1],prev[j+1]]
      rocks.face(face,light*profile[j][2]*(.92+.11*rng()),tint)
    }
    prev=row
  }
  return true
}

/** Never interpret a flat WPM blocker as a freestanding mountain. A dry
 * gradient is required, and lids and splinters tuck into the actual bed. */
export function addWarcraftCliffs(rocks,tile,sample){
  const {x,z,width,height,region,warcraft:grid,budget}=tile
  const bed=grid.displayHeightAt??region.heightAt
  const stride=budget<.6?34:22
  let count=0
  // Sample continuous world cells even when the render-block edge divides
  // one of them. Only the sector containing the sampled point owns a stone.
  for(let j=Math.floor(z/stride);j*stride<z+height;j++)for(let i=Math.floor(x/stride);i*stride<x+width;i++) {
    const rng=seeded(Math.imul(i,0x45d9f3b)^Math.imul(j,0x27d4eb2d)^0x6c1f1a1)
    const X=(i+.28+.44*rng())*stride,Z=(j+.28+.44*rng())*stride
    if(X<x||Z<z||X>=x+width||Z>=z+height||grid.sample(X,Z))continue
    const q=sample(X,Z)
    if(!q||q.walk||q.ramp||q.flooded)continue
    const dx=(bed(X+25,Z)-bed(X-25,Z))*.67+(bed(X+9,Z)-bed(X-9,Z))*.33
    const dz=(bed(X,Z+25)-bed(X,Z-25))*.67+(bed(X,Z+9)-bed(X,Z-9))*.33
    const steep=Math.hypot(dx,dz)
    if(steep<8)continue
    const slot=cliffChart(grid,X,Z)
    const masonry=grid.tileset==='I'?slot===0:(grid.tileset==='G'||grid.tileset==='Z')&&slot===1
    const strike=Math.atan2(dz,dx)+(masonry ? .11 : .35)*(wave(849,X/180,Z/207)-.5)
    const nx=Math.cos(strike),nz=Math.sin(strike)
    const length=21+19*rng(),depth=6+9*rng()
    const rise=Math.min(15,steep*.46)*(.76+.28*rng())
    if(!stratum(rocks,grid,bed,X,Z,nx,nz,length,depth,rise,rng,masonry))continue
    count++
    // Smaller broken pieces at the downhill toe share the same strike.
    if(budget>.58 && rng()<.48){
      const u=(rng()-.5)*length,v=depth*(.84+rng()*.53)
      const xx=X-nx*v-nz*u,zz=Z-nz*v+nx*u
      if(sample(xx,zz)&&stratum(rocks,grid,bed,xx,zz,nx,nz,length*.46,depth*.46,rise*.48,rng))count++
    }
  }
  return count
}
