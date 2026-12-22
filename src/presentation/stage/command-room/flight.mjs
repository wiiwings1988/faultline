// PLACEHOLDER_SC2. The project-supplied medivac faces +Z. All paths are in
// world space behind the aft railing, including the approach below the deck.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'

const {smoothstep,clamp}=T.MathUtils
const lanes=[
  // Vertical lift from the left launch well, bank out over the bay, recede.
  {duration:14,offset:2.2,size:2.26,takeoff:true,path:[
    [-18,-19,-48],[-18,1,-48],[-17.6,13,-49],[-17,19,-50],
    [-15,24,-52],[-9,30,-56],[1,34,-62],[17,35,-72],
    [39,34,-81],[73,32,-89],[118,31,-97],
  ]},
  // Lower approach, braking to a hover on the far right before descent.
  {duration:15,offset:-12.2,size:2.04,takeoff:false,path:[
    [-122,27,-97],[-79,29,-91],[-46,29,-86],[-21,26,-82],
    [-3,24,-78],[10,21,-73],[17,18,-69],[19,15,-67],
    [19.5,10,-66],[19.6,1,-66],[19.6,-20,-66],
  ]},
  // A smaller transport off the starboard wing of the carrier.
  {duration:12,offset:-21.7,size:1.46,takeoff:false,transit:true,path:[
    [132,34,-91],[94,36,-92],[67,37,-94],[38,35,-96],[12,33,-97],
    [-8,31,-98],[-31,29,-99],[-59,28,-100],[-95,28,-101],
  ]},
]

function lightMap(){
  const c=document.createElement('canvas')
  c.width=c.height=80
  const g=c.getContext('2d')
  const glow=g.createRadialGradient(40,40,0,40,40,40)
  for(const [stop,tint] of [[0,'#fffef5'],[.16,'#ffe6ae'],[.35,'#ffae5399'],[.7,'#ff762125'],[1,'#ff571000']])
    glow.addColorStop(stop,tint)
  g.fillStyle=glow
  g.fillRect(0,0,80,80)
  const texture=new T.CanvasTexture(c)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

export function createFlights(parent,asset,mixers){
  const flare=lightMap()
  const jet=new T.ConeGeometry(1,1,10,1,true).rotateX(-Math.PI/2).translate(0,0,-.5)
  const shell=new T.MeshBasicMaterial({color:0xff912c,transparent:true,opacity:.44,
    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
  const core=shell.clone()
  core.color.setHex(0xffedb3)
  core.opacity=.84
  const haloMaterial=new T.SpriteMaterial({map:flare,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
  const clip=T.AnimationClip.findByName(asset.animations,'Walk')
  const ships=lanes.map(({path,offset,duration,size,takeoff,transit},i)=>{
    const curve=new T.CatmullRomCurve3(path.map(xyz=>new T.Vector3(...xyz)),false,'centripetal')
    const ship=new T.Group(),hull=clone(asset.scene)
    ship.name='Carrier flight '+(i+1)
    hull.traverse(node=>{
      if(!node.isMesh)return
      // Skip ground shadows, targeting proxies and source billboard flares.
      node.visible=/medivac/i.test(node.material.name)
      if(!node.visible)return
      node.frustumCulled=false
      node.material=node.material.clone()
      node.material.roughness=.76
      node.material.metalness=.33
      node.material.emissiveIntensity=.48
    })
    ship.add(hull)
    ship.scale.setScalar(size)
    parent.add(ship)
    const mixer=new T.AnimationMixer(hull)
    mixers.push(mixer)
    if(clip)mixer.clipAction(clip).play()
    const jets=[-1,1].map(sign=>{
      const anchor=hull.getObjectByName(sign>0?'Star2Part04jetglow02':'Star2Part04jetglow01')
      const root=new T.Group()
      root.position.set(sign*.714,.205,-.75)
      const glow=new T.Sprite(haloMaterial)
      glow.position.z=-.135
      const cone=new T.Mesh(jet,shell),flame=new T.Mesh(jet,core)
      root.add(cone,flame,glow)
      ship.add(root)
      return {anchor,root,glow,cone,flame}
    })
    const tangent=new T.Vector3(),position=new T.Vector3()
    return t=>{
      const age=((t+offset)%32+32)%32
      ship.visible=age<duration
      if(!ship.visible)return
      const p=age/duration
      curve.getPoint(p,ship.position)
      curve.getTangent(p,tangent)
      const hover=transit?0:takeoff?1-smoothstep(p,.30,.60):smoothstep(p,.48,.74)
      // Hold a stable heading near the vertical section of the flight path.
      const sign=transit?-1:1
      const yaw=Math.atan2(tangent.x*(1-hover)+sign*.9*hover,tangent.z*(1-hover)-.44*hover)
      const pitch=-.52*clamp(tangent.y,-.28,.3)*(1-hover)-.038*hover
      const bank=(transit?.055:takeoff?.14:-.118)*Math.sin(p*Math.PI)*(1-hover)
      ship.rotation.set(pitch,yaw,bank+.01*Math.sin(3*age+i),'YXZ')
      if(clip)mixer.setTime((age+.42*i)%clip.duration)
      hull.updateWorldMatrix(true,true)
      for(const [j,engine] of jets.entries()){
        const {anchor,root,cone,flame,glow}=engine
        if(anchor){
          anchor.getWorldPosition(position)
          ship.worldToLocal(position)
          root.position.copy(position)
          root.position.z-=.145
        }
        root.rotation.x=-1.46*hover
        const beat=1+.09*Math.sin(21*t+i+j)+.05*Math.cos(39*t+2*j)
        const thrust=beat*(.86+.28*hover)
        cone.scale.set(.094,.094,.64*thrust)
        flame.scale.set(.066,.066,.39*thrust)
        glow.scale.set(.81*beat,.64*beat,1)
      }
    }
  })
  return function update(t){for(const ship of ships)ship(t)}
}
