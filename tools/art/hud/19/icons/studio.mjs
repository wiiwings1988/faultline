// These portraits use the same meshes, animation and materials as the live actors.
import * as T from 'three'
import {IndustrialFactory} from '../../../../../src/presentation/models/industrial/index.mjs'
import {castOrder} from './order-relief.mjs'

const shots = [
  // kind, target y, target z, yaw, pitch, distance
  ['worker',9,2,.61,.65,94],
  ['striker',24,3,.39,.25,91],
  ['ranger',13,4,.81,.59,117]
]

function studio() {
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(26,1,.1,260)
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setSize(640,640,false)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.04
  function lamp(color,intensity,x,y,z) {
    const light=new T.DirectionalLight(color,intensity)
    light.position.set(x,y,z)
    scene.add(light)
    return light
  }
  const key=lamp(0xffdfa6,3.8,-68,59,39)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.normalBias=.045
  key.shadow.bias=-.00025
  Object.assign(key.shadow.camera,{left:-48,right:48,bottom:-48,top:48,near:.2,far:170})
  lamp(0x6bbdff,4.1,56,32,-46)
  lamp(0xffc172,2.5,-25,36,-54)
  lamp(0x88baff,1.85,24,-18,36)
  scene.add(new T.HemisphereLight(0xcbe2ff,0x756456,.85))
  return {renderer,scene,camera}
}

function portrait(canvas) {
  const out=document.createElement('canvas')
  out.width=out.height=128
  const c=out.getContext('2d')
  const mist=c.createRadialGradient(51,45,8,51,45,81)
  mist.addColorStop(0,'#455566')
  mist.addColorStop(.63,'#203045')
  mist.addColorStop(1,'#070c15')
  c.fillStyle=mist
  c.fillRect(0,0,128,128)
  c.imageSmoothingQuality='high'
  c.drawImage(canvas,0,0,128,128)
  // Apply the original console's warm instrument curve to the new model views.
  const pixels=c.getImageData(0,0,128,128)
  const data=pixels.data
  for(let i=0;i<data.length;i+=4){
    const v=.30*data[i]+.56*data[i+1]+.14*data[i+2]
    const light=Math.min(233,Math.max(6,(v-15)*1.06+14+22*Math.sin(Math.PI*v/255)))
    for(let k=0;k<3;k++){
      const chroma=(data[i+k]-v)*.66
      data[i+k]=Math.round((light*[1.02,1,.932][k]+chroma)/3)*3
    }
  }
  c.putImageData(pixels,0,0)
  const lens=c.createRadialGradient(64,56,32,64,64,89)
  lens.addColorStop(0,'#03071400')
  lens.addColorStop(1,'#030714c0')
  c.fillStyle=lens
  c.fillRect(0,0,128,128)
  return out
}

window.castIcons=()=>{
  const tiles={}
  const {renderer,scene,camera}=studio()
  const factory=new IndustrialFactory()
  for(const [kind,y,z,yaw,pitch,d] of shots) {
    const unit=factory.create(kind,0)
    scene.add(unit.root)
    unit.update({id:1,cargo:kind==='worker'?1:0},0)
    const radius=d*Math.cos(pitch)
    camera.position.set(radius*Math.sin(yaw),y+d*Math.sin(pitch),z+radius*Math.cos(yaw))
    camera.lookAt(0,y,z)
    renderer.render(scene,camera)
    const gl=renderer.getContext()
    if(gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw Error('Render failed for '+kind)
    tiles[kind]=portrait(renderer.domElement).toDataURL()
    unit.dispose()
  }
  factory.dispose()
  renderer.dispose()
  for(const id of ['advance','move','stop','hold','center','captain','army','cancel','harvest','rally']){
    tiles[id]=castOrder(id).toDataURL()
  }
  return tiles
}
