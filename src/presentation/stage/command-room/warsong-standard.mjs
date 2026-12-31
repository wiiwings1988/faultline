// A single tied edge, two deep folds and a fraying trailing edge. The
// crest, holes, shadows and the back of the standard move with the cloth.
import * as T from 'three'

const {sin,cos,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(sin(i*34.713)*23541.813,1)

function dyedLinen(){
  const canvas=document.createElement('canvas')
  canvas.width=1536
  canvas.height=512
  const ctx=canvas.getContext('2d')
  const g=ctx.createLinearGradient(0,0,0,512)
  for(const [stop,c] of [[0,'#6d1418'],[.085,'#a2201c'],[.36,'#bc231a'],[.78,'#94111c'],[1,'#4d1017']])g.addColorStop(stop,c)
  ctx.fillStyle=g
  ctx.fillRect(0,0,1536,512)
  function stroke(points,color){
    ctx.fillStyle=color
    ctx.beginPath()
    for(const [x,y] of points)ctx.lineTo(x,y)
    ctx.closePath()
    ctx.fill()
  }
  for(const y of [17,26,484,491]){
    ctx.fillStyle='#e4854a90'
    ctx.fillRect(0,y,1480,3)
  }
  // Worn ivory paint over a dark iron lozenge. The broken strokes point
  // away from the pole, following the direction of the weave.
  ctx.save()
  ctx.translate(245,247)
  ctx.scale(.88,1)
  stroke([[-188,4],[3,-194],[205,9],[3,190]],'#4d1011')
  stroke([[-167,3],[0,-170],[172,6],[0,167]],'#dbaf77')
  stroke([[-148,2],[0,-151],[153,5],[0,148]],'#530f0e')
  for(let i=-1;i<=1;i++){
    const x=i*72
    stroke([[x-39,-153],[x-2,-132],[x+34,-59],[x+81,147],[x+47,111],[x+11,47]],'#2c1518')
    stroke([[x-42,-177],[x+4,-94],[x+52,121],[x+41,97],[x+50,157],[x+10,88],[x-28,-63]],'#ffdda0')
  }
  ctx.restore()
  for(let i=0;i<16000;i++){
    ctx.fillStyle=i%2?'#350a0c18':'#ffd08b0f'
    ctx.fillRect(rand(i+31)*1536,rand(i+499)*512,rand(i+119)*48,rand(i+3)*2.5)
  }
  ctx.globalCompositeOperation='destination-out'
  for(let i=0;i<136;i++){
    const x=225+rand(i+601)*1300,y=rand(i+993)*512
    const len=10+rand(i+166)*.095*x
    const w=(.75+rand(i+372)*6)*x/1500
    stroke([[x-len*.35,y],[x-7,y-w],[x+len*.44,y-w*.51],[x+len,y-w],[x+9,y+w]],'#000')
  }
  // Cut the fly in the alpha mask. Retain a regular grid and weave
  // even at the long tapered ends of the tears.
  for(const [y,cut,width] of [[29,362,26],[118,204,9],[197,453,27],[289,315,16],[368,157,8],[436,421,34],[502,237,11]]){
    stroke([[1536,y-width],[1536-cut*.4,y-width*.32],[1536-cut,y],
      [1536-cut*.2,y+width*.36],[1536,y+width]],'#000')
  }
  for(let i=0;i<169;i++){
    const y=rand(i+808)*512
    const x=1536-436*rand(i+12)*rand(i+63)
    stroke([[x,y],[1536,y-4],[1536,y+rand(i+433)*7]],'#000')
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  return map
}

function spear(root,length,wood,hand,lowerTie){
  const grip=new T.MeshStandardMaterial({color:0x45251e,roughness:.85})
  const iron=new T.MeshStandardMaterial({color:0x575159,metalness:.82,roughness:.38})
  const trim=new T.MeshStandardMaterial({color:0xab6839,metalness:.67,roughness:.35})
  const shaft=new T.MeshStandardMaterial({map:wood,color:0x986048,roughness:.71})
  function band(y,h,r,material,end=r){
    const mesh=new T.Mesh(new T.CylinderGeometry(end,r,h,14),material)
    mesh.position.y=y
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  }
  band(length/2,length,.335,shaft,.285)
  band(.62,1.5,.43,iron,.38)
  band(hand-.86,5.54,.409,grip)
  for(const y of [1.31,hand-3.58,hand+1.86,lowerTie,length-.3]){
    band(y,.48,.443,iron)
    band(y+.2,.1,.458,trim)
    band(y-.2,.09,.458,trim)
  }
  for(let i=0;i<8;i++)band(hand-3.26+i*.68,.108,.421,iron).rotation.z=.25
  band(length+.14,.52,.45,grip,.52)
  band(length+.49,.17,.55,trim)
  const point=new T.Mesh(new T.OctahedronGeometry(1),iron)
  point.scale.set(.71,1.54,.43)
  point.position.y=length+1.45
  point.castShadow=true
  root.add(point)
}

export function carryStandard(scene,chief,wood){
  const pole=new T.Group()
  // The cloth ties and finial stay high when the fist moves down.
  const length=34.45,tiedHeight=4.42
  // Derive the position of the wrap from the raised fist on the tilted
  // shaft, retaining clearance between its knuckles and the cloth ties.
  const palm=chief.grip(new T.Vector3())
  const up=new T.Vector3(0,1,0)
  const rise=palm.y+.24
  pole.position.set(palm.x-.237*rise,-.24,palm.z+.12*rise)
  const hand=palm.distanceTo(pole.position)
  const lowerTie=length-.34-tiedHeight
  spear(pole,length,wood,hand,lowerTie)
  const geo=new T.PlaneGeometry(1,1,100,34)
  const {position,uv}=geo.attributes
  position.setUsage(T.DynamicDrawUsage)
  const tex=dyedLinen()
  const cloth=new T.Mesh(geo,new T.MeshStandardMaterial({
    map:tex,alphaTest:.48,side:T.DoubleSide,roughness:.95,
    bumpMap:tex,bumpScale:.085,emissiveMap:tex,emissive:0x7e2b19,
  }))
  cloth.castShadow=cloth.receiveShadow=true
  cloth.frustumCulled=false
  pole.add(cloth)
  scene.add(pole)

  // Pin the ferrule in the sand. Breathing tips the whole shaft about
  // that point, instead of sliding the hand through a stationary prop.
  // A continuous span-wise curve carries the whole width of the
  // cloth. The hoist and its ties stay fixed, with more play at the fly.
  const columns=[]
  const {widthSegments:across,heightSegments:down}=geo.parameters
  for(let col=0;col<=across;col++){
    const u=uv.getX(col),run=26.1*u
    const loose=1-Math.exp(-run*.25)
    const sag=sin(PI*u)
    columns.push({u,run,loose,sag,width:tiedHeight+loose*(.67+1.49*sag)})
  }
  function update(t,wind){
    pole.quaternion.setFromUnitVectors(up,chief.grip(palm).sub(pole.position).normalize())
    for(let col=0;col<=across;col++){
      const {u,run,loose,sag,width}=columns[col]
      const phase=run*.47-3.36*t+.38*sin(1.2*t)
      const fold=sin(phase)+.24*sin(2.1*phase-.74*t)
      const x=-.15-run*(.947+.028*wind)+.18*loose*cos(phase)
      // Counter the staff's lean, bow gently behind the chief, and let
      // the tattered fly pass in front of the mane above the wolf's eyes.
      const y=length-.34-.221*run-.79*sag+1.34*u*u+loose*(.49*fold+.45*(wind-.9))
      const z=loose*(-4.12-1.53*sag+1.22*wind*fold)
      for(let row=0;row<=down;row++){
        const i=row*(across+1)+col,v=1-uv.getY(i)
        const ripple=loose*(.38+.62*u)*sin(1.7*phase-3.2*v)
        position.setXYZ(i,x+.22*ripple,y-width*v+.23*ripple,
          z+.64*ripple+loose*.82*(v-.5)*cos(phase))
      }
    }
    position.needsUpdate=true
    geo.computeVertexNormals()
  }
  return {pole,cloth,update}
}
