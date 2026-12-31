// PLACEHOLDER_WC3. The red pass and its occupants use the shared seven-race
// camera. Only the camera orbits. The stone, paws and standard stay planted.
import * as T from 'three'
import {
  Fn,abs,cameraFar,cameraNear,cameraPosition,depth,length,max,min,mix,
  positionView,positionWorld,smoothstep,vec3,viewZToPerspectiveDepth,
} from 'three/tsl'
import {ensureNodeMaterial} from '../../models/tsl-node-material.mjs'
import {wc3CommandPacks} from '../../models/wc3/assets.ts'
import {loadWc3Pack,loadWc3Rig,disposeRig} from '../../models/wc3/load.mjs'
import {loadGround} from './moonwell-ground.mjs'
import {poseChief} from './warsong-chief.mjs'
import {watchWolf} from './warsong-wolf.mjs'
import {carryStandard} from './warsong-standard.mjs'
import {canyonAir} from './warsong-air.mjs'
import {canyonFloor} from './warsong-ground.mjs'

export async function loadWarsong(loader,pack,resources,stoneMap){
  const keep=model=>{
    if(resources.disposed)disposeRig(model)
    else resources.roots.add(model.scene)
    return model
  }
  const companion=wc3CommandPacks.osw2
  const [kit,wolf,stone,brushes,cliff]=await Promise.all([
    loadWc3Pack(loader,pack).then(keep),
    (companion?loadWc3Pack(loader,companion):loadWc3Rig(loader,'wc3_osw2')).then(keep),
    stoneMap(),loadGround(loader,resources,['Bdrh','Bdrr','Bdsr']),
    loadGround(loader,resources,['Bflr']),
  ])
  return {models:kit.scene,wolf,stone,brushes,rock:cliff?.[0],resources}
}

// Preserve each model's common pivot across its opaque and cutout parts.
// One instanced draw per source mesh, including the field of distant flags.
function encampment(scene,models){
  const pieces=new Map(),transform=new T.Object3D()
  models.traverse(mesh=>{
    if(!mesh.isMesh)return
    const key=(mesh.userData.name||mesh.name).replace(/_\d+$/,'')
    if(!pieces.has(key))pieces.set(key,{meshes:[],box:new T.Box3(),instances:[]})
    const piece=pieces.get(key)
    piece.box.union(new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position))
    piece.meshes.push(mesh)
    const mat=mesh.material
    mat.side=T.DoubleSide
    if(mat.map)mat.map.anisotropy=4
    if(mat.emissiveMap)mat.emissiveIntensity=.68
    mat.color.setHex(key==='rock'?0xb38878:key==='grass'?0xc07942:0xd7bcb1)
  })
  function place(key,x,y,z,height,yaw=0,tilt=0){
    const {box,instances}=pieces.get(key)
    const pivot=box.getCenter(new T.Vector3())
    pivot.y=key==='arch'?0:box.min.y
    transform.position.set(x,y,z)
    transform.rotation.set(0,yaw,tilt,'YXZ')
    transform.scale.setScalar(height/(box.max.y-pivot.y))
    transform.updateMatrix()
    instances.push(transform.matrix.clone().multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z)))
  }
  function finish(){
    for(const [key,{meshes,instances}] of pieces){
      if(!instances.length)continue
      for(const source of meshes){
        const mesh=new T.InstancedMesh(source.geometry,source.material,instances.length)
        instances.forEach((m,i)=>mesh.setMatrixAt(i,m))
        mesh.receiveShadow=true
        mesh.castShadow=!['arch','tower','gate','wall','mesa','butte'].includes(key)
        scene.add(mesh)
      }
    }
  }
  return {place,finish}
}

function pass(place){
  // Keep the notch between the towers open to the sunset. Step the
  // silhouettes down towards the wolf and the ash in the valley.
  place('gate',2,-1.24,-58,14.8,-.14)
  place('arch',-36,-5.4,-73,37,.39)
  for(const s of [-1,1]){
    place('tower',s*22+1,-1.3,-54,27.3+s*2.6,-s*.25)
    place('wall',s*34,-1.5,-54,16,-s*.22)
    place('butte',s*49,-3.6,-68,35+s*4,s*.47)
    // Leave the western shelf clear all the way past the wolf's hind legs.
    place('mesa',s<0?-48:35,-3.3,-38,29-s*2.4,-s*1.18)
    place('butte',s<0?-37:26,-3,-28,18+s*1.5,s*1.71)
    // The dire wolf now straddles the centre of the pass.
    for(let i=3;i<6;i++){
      const x=s*(4.8+3.4*i)
      place('banner',x,-.48,-46+i*1.72,9.4+2.9*Math.sin(i*4+s),-s*.28,.09*Math.sin(i*3+s))
    }
  }
  place('totem',16.54,-.67,-13.57,16.54,-.58,-.11)
  place('banner',-24.25,-.8,-20.7,18.9,.61,.22)
  place('bones',13.41,-.5,-9.11,1.83,-.63)
  // The left bowl is farther outside the arc of the axe. The warmer,
  // nearer right bowl silhouettes the flagpole without washing out the fist.
  const bowls=[]
  for(const [x,z,h,angle] of [[-14.57,-3.77,4.71,.54],[12.38,-2.26,5.51,-.43]]){
    place('brazier',x,-.41,z,h,angle)
    bowls.push({x,y:h*.94-.41,z,size:h*1.14})
  }
  return bowls
}

// At banner height reserve a narrow interval in camera depth for the
// cloth. Preserve front-to-back order within each group, including the
// grip around the pole. Leave contact shadows and ground depth alone.
function layerStandard(chief,wolf,{pole,cloth}){
  const layer=side=>Fn((_,builder)=>{
    if(builder.material.isShadowPassMaterial||!builder.camera.isPerspectiveCamera)return depth
    const distance=positionView.z.negate()
    const centre=length(cameraPosition.sub(vec3(0,17,0))).add(1)
    const delta=distance.sub(centre)
    const band=centre.add(delta.div(abs(delta).add(6)))
    // Front is nearer than centre-1, fabric lies within +/-1, rear
    // is farther than centre+1. Keep uncompressed depth where possible.
    const ordered=side<0 ? min(distance,band.sub(2.2))
      : side>0 ? max(distance,band.add(2.2)) : band
    const z=mix(distance,ordered,smoothstep(14,18,positionWorld.y))
    return viewZToPerspectiveDepth(z.negate(),cameraNear,cameraFar)
  })()
  const front=layer(-1),middle=layer(0),back=layer(1)
  const materials=new Map()
  for(const [root,order] of [[chief,front],[pole,front],[wolf,back]]){
    root.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.visible)return
      const source=mesh.material
      if(!materials.has(source)){
        const mat=ensureNodeMaterial(source)
        mat.depthNode=mesh===cloth?middle:order
        materials.set(source,mat)
        if(mat!==source)source.dispose()
      }
      mesh.material=materials.get(source)
    })
  }
}

export function createWarsong(scene,library,rig){
  const {models,wolf,resources}=library
  const camp=encampment(scene,models)
  const air=canyonAir(scene,pass(camp.place),resources)
  // Fine strands are authored in room space and share the chief's
  // depth range in front of the cloth.
  const figure=new T.Group()
  scene.add(figure)
  figure.add(rig.root)
  const chief=poseChief(rig)
  const wolfIdle=watchWolf(scene,wolf,resources)
  const grain=canyonFloor(scene,library,air.flow,chief.feet,camp.place)
  const standard=carryStandard(scene,chief,grain)
  layerStandard(figure,wolf.scene,standard)
  camp.finish()
  // Orbit near the extended grip. Pivoting at the boots sends the
  // nearer blade far enough sideways to disappear under the arrows.
  const pivot=new T.Vector3(0,0,13.5)
  const up=new T.Vector3(0,1,0),orbit=new T.Quaternion()
  return {
    orbit(camera,turn){
      // Compensate the near blade's extra parallax under pointer motion.
      // Keep its edge inside the room, clear of the race switch.
      const lateral=camera.position.x*.22+.52
      // The UI projects the left room off centre, whereas H uses the
      // full canvas. Restore the wider orbit when the arrows disappear.
      const view=camera.view
      const span=view?.enabled ? 1-2*view.offsetX/view.fullWidth : 1
      const width=span*camera.aspect
      const range=.102+.026*T.MathUtils.smoothstep(width,.56,.67)
        +.09*T.MathUtils.smoothstep(span,.72,1)
      orbit.setFromAxisAngle(up,-range*Math.tanh(turn))
      camera.position.sub(pivot).applyQuaternion(orbit).add(pivot)
      camera.position.x-=lateral
      camera.quaternion.premultiply(orbit)
      camera.updateMatrixWorld()
    },
    update(t){
      const wind=air.update(t)
      chief.update(t,wind)
      wolfIdle(t)
      standard.update(air.travel.value,wind)
    },
  }
}
