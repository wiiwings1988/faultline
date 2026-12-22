// 04A | Model metres in the neutral torso frame. X left, Y up, Z forward.
// The installation is mirrored on X. Angles are around local +X, in radians.
// Each cell is relative to the case centre. In firing pose 0,1 are the
// upper row, 2,3 the lower row. In each row the inboard tube goes first.
export const POD={
  stowed:[.225,1.020,-.300],
  open:[.473,1.300,-.080],
  base:[.178,.994,-.120],
  tip:[0,-.198,.138],
  hinge:[0,.315,-.118],
  cells:[[-.052,.315,-.052],[.052,.315,-.052],[-.052,.315,.052],[.052,.315,.052]],
  width:.252,length:.630,depth:.240,
  pitch:70*Math.PI/180,lid:-106.93*Math.PI/180,
  linkLength:.174,rodLength:.178,
}

export const pack=[-1,1].map(side=>{
  const id=side<0?'R':'L'
  const mirror=([x,y,z])=>[x*side,y,z]
  const center=mirror(POD.stowed)
  const point=([x,y,z])=>[center[0]+side*x,center[1]+y,center[2]+z]
  return {
    id,side,center,
    deployed:mirror(POD.open),pitch:POD.pitch,open:POD.lid,
    base:mirror(POD.base),mount:point(POD.tip),hinge:point(POD.hinge),
    cells:POD.cells.map(point),
  }
})

// Legacy pair of inspection anchors. The launch positions follow the eight
// cell centres above. The case face normal is +Y when stowed.
export const ports=pack.map(({id,side,cells})=>({
  side,joint:'Pod'+id,tip:cells[0],axis:[0,-1,0],
}))
