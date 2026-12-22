// A0 gameplay placeholders. World units, Y up, +Z forward.
// This module uses only project-owned procedural geometry and materials.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { IndustrialFactory } from './industrial/index.mjs'
import { Foundry, Finishes } from './industrial/foundry.mjs'
import { habitatArt, circulationArt, waterArt } from './frontier-art-civil.mjs'
import { mineArt, factoryArt, warehouseArt } from './frontier-art-industry.mjs'
import { haulerArt, civilianArt, landerArt } from './frontier-art-mobile.mjs'

const TAU = Math.PI * 2
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

export const FRONTIER_PLACEHOLDER_FOOTPRINTS = Object.freeze({
  hq: [124, 100],
  mine: [80, 64],
  factory: [100, 80],
  habitat: [70, 56],
  circulation: [72, 60],
  water: [72, 60],
  warehouse: [84, 64],
  hauler: [22, 32],
  civilian: [8, 8],
  lander: [66, 60],
  pad: [130, 130],
  rock: [180, 180],
  waterSource: [176, 176],
  cargo: [12, 12],
  scv: [28, 30],
})

const ALIASES = Object.freeze({
  processor: 'factory',
  residence: 'habitat',
  environment: 'circulation',
  refinery: 'factory',
  depot: 'warehouse',
  truck: 'hauler',
  hauler: 'hauler',
  resident: 'civilian',
  worker: 'civilian',
  arriving: 'civilian',
  ship: 'lander',
  landingPad: 'pad',
  port: 'pad',
  ore: 'rock',
  rockSource: 'rock',
  waterDeposit: 'waterSource',
})

const PALETTE = Object.freeze({
  ivory: 0xd3c1a5,
  pale: 0xffebce,
  steel: 0x8b959c,
  iron: 0x4b5358,
  edge: 0x9faeb4,
  dark: 0x232f3b,
  void: 0x111c22,
  rubber: 0x1b252d,
  glass: 0x24495f,
  blue: 0x265fb8,
  red: 0xb93222,
  gold: 0xdcaa4a,
  stone: 0x766653,
  stoneLight: 0x9e8b68,
  stoneDark: 0x514b43,
  ingot: 0xb0b5ad,
  water: 0x5fc5cf,
  waterDark: 0x30757f,
  cloth: 0x68796c,
  skin: 0xcfae91,
  green: 0x65cbb0,
  amber: 0xe9b350,
  white: 0xe8f4ed,
  warmGlass: 0xb87937,
  warm: 0xffb95e,
})

const BLOCK_SHAPES = new Set(['hq', 'mine', 'factory', 'habitat', 'circulation', 'water', 'warehouse'])

function group(parent, name, x = 0, y = 0, z = 0) {
  const node = new T.Group()
  node.name = name
  node.position.set(x,y,z)
  parent.add(node)
  return node
}

function statusLight(parts, root, x, y, z) {
  // Distinct lenses make running, waiting and construction visible without
  // assigning a unique material to every instance.
  const base = group(root, 'service-state', x,y,z)
  parts.box(base,'mount',0,1.8,0,5.5,3.6,5.5,'iron')
  parts.box(base,'bezel',0,3.5,0,3.8,.6,3.8,'steel')
  const lamp = parts.box(base, 'status-lens', 0,4.1,0,3,1.5,3, 'amberLit')
  return (state, time) => {
    lamp.material = parts.materials[state === 'running' ? 'greenLit' :
      state === 'construction' || state === 'waiting' ? 'amberLit' : 'offLit']
    lamp.visible = state !== 'construction' || Math.floor(time * 3) % 2 === 0
  }
}

function scaffold(parts, root, w, d) {
  const frame = group(root,'construction-gantry')
  // Four corner uprights and rails, kept clear of other build cells.
  for (const x of [-w/2+3,w/2-3]) for (const z of [-d/2+3,d/2-3]) {
    parts.box(frame,'scaffold-upright',x,12,z,1.6,24,1.6,'gold')
  }
  for (const z of [-d/2+3,d/2-3]) {
    parts.box(frame,'scaffold-rail',0,22,z,w-6,1.4,1.4,'gold')
  }
  for (const x of [-w/2+3,w/2-3]) {
    parts.box(frame,'scaffold-rail',x,22,0,1.4,1.4,d-6,'gold')
  }
  frame.visible = false
  return frame
}

function cargoShape(parts, parent, kind) {
  const item = group(parent,'cargo.'+kind)
  if (kind === 'rock') {
    for (const [x,y,z,w,h,d,a] of [[-2.5,1.7,1.5,5.7,3.4,4.7,.3],[2.2,1.1,-1.5,5,2.4,4.6,1.2],[-.4,3,-.6,4.4,3.2,4.2,.7]]) {
      parts.stone(item,'building-ore',x,y,z,w,h,d,a===.7?'stoneLight':'stone',a)
    }
  } else if (kind === 'water') {
    parts.assembly(item,'sealed-water-tank','blue',m=>{
      m.plate('dark',0,0,0,8.5,1,7.8,1,.2)
      m.drum(0x438b9b,0,1,0,2.8,5.2,2.8,10)
      m.drum('steel',0,1.6,0,2.92,.8,2.92,10)
      m.drum('steel',0,5.4,0,2.92,.8,2.75,10)
      m.drum('iron',0,6,0,1.3,.8,1.2,8)
      for(const x of [-3.4,3.4])for(const z of [-2.8,2.8])m.rail('steel',[x,1,z],[x,6,z],.7)
      m.rail('yellow',[-3.4,6,2.8],[3.4,6,2.8],.65)
    })
  } else {
    parts.assembly(item,'bundled-structural-plates','blue',m=>{
      for(const x of [-3.3,0,3.3])m.plate('dark',x,0,0,1.35,.6,8.5,.2)
      m.plate('iron',0,.6,0,10,.55,8,1,.15)
      for(let i=0;i<3;i++)m.plate(i===2?0xd0d1c9:0x969f9f,0,1.15+i*1.35,0,8.8,1.1,7,1,.3)
      for(const x of [-2.4,2.4]){
        m.rail('yellow',[x,1.1,3.7],[x,5,3.7],.65)
        m.rail('yellow',[x,5,3.7],[x,5,-3.7],.65,.3)
        m.rail('yellow',[x,5,-3.7],[x,1.1,-3.7],.65)
      }
    })
  }
  return item
}

function cargoDisplay(parts, root, x, y, z, slots = 3) {
  const bay = group(root,'inventory',x,y,z)
  const bases = {}
  for (const kind of ['rock','material','water']) {
    bases[kind] = []
    for (let i=0;i<slots;i++) {
      const item = cargoShape(parts,bay,kind)
      item.position.set((i-(slots-1)/2)*10,0,0)
      item.visible = false
      bases[kind].push(item)
    }
  }
  const set = (kind, quantity) => {
    for (const [name,objects] of Object.entries(bases)) {
      const count = Math.min(slots,Math.max(0,Math.ceil(Number(quantity)||0)))
      for (let i=0;i<objects.length;i++) objects[i].visible = name === kind && i < count
    }
  }
  return set
}

function landingPad(parts,root) {
  const beacons=[]
  parts.assembly(root,'orbital-reception-deck','blue',m=>{
    m.plate('rubber',0,0,0,130,1.6,130,24)
    m.plate('iron',0,1.4,0,126,3.2,126,23,1.1)
    m.plate('steel',0,4.1,0,119,.7,119,22)
    m.plate('dark',0,4.8,0,91,.48,91,12)
    for(const x of [-42,-28,28,42])m.plate('iron',x,4.85,0,1,.38,85,.25)
    for(const z of [-44,-28,28,44])m.plate('iron',0,4.85,z,84,.38,1,.25)
    for(const s of [-1,1]){
      m.plate('yellow',s*23,5.15,0,2.2,.45,64,.3)
      m.plate('ivory',0,5.15,s*36,46,.5,1.5,.3)
      m.plate('team',s*51,5,-7,6,.8,28,1,.2)
      for(const z of [-37,37]){
        m.plate('iron',s*47,4.8,z,9,4,9,2,1)
        m.plate('edge',s*47,8.2,z,6,.9,6,1,.2)
      }
    }
    m.plate('steel',0,1.3,58,26,2.7,12,2,.6,-1)
    for(let i=-2;i<=2;i++)m.plate('yellow',i*5,4.3,59,2.3,.45,2.9,.2)
  })
  for(const x of [-47,47])for(const z of [-37,37])beacons.push(parts.box(root,'landing-beacon',x,9,z,3.3,1.35,3.3,'amberLit'))
  return (e,t)=>{for(let i=0;i<beacons.length;i++)beacons[i].visible=(Math.floor(t*3)+i)%3!==0}
}

function outcrop(parts,root) {
  // Rock veins are gray and bronze, visibly different from the classic crystals.
  for(let i=0;i<21;i++){
    const a=i*2.399963229728653
    const distance=13+Math.sqrt(i)*16
    const size=15+5*Math.cos(i*1.17)
    parts.stone(root,'rock-vein',Math.cos(a)*distance,size*.34,Math.sin(a)*distance,size*1.5,size*(.52+.1*Math.sin(i)),size,
      i%3===0?'stoneDark':i%3===1?'stoneLight':'stone',a)
  }
  return ()=>{}
}

function waterSource(parts,root) {
  // Local aquifer indication rather than a circular blue construction tile.
  const pool=parts.drum(root,'aquifer-surface',0,.32,0,42,.35,50,'waterDark')
  pool.scale.z*=.67
  const center=parts.drum(root,'shallow-water',0,.58,0,31,.2,36,'water')
  center.scale.z*=.72
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    parts.stone(root,'water-bank',Math.cos(a)*(43+Math.sin(i*3)*5),2,Math.sin(a)*34,14,6,11,'stoneDark',a)
  }
  return ()=>{}
}

class Parts {
  constructor() {
    this.finishes=new Finishes()
    this.bakedGeometries=new Set()
    this.geometries = {
      box:new RoundedBoxGeometry(1,1,1,1,.075),
      drum:new T.CylinderGeometry(1,1,1,16),
      cone:new T.CylinderGeometry(.64,1,1,14),
      sphere:new T.IcosahedronGeometry(.5,1),
      rock:new T.IcosahedronGeometry(.5,0),
    }
    this.materials={}
    for(const [key,color] of Object.entries(PALETTE)) {
      const coated=['ivory','pale','blue','red','gold'].includes(key)
      const metal=['steel','iron','edge','ingot','dark'].includes(key)
      const glass=key==='glass'||key==='warmGlass'
      this.materials[key]=new T.MeshStandardMaterial({
        color, roughness:glass?.3:coated?.55:metal?.46:.77,
        metalness:metal?.68:coated?.26:glass?.25:.03,
        map:coated||metal?this.finishes.shell.map:null,
        emissive:key==='warmGlass'?0xffa247:key==='glass'?0x143d59:0x000000,
        emissiveIntensity:key==='warmGlass'?.55:key==='glass'?.18:0,
        flatShading:['stone','stoneDark','stoneLight'].includes(key),
      })
    }
    this.materials.amberLit=new T.MeshBasicMaterial({color:PALETTE.amber})
    this.materials.greenLit=new T.MeshBasicMaterial({color:PALETTE.green})
    this.materials.whiteLit=new T.MeshBasicMaterial({color:PALETTE.white})
    this.materials.warmLit=new T.MeshBasicMaterial({color:PALETTE.warm})
    this.materials.blueLit=new T.MeshBasicMaterial({color:0x63cafa})
    this.materials.offLit=this.materials.dark
    this.native=new IndustrialFactory()
  }
  // Baked plate, pipe and light assemblies share the original industrial
  // wear material. Moving mechanisms can be attached as smaller subgroups.
  assembly(parent,name,team,draw,x=0,y=0,z=0){
    const shop=new Foundry(team==='red'||team===1?1:0)
    draw(shop)
    const node=shop.build(name,this.finishes)
    node.position.set(x,y,z)
    parent.add(node)
    node.traverse(child=>{if(child.geometry)this.bakedGeometries.add(child.geometry)})
    return node
  }
  releaseAssemblies(root){
    root.traverse(child=>{
      if(child.geometry&&this.bakedGeometries.delete(child.geometry))child.geometry.dispose()
    })
  }
  async loadAuthored(){
    let factory
    try {
      const {ScvFactory}=await import('./scv/index.mjs')
      factory=new ScvFactory()
      await factory.load()
      this.scv=factory
    } catch(error) {
      factory?.dispose()
      console.warn('Frontier A0 SCV asset unavailable; native worker fallback',error)
    }
  }
  mesh(parent,name,geometry,material,x,y,z,sx,sy,sz) {
    const mesh=new T.Mesh(this.geometries[geometry],this.materials[material])
    mesh.name=name
    mesh.position.set(x,y,z)
    mesh.scale.set(sx,sy,sz)
    mesh.castShadow=mesh.receiveShadow=true
    // Tiny emissive cues should not create their own shadow layers.
    if(material.endsWith('Lit')) mesh.castShadow=false
    parent.add(mesh)
    return mesh
  }
  box(parent,name,x,y,z,w,h,d,mat) {
    return this.mesh(parent,name,'box',mat,x,y,z,w,h,d)
  }
  drum(parent,name,x,y,z,top,h,bottom,mat) {
    return this.mesh(parent,name,top<bottom?'cone':'drum',mat,x,y,z,bottom,h,bottom)
  }
  sphere(parent,name,x,y,z,w,h,d,mat) {
    return this.mesh(parent,name,'sphere',mat,x,y,z,w,h,d)
  }
  stone(parent,name,x,y,z,w,h,d,mat,rotation=0) {
    const mesh=this.mesh(parent,name,'rock',mat,x,y,z,w,h,d)
    mesh.rotation.y=rotation
    return mesh
  }
  dispose() {
    this.scv?.dispose()
    this.native.dispose()
    for(const geometry of this.bakedGeometries) geometry.dispose()
    this.bakedGeometries.clear()
    for(const geometry of Object.values(this.geometries)) geometry.dispose()
    for(const material of new Set(Object.values(this.materials))) material.dispose()
    this.finishes.dispose()
  }
}

const makers={
  hq(parts,root,team) {
    const body=parts.native.create('hq',team==='red'?1:0)
    body.root.scale.set(.74,.67,.68)
    root.add(body.root)
    return {update:(e,t)=>body.update(e,t),dispose:()=>body.dispose()}
  },
  mine:mineArt,factory:factoryArt,habitat:habitatArt,circulation:circulationArt,water:waterArt,warehouse:warehouseArt,
  hauler:haulerArt,civilian:civilianArt,lander:landerArt,pad:landingPad,rock:outcrop,waterSource,
  cargo(parts,root) {
    const set=cargoDisplay(parts,root,0,0,0,1)
    set('material',1)
    return e=>set(e.cargoType??'material',e.amount??1)
  },
  scv(parts,root,team) {
    if(parts.scv){
      const body=parts.scv.create(team==='red'?1:0)
      root.add(body.root)
      return {update(e,t){
        body.update({id:e.id??0,x:e.x??0,y:e.y??0,cargo:0,gasCargo:0,
          gathering:e.state==='running',order:'build',moving:!!e.moving,firing:false},t)
      },dispose:()=>body.dispose()}
    }
    const body=parts.native.create('worker',team==='red'?1:0)
    root.add(body.root)
    const cargo=cargoDisplay(parts,root,0,10,-5,1)
    return {update(e,t) {
      body.update({id:0,...e,cargo:false},t)
      cargo(e.cargo?.kind??'rock',e.cargo?.amount??(typeof e.cargo==='number'?e.cargo:0))
    },dispose:()=>body.dispose()}
  },
}

const ART_KIT=Object.freeze({group,cargoDisplay,cargoShape,clamp})

/** A single factory owns all shared geometries/materials for an A0 view.
 * Instances follow the plain build/vehicle/resident/ship snapshots; the scene
 * decides placement, heading, labels and selection, rather than art logic.
 */
export class FrontierPlaceholderFactory {
  #parts=new Parts()
  #instances=new Set()
  async load(){await this.#parts.loadAuthored()}
  create(kind,team=0) {
    const canonical=ALIASES[kind]??kind
    if(!Object.hasOwn(makers,canonical)) throw new RangeError('Unknown frontier placeholder: '+kind)
    const root=new T.Group()
    root.name='frontier.placeholder.'+canonical
    const visual=group(root,'functional-visual')
    const body=makers[canonical](this.#parts,visual,team===1?'red':'blue',ART_KIT)
    const update=typeof body==='function'?body:body?.update
    const dimensions=FRONTIER_PLACEHOLDER_FOOTPRINTS[canonical]
    const building=BLOCK_SHAPES.has(canonical)
    const cage=building?scaffold(this.#parts,root,...dimensions):null
    const status=building?statusLight(this.#parts,root,dimensions[0]*.35,4,dimensions[1]*.35):null
    const instance={
      root,
      update(entity={},t=0) {
        if(building) {
          const construction=entity.state==='construction'
          visual.scale.y=construction?Math.max(.08,clamp(entity.progress||0,0,1)):1
          cage.visible=construction
          status(entity.state??'idle',t)
        }
        update?.(entity,t)
      },
      dispose:()=>{
        if(!this.#instances.delete(instance)) return
        if(typeof body==='object') body.dispose?.()
        this.#parts.releaseAssemblies(root)
        root.removeFromParent()
        root.clear()
      },
    }
    this.#instances.add(instance)
    return instance
  }

  dispose() {
    for(const instance of this.#instances) instance.dispose()
    this.#parts.dispose()
  }
}
