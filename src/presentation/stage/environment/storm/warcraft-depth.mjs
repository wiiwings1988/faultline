// PLACEHOLDER_WC3. The four source ramps are the supplied water.slk
// Smin/Smax/Dmin/Dmax RGBA entries. ui/miscdata.txt [Water] uses depth
// 10..64 for shallow colours, 64..72 for deep colours; pathing is separate.
const ramps={
  I:[[255,255,255,10],[240,240,240,219],[117,117,117,219],[150,180,220,180]],
  B:[[255,255,255,10],[200,117,200,255],[117,117,255,219],[255,255,255,250]],
  Z:[[255,255,255,10],[117,117,200,219],[117,117,200,219],[96,96,192,250]],
  G:[[100,200,150,10],[150,255,250,150],[200,255,250,219],[150,250,190,250]],
}

// Local linear-light base response under the imported tint. Values account
// for the source texture being a multiplier, not an opaque RGB swatch.
const light={
  I:{shallows:[.071,.158,.232],basin:[.036,.095,.188],crest:[.36,.64,.84],speed:1},
  B:{shallows:[.106,.228,.274],basin:[.026,.079,.142],crest:[.49,.57,.68],speed:1},
  Z:{shallows:[.043,.336,.302],basin:[.018,.162,.245],crest:[.37,.88,.82],speed:1},
  G:{shallows:[.033,.174,.131],basin:[.022,.076,.074],crest:[.36,.75,.59],speed:.8},
}
const clamp=x=>Math.max(0,Math.min(1,x))
export function depthTint(tileset,d){
  const colors=ramps[tileset]
  if(!colors)return
  const pair=d<=64?0:2
  const f=pair?clamp((d-64)/8):clamp((d-10)/54)
  return colors[pair].map((start,i)=>(start+(colors[pair+1][i]-start)*f)/255)
}

export function waterProfile(grid){
  if(!grid.sourceDepth)return
  return light[grid.tileset]
}

// W3E vertices are 48 units apart, start in the lower left and include the
// far corner. Reconstruct the smooth depth without changing the WPM mask.
export function projectedDepth(grid,x,z){
  const {sourceDepth,width,height}=grid
  if(!sourceDepth)return 0
  const u=Math.min(width,Math.max(0,x))/3,v=(height-Math.min(height,Math.max(0,z)))/3
  const stride=width/3+1,i=Math.min(stride-2,Math.floor(u)),j=Math.min(height/3-1,Math.floor(v))
  const a=u-i,b=v-j,k=i+j*stride
  return (sourceDepth[k]*(1-a)+sourceDepth[k+1]*a)*(1-b)+
    (sourceDepth[k+stride]*(1-a)+sourceDepth[k+stride+1]*a)*b
}

// CIsn is the first cliff ID in Icecrown but uses Cliff1. CIrb is
// the second and uses Cliff0. An unpainted cliff gets the default chart.
export function cliffChart(grid,x,z){
  if(!grid.cliffs)return 1
  const i=Math.round(Math.max(0,Math.min(grid.width*16,x))/48)
  const j=Math.round(Math.max(0,Math.min(grid.height*16,grid.height*16-z))/48)
  const slot=grid.cliffs[i+j*(grid.width/3+1)]
  if(slot!==0 && slot!==1)return 1
  return grid.tileset==='I'?1-slot:slot
}
