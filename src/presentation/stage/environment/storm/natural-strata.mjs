// Bed spacing in world units, flattening across the slope, and the reach
// of a talus fan. Colours and wet/snow response belong to the active rock.
const beds={
  tree:     {spacing:10, taper:.25, dip:.12, reach:15},
  jungle:   {spacing:12, taper:.29, dip:.16, reach:17},
  badlands: {spacing: 7, taper:.44, dip:.09, reach:27},
  volcanic: {spacing:16, taper:.19, dip:.24, reach:22},
  desert:   {spacing: 6, taper:.46, dip:.08, reach:30},
  glacier:  {spacing:13, taper:.39, dip:.19, reach:21},
  twilight: {spacing: 9, taper:.34, dip:.22, reach:24},
}

export function beddingFor(style){
  return Object.hasOwn(beds,style)?beds[style]:null
}

// Share the downhill normal and the bedding datum between the principal
// mass and its satellites. Sample across more than one survey triangle
// so opposite sides of a single ridge keep a common strike.
export function ridgeAt(profile,bed,x,z,angle){
  const dx=bed(x-36,z)-bed(x+36,z),dz=bed(x,z-36)-bed(x,z+36)
  const fall=Math.hypot(dx,dz)
  const nx=fall>3?dx/fall:Math.sin(angle),nz=fall>3?dz/fall:-Math.cos(angle)
  return {profile,nx,nz,fall}
}

// Reuse the existing contour, facets and split faces. Sink the shoulder
// along the fall line, leaving the longest exposure along the strike.
export function dressBed(ring,bed,x,z,radius,rise,ridge,levels){
  const {profile:{spacing,taper,dip},nx,nz}=ridge
  const phase=.09*x-.055*z
  const plane=Math.round((bed+rise*.42+phase)/spacing)*spacing-phase
  if(levels.length===6){
    const seam=Math.max(.24,Math.min(.65,(plane-bed)/rise))
    levels[1][0]=seam-.049
    levels[2][0]=seam
    levels[3][0]=seam+.056
  }
  for(const point of ring){
    const cross=point.dx*nx+point.dz*nz
    point.recess=taper*(cross/radius)**2
    point.cap=Math.max(.48*rise,Math.min(1.12*rise,.46*point.cap+.42*rise-cross*dip))
  }
}

// Look for the break from descending rock to a flatter foot. The tip is
// checked again at placement, including the clearance around bases and ore.
export function findToe(ridge,bed,x,z,radius){
  if(ridge.fall<8||radius<12)return null
  const {nx,nz}=ridge
  const height=d=>bed(x+nx*d,z+nz*d)
  let high=height(0),mid=height(12),score=2.5,toe=0
  for(let d=12;d<=60;d+=12){
    const low=height(d+12),change=high-mid-Math.abs(mid-low)*.88
    if(change>score){score=change;toe=d}
    high=mid;mid=low
  }
  return toe?{x:x+nx*toe,z:z+nz*toe,nx,nz,reach:ridge.profile.reach}:null
}
