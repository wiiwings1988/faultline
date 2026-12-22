// Left arm shop dimensions in mm, relative to the elbow axis. +X outboard,
// +Y up the arm toward the shoulder, +Z along the back of the glove.
// The right installation reflects X. Distances are the same on both sides.
export const shoulder=[0,167,3], elbow=[0,0,0], strike=[0,-440,0]
export const mount=[465,650,6]

// Each piece is specified once for both the orthographic drawings and tooling.
// Sections read [height, x, z, width, depth, corner cut]. Rotations in degrees.
export function layout(){
  const parts=[]
  let group='fork'
  const block=(paint,p,dimensions,cut=0,rotation=[0,0,0])=>
    parts.push({group,paint,p,dimensions,cut,rotation})
  const section=(paint,profile)=>parts.push({group,paint,profile})
  const axle=(paint,from,to,r,segments=8)=>parts.push({group,paint,from,to,r,segments})

  function bearing([,y,z],r){
    const pin=(paint,x0,x1,d,n=8)=>axle(paint,[x0,y,z],[x1,y,z],d,n)
    pin('joint',-73,74,r,10)
    pin('steel',66,80,.88*r,10)
    pin('brass',80,85,.63*r)
    pin('bolt',85,89,.37*r,6)
    pin('steel',-79,-68,.68*r)
  }
  bearing(shoulder,54)
  for(const dir of [-1,1]){
    block('steel',[dir*39,83,1],[38,150,70],9)
    block('slot',[dir*39,83,36],[19,58,4])
  }
  block('joint',[0,80,-7],[52,50,40])

  group='drive'
  bearing(elbow,64)
  // Inner load path is continuous from the elbow to the metacarpal block.
  section('joint',[
    [-338,0,0,168,145,30],[-213,0,0,144,134,29],
    [-80,0,0,165,146,30],[-5,0,0,112,102,21],
  ])
  section('plate',[
    [-83,0,1,202,172,34],[-65,0,2,214,184,39],
    [-34,0,2,199,180,35],[-14,0,1,157,138,34],
  ])
  section('team',[
    [-182,0,1,191,168,27],[-167,0,1,209,191,34],
    [-92,0,2,214,190,34],[-80,0,2,193,173,28],
  ])
  // One pair of bright rams feeds the broad cuff. Bronze glands stay recessed.
  for(const side of [-1,1]){
    const shaft=(paint,a,b,r)=>axle(paint,[side*85,a,52],[side*85,b,52],r)
    shaft('joint',-190,-114,32)
    shaft('brass',-199,-181,30)
    shaft('edge',-268,-195,19)
    block('decal',[side*21,-109,98],[21,35,4],0,[0,0,21])
  }
  block('steel',[0,-218,73],[76,102,30],8)

  group='cuff'
  section('plate',[
    [-311,0,0,248,198,39],[-299,0,0,262,214,42],
    [-250,0,0,248,201,42],[-239,0,0,216,188,38],
  ])
  // Keep a single recognisable colour field over the back of each fist.
  block('navy',[0,-303,88],[226,110,53],16,[-6,0,0])
  block('team',[0,-305,103],[207,87,38],13,[-6,0,0])
  // Double chevrons match the rank bars on the shins.
  for(const x of [-19,19])block('decal',[x,-302,122],[22,49,5],0,[-6,0,28])
  for(const lateral of [-1,1])
    axle('bolt',[lateral*119,-275,0],[lateral*134,-275,0],16,7)

  group='hand'
  section('rubber',[
    [-424,0,1,236,148,31],[-403,0,0,256,171,29],
    [-321,0,0,249,178,37],[-283,0,0,202,157,36],
  ])
  // The index is closest to the wearer, little finger farthest away.
  // Independent strike shoes sit over a continuous dark rubber carrier.
  for(const [i,x] of [-99,-33,33,99].entries()){
    const toe=[-436,strike[1],strike[1],-421][i]
    block('steel',[x,toe+46,33],[60,92,151],10)
    block('edge',[x,toe+23,107],[45,20,13])
    block('joint',[x,toe+47,-52],[60,75,89],11,[-15,0,0])
    block('bolt',[x,toe+86,-80],[55,56,44],0,[16,0,0])
  }
  // Wrapped thumb, inboard of the index. Two interlocking armoured segments.
  axle('brass',[-154,-317,-46],[-109,-317,-46],28)
  block('steel',[-116,-329,-57],[61,100,83],14,[29,-8,-10])
  block('light',[-68,-363,-100],[115,57,58],13,[8,-9,-10])
  return parts
}
