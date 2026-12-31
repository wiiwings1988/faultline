// The canyon, harbour, moonwell and Icecrown use local PLACEHOLDER_WC3 scenery.
import * as T from 'three'
import {createPMREMGenerator} from '../renderer.mjs'
import {PAD_TOP} from './pad.mjs'
import human from '../../../../assets/ui/versus/wc/human.webp'
import orc from '../../../../assets/ui/versus/wc/orc.webp'
import undead from '../../../../assets/ui/versus/wc/undead.webp'
import nightelf from '../../../../assets/ui/versus/wc/nightelf.webp'

export const locations = {
  wc_human: {art:human, side:-1, sky:0xc3daff, ground:0x766560, sun:0xffdfae, edge:0x95c5ff,
    mote:0xffda8c, drift:.46, yaw:.29, height:23.6,
    mage:{idle:'Cinematic Standard One',yaw:.115,height:23.1,
      side:1,sky:0x9dbfdd,ground:0x65799a,sun:0xd9ebff,edge:0x72e6ff}},
  wc_orc: {art:orc, side:1, sky:0xb3c1de, ground:0xa6694a, sun:0xffbb76, edge:0xff793c,
    mote:0xff8a38, drift:1.7, yaw:.09, height:22,
    chief:{idle:'Cinematic Standard One',warsong:true,
      sky:0xa5b6d5,ground:0x93523a,sun:0xff944a,edge:0xb1d6ff}},
  wc_undead: {art:undead, side:1, sky:0xa4cce8, ground:0x597689, sun:0xc6f4ff, edge:0x60ffbb,
    mote:0x86ffda, drift:.64, yaw:-.58, height:24,
    throne:{idle:'Throne Idle',yaw:-.14,height:28.2,
      sky:0xaac7e9,ground:0x537997,sun:0xb0e6ff,edge:0x51b9ff}},
  wc_nightelf: {art:nightelf, side:-1, sky:0xc0c5ff, ground:0x686284, sun:0xd7dcff, edge:0x76ebff,
    mote:0xffe69a, drift:.29, yaw:.39, height:24, idle:'Cinematic Standard One',
    hunter:{moonlit:true,sky:0xa8afe6,ground:0x423b60,sun:0xa5d8ff,edge:0x85f5bb}},
}

// Bake the actual vista, open sky, ground bounce and two broad sources into
// roughness-filtered radiance. No furnace or incubator reflections on armor.
function lightProbe(renderer,plate,p) {
  const bake = new T.Scene()
  bake.background = new T.Color(p.sky).multiplyScalar(.17)
  const geo = new T.PlaneGeometry()
  const panel = (w,h,x,y,z,color,power,map=null) => {
    const face = new T.Mesh(geo,new T.MeshBasicMaterial({
      color:new T.Color(color).multiplyScalar(power),map,side:T.DoubleSide,
    }))
    face.scale.set(w,h,1)
    face.position.set(x,y,z)
    face.lookAt(0,0,0)
    bake.add(face)
  }
  if (plate) panel(48,32,0,0,-14,0xffffff,2.1,plate)
  else if(p.warsong){
    panel(32,18,0,2,-17,0xbf5233,1.42)
    panel(11,7,9,3,-13,0xffad56,3.85)
    panel(4,21,-12,5,5,0xc4dbff,2.41)
  }else if(p.moonlit){
    panel(24,21,0,6,-16,0x6861a2,1.35)
    panel(9,12,-3,11,-15,0xb5deff,3.15)
    panel(6,15,9,-4,9,0x93e870,1.24)
  }else {
    panel(30,27,0,0,-16,0x276991,.72)
    panel(5,26,-8,0,-12,0x52d6ff,2.5)
    panel(6,28,11,1,-13,0x6bceff,2.1)
  }
  panel(60,60,0,-12,0,p.ground,.74)
  panel(34,24,0,15,3,p.sky,1.6)
  panel(10,18,-p.side*10,6,13,0xfff3e5,1.28)
  panel(5,16,p.side*13,6,-8,p.sun,3.4)
  panel(4,10,-p.side*11,1,-5,p.edge,2.1)
  const pmrem = createPMREMGenerator(renderer)
  try {
    return pmrem.fromScene(bake,0,.1,80,{size:128})
  } finally {
    pmrem.dispose()
    geo.dispose()
    for (const face of bake.children) face.material.dispose()
  }
}

function lighting(scene,p,ice,harbour) {
  const key = new T.DirectionalLight(ice?0xe6f4ff:0xfff4e8,ice?2.05:1.85)
  key.position.set(-p.side*19,ice?35:45,ice?34:25)
  key.target.position.y = 11
  key.castShadow = true
  key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{left:-23,right:23,top:23,bottom:-23,near:2,far:108})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -.00015
  key.shadow.normalBias = .023
  key.shadow.radius = 3
  const sun = new T.DirectionalLight(p.sun,2.7)
  sun.position.set(p.side*28,30,-25)
  const rim = new T.DirectionalLight(p.edge,1.35)
  rim.position.set(-p.side*31,16,-28)
  const ambient=new T.HemisphereLight(p.sky,p.ground,.36)
  scene.add(key,key.target,sun,rim,ambient)
  if(p.warsong){
    key.position.set(-26,39,33)
    key.color.setHex(0xc6dcff)
    key.intensity=2.38
    sun.position.set(18,17,-36)
    sun.color.setHex(0xffba80)
    sun.intensity=3.15
    rim.position.set(-26,20,-29)
    rim.color.setHex(0x9cc9ff)
    rim.intensity=3.15
    ambient.color.setHex(0xa6bad7)
    ambient.groundColor.setHex(0x794938)
    ambient.intensity=.49
    // A short throw separates the steel skull and fingers from the fire.
    const glint=new T.PointLight(0xb8ddff,124,24,1.74)
    glint.position.set(-9,16,28)
    scene.add(glint)
    return
  }
  if(p.moonlit){
    key.position.set(-21,33,34)
    key.color.setHex(0xe3dbff)
    key.intensity=2.35
    sun.position.set(3,36,-33)
    sun.intensity=4.35
    rim.position.set(23,14,1)
    rim.intensity=1.78
    return
  }
  if (harbour) {
    // A low key reaches underneath the hood. Raking sunlight from the
    // water side outlines the shoulders; marble receives the actual shadow.
    key.position.set(-16,27,42)
    key.intensity=2.2
    sun.position.set(16,18,-36)
    sun.intensity=2.68
    return
  }
  if (ice) {
    for (const side of [-1,1]) {
      const cold=new T.PointLight(0x36baff,115,22,1.78)
      cold.position.set(side*10.6,side>0?9:13,-9)
      scene.add(cold)
    }
    return
  }

  // The real deck receives the hero's shadow. Beyond its rim the transparent
  // receiver carries the remaining silhouette onto the painted paving.
  const floor = new T.Mesh(new T.PlaneGeometry(90,90),
    new T.ShadowMaterial({color:0x03050b,opacity:.66,depthWrite:false}))
  floor.rotation.x = -Math.PI/2
  floor.position.y = -.02
  floor.receiveShadow = true
  scene.add(floor)
}

function motes(scene,p) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')
  const glow = ctx.createRadialGradient(16,16,0,16,16,16)
  glow.addColorStop(0,'#fff')
  glow.addColorStop(.23,'#ffffff99')
  glow.addColorStop(1,'#ffffff00')
  ctx.fillStyle = glow
  ctx.fillRect(0,0,32,32)
  const flecks = new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(canvas),color:p.mote,transparent:true,opacity:.75,
    blending:T.AdditiveBlending,depthWrite:false,
  }),54)
  flecks.frustumCulled = false
  scene.add(flecks)
  const matrix = new T.Matrix4()
  return t => {
    for (let i=0;i<flecks.count;i++) {
      const x = (i*31.8)%48-24 + Math.sin(i+t*.54)*1.3
      const y = (i*7.7+t*p.drift*(1+i%5*.21))%36
      const z = -3-(i*5.1)%21
      const r = (.11+.16*Math.sin(.7*t+i)**2)*Math.sin(Math.PI*y/36)
      matrix.makeScale(r,r,1).setPosition(x,y,z)
      flecks.setMatrixAt(i,matrix)
    }
    flecks.instanceMatrix.needsUpdate = true
  }
}

export function furnishCommander(scene,plate,p,resources,sky=null) {
  if (plate) {
    plate.wrapS = plate.wrapT = T.MirroredRepeatWrapping
    scene.background = plate
    scene.backgroundIntensity = .8
  }
  lighting(scene,p,!plate&&!sky&&!p.moonlit&&!p.warsong,!!sky)
  const drift = plate && motes(scene,p)
  const anchor = new T.Vector3()
  return (renderer,t,view,camera) => {
    if (!scene.environment) {
      const probe = lightProbe(renderer,sky??plate,p)
      resources.owned.add(probe)
      scene.environment = probe.texture
      scene.environmentIntensity = p.warsong ? .83 : .78
    }
    if (!plate) return
    // Scale against the left pane, not the entire canvas. Match the lit
    // ground in each 3:2 plate to the projected feet even in cinema mode.
    camera.updateMatrixWorld()
    const feet = .5-.5*anchor.set(0,PAD_TOP,0).project(camera).y
    const ratio = plate.image.width/plate.image.height
    const aspect = camera.aspect
    const h = Math.max(view.h*1.04,view.w*aspect/ratio)
    const w = h*ratio/aspect
    plate.repeat.set(1/w,1/h)
    const top = view.cy-view.h/2, bottom = view.cy+view.h/2
    const near = (bottom-1)/h, far = 1-(1-top)/h
    const y = T.MathUtils.clamp(.21-(1-feet)/h+.003*view.y,near,far)
    plate.offset.set(.5-view.cx/w+.006*view.x,y)
    drift(t)
  }
}
