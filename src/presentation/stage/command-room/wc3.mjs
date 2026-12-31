// PLACEHOLDER_WC3. One private animated rig and light probe per visited race.
import * as T from 'three'
import {wc3CommandPacks} from '../../models/wc3/assets.ts'
import {commanders} from '../../models/wc3/commanders.ts'
import {loadWc3Pack,loadWc3Rig,disposeRig} from '../../models/wc3/load.mjs'
import {locations,furnishCommander} from './wc3-stage.mjs'
import {createCommanderPad} from './wc3-pad.mjs'
import {createIcecrown,loadIcecrown} from './icecrown.mjs'
import {blizzard,wind} from './icecrown-air.mjs'
import {dressKnight} from './throne-knight.mjs'
import {createHaven,loadHaven} from './haven.mjs'
import {loadMoonwell,createMoonwell} from './moonwell.mjs'
import {loadWarsong,createWarsong} from './warsong.mjs'
import stoneURL from '../../../../assets/ui/tavern/entry/rock.webp'

function prepareRig(gltf,resources,hd,stance) {
  const root = gltf.scene
  const mixer = new T.AnimationMixer(root)
  resources.mixers.push(mixer)
  const idle = gltf.animations.find(c => c.name===stance)
    ?? gltf.animations.find(c => /^stand 1$/i.test(c.name))
  if (!idle) throw Error('整备角色缺少待机动作')
  mixer.clipAction(idle).play()
  const meshes = []
  root.traverse(node => {
    if (!node.isMesh) return
    meshes.push(node)
    node.castShadow = !node.material.transparent
    node.receiveShadow = true
    node.frustumCulled = false
    const m = node.material
    // GLTFLoader binds StandardMaterial, sRGB base/emission, linear normal
    // and linear RGB occlusion/roughness/metalness. Never tint the whole mesh.
    if (hd && (!m.isMeshStandardMaterial || !m.map || !m.normalMap ||
        !m.aoMap || !m.roughnessMap || !m.metalnessMap)) {
      throw Error('整备角色缺少 PBR 材质 ' + m.name)
    }
    if (!hd) {
      // Older cache-only installs may have premultiplied the ORM by team
      // coverage. Use a neutral dielectric until the private packs exist.
      m.aoMap = m.metalnessMap = m.roughnessMap = null
      m.roughness = .68
      m.metalness = 0
    }
    for (const tex of [m.map,m.emissiveMap,m.normalMap,m.roughnessMap]) {
      if (tex) tex.anisotropy = 4
    }
    if (m.transparent) m.depthWrite = false
  })
  function pose(t) {
    mixer.setTime(t)
    for (const mesh of meshes) mesh.visible = mesh.scale.x > .001
  }
  return {root,pose,meshes,duration:idle.duration}
}

// Fit the model to the common stage once. Keep all equipment on its original
// joints, but do not count a raised staff, a back pennant or a blade as body
// height. For mounted characters the support polygon includes all four hooves.
function placeRig(rig,p,rotor) {
  const {root,meshes,pose,duration} = rig
  function mount() {
    const facing = new T.Group()
    facing.rotation.y = p.yaw
    facing.add(root)
    rotor.add(facing)
  }
  if (p.idle==='Throne Idle') {
    // The plinth is authored about the disc axis and bound to an identity
    // joint. Keep that axis when turning, not the centre of the two boots.
    const seat = meshes.find(mesh => mesh.name.startsWith('icecrown_throne_geo'))
    if (!seat) throw Error('死亡骑士整备包缺少冰封王座')
    const base = new T.Box3().setFromBufferAttribute(seat.geometry.attributes.position)
    const scale = p.height/(base.max.y-base.min.y)
    root.scale.setScalar(scale)
    root.position.y = -base.min.y*scale
    return mount()
  }
  const body = new T.Box3(), soles = new T.Box3(), v = new T.Vector3()
  const parts = meshes.filter(mesh => !/(weapon|sidearm|flag|cape)_/i.test(mesh.name))
  for (const phase of [0,.33,.67]) {
    pose(duration*phase)
    root.updateMatrixWorld(true)
    for (const mesh of parts) {
      if (!mesh.visible) continue
      for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
        body.expandByPoint(v)
      }
    }
  }
  if (body.isEmpty() || body.max.y<=body.min.y) throw Error('整备角色站姿缺失')
  const height = body.max.y-body.min.y
  pose(0)
  root.updateMatrixWorld(true)
  for (const mesh of parts) {
    if (!mesh.visible) continue
    for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
      if (v.y<=body.min.y+height*.024) soles.expandByPoint(v)
    }
  }
  const centre = (soles.isEmpty() ? body : soles).getCenter(v)
  const scale = p.height/height
  root.scale.setScalar(scale)
  root.position.set(-centre.x*scale,-body.min.y*scale,-centre.z*scale)
  mount()
}

async function loadSurface(url,resources) {
  const map = await new T.TextureLoader().loadAsync(url)
  if (resources.disposed) map.dispose()
  else {
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    resources.owned.add(map)
  }
  return map
}

async function loadRoom(race,loader,resources,stoneMap) {
  const location = locations[race]
  const {code,fieldFallback=code} = commanders[race]
  const pack = wc3CommandPacks[code]
  const grove=pack && location.hunter && wc3CommandPacks.moonwell
  const canyon=pack && location.chief && wc3CommandPacks.warsong
  const variant=pack && (location.throne ?? location.mage ?? (grove ? location.hunter : canyon && location.chief))
  const p = variant ? {...location,...variant} : location
  const seated=p.idle==='Throne Idle'
  const frozen=seated && wc3CommandPacks.icecrown
  const haven=pack && location.mage && wc3CommandPacks.terrace
  const scene = new T.Scene()
  resources.roots.add(scene)
  const [plate,base,gltf] = await Promise.all([
    frozen || haven || grove || canyon ? null : loadSurface(p.art,resources),
    frozen ? loadIcecrown(loader,frozen,resources,loadSurface)
      : haven ? loadHaven(loader,haven,resources,loadSurface)
      : grove ? loadMoonwell(loader,grove,resources,stoneMap)
      : canyon ? loadWarsong(loader,canyon,resources,stoneMap) : stoneMap(),
    (pack ? loadWc3Pack(loader,pack) : loadWc3Rig(loader,'wc3_'+fieldFallback)).then(model => {
      if (resources.disposed) disposeRig(model)
      else scene.add(model.scene)
      return model
    }),
  ])
  if (resources.disposed) return
  const rig = prepareRig(gltf,resources,!!pack,p.idle)
  const pad = frozen ? createIcecrown(scene,base)
    : haven ? createHaven(scene,base,rig)
    : grove ? createMoonwell(scene,base,rig,gltf)
    : canyon ? createWarsong(scene,base,rig) : createCommanderPad(scene,race,base)
  // Both rock ledges have fixed foot contacts and drive their own poses.
  const planted=grove || canyon
  if(!planted)placeRig(rig,p,pad.rotor)
  const furnish = furnishCommander(scene,plate,p,resources,haven ? base.sky : null)
  const animate=seated ? dressKnight(rig) : null
  const weather=frozen ? blizzard(scene,rig) : null
  return {scene,update(renderer,camera,view,t,order) {
    pad.beforePose?.()
    if(!planted)rig.pose(t)
    if(seated){
      // The spire sets the rig height. Enlarge the seated figure in frame
      // without outgrowing the ice disc or moving any contact points.
      // The shared projection resets the lens and position each frame.
      camera.setFocalLength(camera.getFocalLength()*1.2)
      camera.translateY(2.2-1.1*order) // The launch camera already tilts up.
    }
    pad.orbit?.(camera,view.turn)
    pad.update(t,view.turn+order*.22)
    animate?.(t,pad.rotor.rotation.y+p.yaw,wind)
    weather?.(t)
    furnish(renderer,t,view,camera)
  }}
}

export function createCommanders(loader,resources) {
  const slots = new Map()
  let stoneMap
  const stone=()=>stoneMap ??= loadSurface(stoneURL,resources)
  return race => {
    if (!commanders[race]) return null
    let slot = slots.get(race)
    if (!slot) {
      slot = {}
      slots.set(race,slot)
      loadRoom(race,loader,resources,stone).then(room => {slot.room = room}).catch(error => {slot.error = error})
    }
    if (slot.error) throw slot.error
    return slot
  }
}
