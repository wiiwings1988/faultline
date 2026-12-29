// PLACEHOLDER_WC3. Alliance harbour. All distances are in the same stage
// units as the three SC hangars and the undead throne, facing the +Z camera.
import * as T from 'three'
import {loadWc3Pack,loadWc3Rig,disposeRig} from '../../models/wc3/load.mjs'
import {landscapeAssets} from '../environment/wc3-scenery-index.mjs'
import {harbourSea,waterline} from './haven-sea.mjs'
import {enchantStaff} from './haven-magic.mjs'
import {createMageMotion,seaWind} from './haven-motion.mjs'
import {createBreaker} from './haven-breaker.mjs'
import {createCommanderPad} from './wc3-pad.mjs'
import {collar,segments} from './pad.mjs'
import skyURL from '../../../../assets/ui/versus/wc/haven-sky.webp'

const {PI,sin,cos}=Math
const rand=i=>T.MathUtils.euclideanModulo(sin(i*79.73+2.12)*18754.58,1)

export async function loadHaven(loader,pack,resources,loadSurface) {
  const brush=async code=>{
    const entry=landscapeAssets.brushes?.[code]
    if(!entry) return null
    const {default:sheet}=await loader.loadModule(entry)
    const map=await loadSurface(sheet.color,resources)
    map.wrapS=map.wrapT=T.MirroredRepeatWrapping
    return map
  }
  const [models,sky,dark,ivory,tiles,elemental]=await Promise.all([
    loadWc3Pack(loader,pack).then(gltf=>{
      if(resources.disposed) disposeRig(gltf)
      else resources.roots.add(gltf.scene)
      return gltf.scene
    }),
    loadSurface(skyURL,resources),brush('Xblm'),brush('Xwmb'),brush('Xsqd'),
    loadWc3Rig(loader,'wc3_hwt3').then(gltf=>{
      if(resources.disposed)disposeRig(gltf)
      else resources.roots.add(gltf.scene)
      return gltf
    }),
  ])
  return {models,sky,dark,ivory,tiles,elemental,resources}
}

// Keep submeshes of ships and wharves in the same frame. A separate origin
// per sail would put the rigging through the hull. Batch fixed masonry.
function architecture(scene,models) {
  const parts=new Map()
  models.traverse(node=>{
    if(!node.isMesh)return
    const name=(node.userData.name||node.name).replace(/_\d+$/,'')
    if(!parts.has(name))parts.set(name,{pieces:[],box:new T.Box3(),instances:[]})
    const part=parts.get(name)
    const bounds=new T.Box3().setFromBufferAttribute(node.geometry.attributes.position)
    part.box.union(bounds)
    part.pieces.push(node)
    const mat=node.material
    if(mat.emissiveMap)mat.emissiveIntensity=name==='lamp'?1.7:.76
    if(name==='gateway'||name==='column'){
      mat.color.setHex(0xe5d8cc)
      mat.roughness=.77
    }
    if(name==='ship'||name==='banner')mat.side=T.DoubleSide
    for(const tex of [mat.map,mat.normalMap,mat.roughnessMap])if(tex)tex.anisotropy=4
  })
  const transform=new T.Object3D()
  function place(name,x,y,z,h,yaw=0,moving=false){
    const part=parts.get(name)
    if(!part)throw Error('高塔露台缺少模型 '+name)
    const b=part.box, centre=b.getCenter(new T.Vector3())
    const scale=h/(b.max.y-b.min.y)
    const mount=moving?new T.Group():transform
    mount.position.set(x,y,z)
    mount.rotation.set(0,yaw,0)
    mount.scale.setScalar(scale)
    mount.updateMatrix()
    centre.y=b.min.y
    if(moving){
      for(const node of part.pieces){
        const mesh=new T.Mesh(name==='banner'?node.geometry.clone():node.geometry,node.material)
        mesh.position.copy(centre).negate()
        mesh.castShadow=mesh.receiveShadow=name==='banner'
        mount.add(mesh)
      }
      scene.add(mount)
      return mount
    }
    part.instances.push(mount.matrix.clone().multiply(new T.Matrix4().makeTranslation(-centre.x,-centre.y,-centre.z)))
  }
  function build(){
    for(const [name,{pieces,instances}] of parts) {
      if(!instances.length)continue
      for(const node of pieces){
        const mesh=new T.InstancedMesh(node.geometry,node.material,instances.length)
        instances.forEach((m,i)=>mesh.setMatrixAt(i,m))
        mesh.castShadow=mesh.receiveShadow=['gateway','column','wall','lamp'].includes(name)
        scene.add(mesh)
      }
    }
  }
  return {place,build}
}

function marble(scene,{dark,ivory,tiles}){
  const surface=(map,color,roughness)=>new T.MeshStandardMaterial({
    map,color,roughness,metalness:.045,bumpMap:map,bumpScale:.085,
  })
  const paving=surface(tiles,0xb4b3c4,.47)
  const shade=surface(dark,0xb0b7d4,.39)
  const pale=surface(ivory,0xf0e4d4,.43)
  const trim=new T.MeshStandardMaterial({color:0xe6af56,metalness:.81,roughness:.32})
  const deck=new T.Mesh(new T.BoxGeometry(112,2.2,60),paving)
  deck.position.set(0,-2.04,14)
  if(tiles)tiles.repeat.set(8,4)
  deck.receiveShadow=true
  scene.add(deck)
  // Curved, bevelled steps descend from the fixed bearing towards the viewer.
  for(const [radius,y,mat] of [[16.8,-.63,shade],[15.04,-.33,pale],[13.38,0,shade]]) {
    const disc=new T.Mesh(new T.CircleGeometry(radius,144).rotateX(-PI/2),mat)
    disc.receiveShadow=true
    disc.position.y=y
    scene.add(disc)
    collar(scene,mat,[[radius+.16,y-.34],[radius+.16,y-.11],[radius,y]])
    collar(scene,trim,[[radius+.17,y-.14],[radius+.17,y-.09],[radius+.01,y+.006],[radius-.09,y+.006]])
    segments(scene,trim,[radius-1.38,y+.014],[radius-.18,y+.014],36,.023,.016)
    if(y===0)segments(scene,trim,[12.17,.013],[12.26,.013],12,.94)
  }
  // Low parapets stop at the overlook. The intervening water is open so
  // sails and moving reflections stay visible below the skyline.
  const apron=new T.Mesh(new T.BoxGeometry(78,1.18,4.1),shade)
  apron.position.set(0,-.635,-13.76)
  apron.receiveShadow=true
  scene.add(apron)
}

function pennant(mount,side) {
  const mesh=mount.children[0]
  const g=mesh.geometry, pos=g.attributes.position
  const rest=pos.array.slice()
  pos.setUsage(T.DynamicDrawUsage)
  // The pole and brass finials occupy the top quarter. Only the hanging
  // cloth moves, with identical vertex positions for colour and shadow.
  return t=>{
    for(let i=0;i<pos.count;i++){
      const j=i*3, drop=T.MathUtils.clamp(1-rest[j+1]/248,0,1)
      if(!drop)continue
      const phase=t*2.05-5.5*drop+side*.45
      const wind=seaWind(t-.38*drop)
      const ripple=sin(phase+rest[j+2]*.038)+.32*sin(phase*1.7-drop)
      // Both poles face +90 degrees: local Z points along world X.
      pos.setXYZ(i,rest[j]-drop*(36*wind.z+4*ripple),
        rest[j+1]+drop*drop*(3.7*wind.x**2+1.2*sin(phase)),
        rest[j+2]+drop*drop*(28*wind.x+5.6*ripple))
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
  }
}

function terrace(scene,place) {
  const fabric=[]
  place('gateway',0,-.76,-10.22,38.25)
  const brass=new T.MeshStandardMaterial({color:0xd0a263,metalness:.8,roughness:.38})
  for (const side of [-1,1]) {
    place('column',side*18.25,-.94,-3.9,31.4)
    place('column',side*29,-.94,2,34.8)
    for(let i=0;i<6;i++)place('wall',side*(12.9+4.41*i),-.05,-14.54,3.09,PI/2)
    const banner=place('banner',side*15.66,8.7,.2,19.7,PI/2,true)
    fabric.push(pennant(banner,side))
    const socket=new T.Vector3(side*18.25,26.18,-3.9)
    const finial=new T.Vector3(side*15.66,26.18,.28)
    const bracket=new T.Mesh(new T.CylinderGeometry(.125,.125,socket.distanceTo(finial),12).rotateX(PI/2),brass)
    bracket.position.lerpVectors(socket,finial,.5)
    bracket.lookAt(finial)
    bracket.castShadow=true
    scene.add(bracket)
    // Hang the lanterns inside the arch, at a different depth to the flags.
    place('lamp',side*12.65,14.6,-8.4,4.55)
    const chain=new T.Mesh(new T.CylinderGeometry(.047,.058,16.35,8),brass)
    chain.position.set(side*12.65,27.325,-8.4)
    scene.add(chain)
    const lantern=new T.PointLight(0xffb766,48,13,1.75)
    lantern.position.set(side*12.65,16.9,-7.46)
    scene.add(lantern)
    const base=new T.Mesh(new T.CylinderGeometry(1.3,1.62,3.68,8),brass)
    base.position.set(side*14,.86,4.75)
    base.castShadow=base.receiveShadow=true
    scene.add(base)
    place('lamp',side*14,2.69,4.75,4.18)
  }
  return t=>{for(const wave of fabric)wave(t)}
}

function skyline(scene,place){
  const stone=new T.MeshStandardMaterial({color:0x55536a,roughness:.83})
  const quays=[]
  function quay(x,z,w,d,y) {
    quays.push(new T.Matrix4().makeScale(w,5,d).setPosition(x,y-2.5,z))
  }
  // Break the skyline behind the face. The central channel runs out to sea.
  for(const side of [-1,1]) {
    for(let i=0;i<12;i++) {
      const seed=i+(side<0?13:0), x=side*(13.5+8.4*i)
      const z=-103+18*rand(seed)+.41*Math.abs(x)
      const y=waterline+1.8+rand(seed+61)*1.14
      quay(x,z-4,10.5,36,y)
      place(i%2?'city':'villa',x,y,z+5,7.3+rand(seed+20)*5,-side*.68)
      place('tower',x+side*2,y,z-5,17+rand(seed+8)*14,side*.37)
      if(i%3===1){
        quay(x+side*3,z-10,28,29,y-.06)
        place('keep',x+side*3,y-.06,z-10,25+rand(seed+18)*14,-.53*side)
      }
    }
    quay(side*42,-49,30,26,-1.15)
    place('port',side*32,waterline-2.85,-43,13.5,-side*.79)
    place('tower',side*37,-1.2,-54,28,.34)
    place('city',side*48,-1.2,-46,14,side*.36)
  }
  const footings=new T.InstancedMesh(new T.BoxGeometry(),stone,quays.length)
  quays.forEach((m,i)=>footings.setMatrixAt(i,m))
  scene.add(footings)
  const ships=[[-15,-45,11,.97],[14,-62,12,-1.17],[-2,-86,8,1.31]].map(([x,z,h,yaw])=>{
    const y=waterline-h*.133
    return {ship:place('ship',x,y,z,h,yaw,true),x,y,yaw}
  })
  return t=>{
    for(const {ship,x,y,yaw} of ships) {
      const a=t*.64+x
      ship.position.y=y+.094*sin(a)+.042*sin(a*1.56)
      ship.position.x=x+1.52*sin(t*.084+x)
      ship.rotation.set(.01*sin(a),yaw+.031*sin(.13*t+x),.027*cos(a*.85),'YXZ')
    }
  }
}

export function createHaven(scene,library,rig){
  const {models,sky,dark}=library
  const waves=harbourSea(scene,sky)
  const {place,build}=architecture(scene,models)
  marble(scene,library)
  const cloth=terrace(scene,place)
  const fleet=skyline(scene,place)
  build()
  const pad=createCommanderPad(scene,'wc_human',dark)
  const enchant=enchantStaff(scene,rig,pad)
  const mage=createMageMotion(scene,rig)
  const breaker=createBreaker(scene,library.resources,sky,library.elemental)
  return {rotor:pad.rotor,beforePose:mage.restore,update(t,turn){
    pad.update(t,turn)
    const casting=mage.update(t)
    waves(t)
    cloth(t)
    fleet(t)
    enchant(t,casting)
    breaker(t,casting)
  }}
}
