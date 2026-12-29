// PLACEHOLDER_WC3. Private Icecrown LOD0 meshes, in the shared hangar's units.
// Only the inner shelf turns with the king. The surrounding crags stay put.
import * as T from 'three'
import {loadWc3Pack,disposeRig} from '../../models/wc3/load.mjs'
import {landscapeAssets} from '../environment/wc3-scenery-index.mjs'
import {PAD_TOP,PAD_RADIUS,segments} from './pad.mjs'

const {sin,cos,hypot,PI} = Math
const {smoothstep} = T.MathUtils
const rand = n => T.MathUtils.euclideanModulo(sin(n*71.97+38.15)*13574.25,1)

export async function loadIcecrown(loader,pack,resources,loadSurface) {
  const brush = async code => {
    const path=landscapeAssets.brushes?.[code]
    if (!path) return null
    const {default:sheet}=await loader.loadModule(path)
    const map=await loadSurface(sheet.color,resources)
    map.wrapS=map.wrapT=T.MirroredRepeatWrapping
    return map
  }
  const [models,ice,snow] = await Promise.all([
    loadWc3Pack(loader,pack).then(gltf=>{
      if (resources.disposed) disposeRig(gltf)
      else resources.roots.add(gltf.scene)
      return gltf.scene
    }),
    brush('Iice'),brush('Isnw'),
  ])
  return {models,ice,snow}
}

function terrain(scene,ice,snow) {
  const iceMat = new T.MeshPhysicalMaterial({map:ice,bumpMap:ice,bumpScale:.18,
    color:0x76aacc,roughness:.31,metalness:.08,clearcoat:.48,clearcoatRoughness:.24})
  const snowMat = new T.MeshStandardMaterial({map:snow,bumpMap:snow,bumpScale:.23,
    color:0xc0d6e9,roughness:.93,vertexColors:true})
  const ground = new T.PlaneGeometry(98,80,196,160).rotateX(-PI/2)
  const powder = ground.clone()
  const tones = []
  const p=ground.attributes.position
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), z=p.getZ(i), r=hypot(x,z)
    const bank=smoothstep(r,10.7,22)
    const fold=sin(.72*x+.9*cos(z*.53))+cos(1.12*z+.31*x)+.43*sin(2.13*x+1.24*z)
    const swell=sin(.22*x+.24*z)+.52*cos(.28*z-.23*x)
    const y=-.23+bank*(.21*fold+.53*swell)+.46*smoothstep(r,9.6,12.4)
      +smoothstep(Math.abs(x),12,22)*2.1-12*smoothstep(-z,17,37)
    const drift = .36*fold+.55*swell+.13*sin(4.5*z+x)+.49*smoothstep(Math.abs(x),7,17)
    // Where the bank thins it passes below the ice, exposing scoured channels.
    const lip=smoothstep(r,10.2,11.9)*(.28+.58*drift)-.31
    p.setY(i,y)
    powder.attributes.position.setY(i,y+lip+bank*.27)
    const c=.68+.2*drift
    tones.push(c*.92,c,c*1.08)
    const u=x/19+.06*sin(z*.29), v=z/19+.06*cos(x*.23)
    ground.attributes.uv.setXY(i,u,v)
    powder.attributes.uv.setXY(i,u*1.32,v*1.32)
  }
  powder.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  for (const [g,m] of [[ground,iceMat],[powder,snowMat]]) {
    g.computeVertexNormals()
    const bed=new T.Mesh(g,m)
    bed.receiveShadow=true
    scene.add(bed)
  }
  // Project narrow seams onto the same two triangles as the ice. Powder
  // sits on its own surface above them and naturally breaks up the lines.
  const {width,height,widthSegments,heightSegments}=ground.parameters
  const stride=widthSegments+1
  function iceHeight(x,z) {
    const col=(x/width+.5)*widthSegments,row=(z/height+.5)*heightSegments
    const i=Math.floor(col),j=Math.floor(row)
    const u=col-i,v=row-j,a=i+j*stride
    const b=p.getY(a+stride),d=p.getY(a+1)
    return u+v<=1 ? p.getY(a)*(1-u-v)+b*v+d*u
      : p.getY(a+stride+1)*(u+v-1)+b*(1-u)+d*(1-v)
  }
  return {material:iceMat,iceHeight}
}

function frozenPad(scene,{material,iceHeight}) {
  const rotor=new T.Group()
  rotor.position.y=PAD_TOP
  scene.add(rotor)
  const slab=new T.Mesh(new T.CylinderGeometry(10.28,10.68,1.28,128),material.clone())
  slab.position.y=-.64
  slab.material.color.setHex(0x7ea8bc)
  slab.castShadow=slab.receiveShadow=true
  rotor.add(slab)
  const seam=new T.MeshStandardMaterial({color:0x499eb6,emissive:0x2d98be,roughness:.32})
  segments(rotor,seam,[9.8,.013],[9.89,.013],12,.84,.016)
  segments(rotor,seam,[10.32,-.09],[10.37,-.24],21,.78,.02)
  // Fractures radiate from the load-bearing shelf into the stationary bed.
  const vertices=[]
  const point = (x,z) => vertices.push(x,iceHeight(x,z)+.014,z)
  for (let i=0;i<26;i++) {
    const angle=2*PI*(i+.65*rand(i))/26
    let x=10.55*sin(angle), z=10.55*cos(angle)
    const n=4+Math.floor(7*rand(i+20))
    for(let j=0;j<n;j++){
      const a=angle+(rand(i*12+j)-.5)*1.07
      const u=x+sin(a)*.42,v=z+cos(a)*.42
      const w=.045*(1-j/n), dx=w*cos(a), dz=-w*sin(a)
      point(x-dx,z-dz); point(u-dx,v-dz); point(x+dx,z+dz)
      point(x+dx,z+dz); point(u-dx,v-dz); point(u+dx,v+dz)
      x=u;z=v
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.computeVertexNormals()
  scene.add(new T.Mesh(geo,seam))
  return {rotor,update(t,turn){
    rotor.rotation.y=turn
    seam.emissiveIntensity=.34+.09*sin(t*1.5)
  }}
}

// Source pivots and buried skirts differ between rocks. Normalize each mesh
// around its base before placing it. Each type and shadow range is one draw.
function crags(scene,models,rotor) {
  const source = new Map(), batches = new Map()
  models.traverse(n=>{
    if (!n.isMesh) return
    const id=(n.userData.name||n.name).replace(/_\d+$/,'')
    const box = new T.Box3().setFromBufferAttribute(n.geometry.attributes.position)
    const dim=box.getSize(new T.Vector3())
    const center=box.getCenter(new T.Vector3())
    const normalize=new T.Matrix4().makeScale(1/dim.x,1/dim.y,1/dim.z)
      .multiply(new T.Matrix4().makeTranslation(-center.x,-box.min.y,-center.z))
    source.set(id,{geo:n.geometry,mat:n.material,normalize})
  })
  const shape=new T.Object3D()
  function place(kind,x,y,z,w,h,d,yaw,lean,zone='wall'){
    const key=kind+zone
    if (!source.has(kind)) throw Error('冰冠场景缺少本地模型 '+kind)
    if (!batches.has(key)) batches.set(key,{...source.get(kind),zone,kind,transforms:[]})
    const batch=batches.get(key)
    shape.position.set(x,y,z)
    shape.scale.set(w,h,d)
    shape.rotation.set(0,yaw,lean,'ZXY')
    shape.updateMatrix()
    batch.transforms.push(shape.matrix.clone().multiply(batch.normalize))
  }
  // Open a deep, asymmetrical notch in the mountain line behind the crown.
  const peaks=['glacier0','glacier1','glacier3','glacier4']
  for (let i=0;i<23;i++) {
    const x=(i-11)*7.9
    const h=22+rand(i+60)*36+Math.abs(x)*.19
    place(peaks[i%4],x,-17,-63-rand(i+4)*26,15+rand(i)*20,h,25,i*1.76,.16*sin(i),'far')
  }
  for (const side of [-1,1]) {
    const left=side<0
    const u=left?1:0
    place(peaks[u],side*32,-9,-28,25,43+u*7,20,side*1.9,-side*.17,'far')
    place(peaks[u+2],side*17,-6,-24,17,31+u*4,12,-side*.72,side*.09)
    place('crystal'+u,side*11,-5,-16,10,36-u*5,8,side*1.21,-side*.092)
    place('glacier'+(left?3:0),side*21,-5,-5,14,29-u*7,14,-side*1.35,side*.1)
    place('crystal2',side*14,-4,-5,6,22+4*u,6,side*.4,-side*.14)
    place('crystal'+(1-u),side*16,-2,4,5,11+u*4,6,side*1.1,-side*.28)
    place(peaks[3-u],side*25,-4,12,16,12,16,side*2,side*.12)
    for (let i=0;i<17;i++) {
      const seed=20*u+i, z=rand(seed+83)*36-15
      const h=(2+rand(seed+8)*11)*(1-smoothstep(z,3,20)*.83)
      const x=side*(13.6+rand(seed+31)*5.5)
      place(i%3?'crystal'+i%3:'block',x,-.7,z,2.1+rand(seed+6)*3,h,3.4,seed*2.7,side*(.3-rand(seed)*.6))
    }
  }
  // Frozen buttresses rise directly behind the seat, outside the turning
  // radius, leaving the head and the blade outlined against a darker core.
  place('glacier3',1,-7,-20,18,44,11,.19,-.035)
  place('crystal1',-5.2,-5,-15,6.7,33,6.1,-.8,.058)
  place('crystal2',6.4,-4,-16,6.4,29,7.2,2.4,-.08)
  for(let i=0;i<60;i++){
    const a=2*PI*(i+.66*rand(i))/60
    const radius=PAD_RADIUS+.22+rand(204+i)*.96
    const high=.44+rand(31+i)*1.24+(1-cos(a))*(1.41+rand(i)*1.6)
    place(i%4?'block':'crystal0',radius*sin(a),-.27,radius*cos(a),
      .85+rand(40+i)*1.56,high,1.44,2.6*i,sin(a)*.14,'rim')
  }
  for (let i=0;i<23;i++){
    const a=i*2.4
    place('block',9.62*sin(a),-.13,9.62*cos(a),.36+rand(i)*.88,.26+rand(i+1)*.39,.59,i,.03,'rotor')
  }
  for (const {transforms,geo,mat,zone,kind} of batches.values()) {
    const crystal=kind.startsWith('crystal')
    const finish=mat.clone()
    finish.color.setHex(zone==='far'?0x536e8b:crystal?0x67bddc:0x91accc)
    finish.roughness=crystal ? .59 : .9
    finish.emissiveIntensity=zone==='far' ? .13 : crystal ? .78 : .32
    const group = new T.InstancedMesh(geo,finish,transforms.length)
    transforms.forEach((matrix,i)=>group.setMatrixAt(i,matrix))
    group.receiveShadow=group.castShadow=zone!=='far'
    const parent=zone==='rotor' ? rotor : scene
    parent.add(group)
  }
}

export function createIcecrown(scene,library) {
  const surface=terrain(scene,library.ice,library.snow)
  const pad=frozenPad(scene,surface)
  crags(scene,library.models,pad.rotor)
  return pad
}
