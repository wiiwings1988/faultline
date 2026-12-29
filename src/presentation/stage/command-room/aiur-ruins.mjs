// PLACEHOLDER_SC2. All scenery shares the hero's fixed world space.
// The room camera orbits the entire battlefield, including in the narrow console.
import * as T from 'three'
import {softLight} from './artanis-blade.mjs'

const {cos,sin,PI}=Math

function place(node,x,y,z,size,yaw=0,roll=0,pitch=0){
  node.position.set(x,y,z)
  node.scale.setScalar(size)
  node.rotation.set(pitch,yaw,roll,'ZYX')
  return node
}

function finish(node,shade,shadow=false){
  node.traverse(mesh=>{
    if(!mesh.isMesh)return
    const m=mesh.material
    m.color.setScalar(shade)
    m.envMapIntensity=.25
    if(m.map)m.map.anisotropy=4
    mesh.castShadow=shadow
    mesh.receiveShadow=true
    if(mesh.isSkinnedMesh)mesh.frustumCulled=false
  })
}

function foreground(group,get,glow){
  // The head is offset from the centre of the original pile of fragments.
  // Bank the pile toward the lens and bed its low side into the ridge.
  const bust=get('Bust'),rubble=get('Rubble')
  finish(bust,.64,true)
  finish(rubble,.41,true)
  place(bust,-12.45,.56,6.6,2.35,.28,.295,.185)
  place(rubble,-10.9,.14,7.3,1.85,-.28)
  group.add(place(rubble.clone(),10.52,.08,8.1,2.08,.31))

  const crystal=get('Crystal')
  finish(crystal,.65,true)
  crystal.material.color.setRGB(.28,.68,1)
  crystal.material.emissive.setRGB(.06,.65,1)
  // One source material pulses through the cluster. Halos are attached
  // separately so each follows the exposed part of its own crystal.
  const stones=[crystal,...Array.from({length:4},()=>crystal.clone())]
  const glints=[
    [9.17,.04,8.4,.87,.08,-.29,-.24],
    [10.28,.15,9.8,.62,.17,-.76,.23],
    [9.40,.34,10.6,.49,-.52,.32,.11],
    [-7.37,.38,8.2,.57,.36,.53,-.24],
    [-8.22,.49,9.5,.43,.15,-.31,-.13],
  ].map((params,i)=>{
    const stone=place(stones[i],...params)
    if(i)group.add(stone)
    const light=softLight(stone,glow,0x37c6ff,4.4,4.4,.3,5)
    light.position.set(0,4.6,.82)
    return light
  })

  // Wind catches small chips of the same broken sculpture near the hand.
  const chip=get('Fragment')
  chip.visible=false
  const chips=new T.InstancedMesh(chip.geometry,chip.material,16)
  chips.frustumCulled=false
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(chips)
  const tmp=new T.Object3D()
  return t=>{
    const pulse=.5+.5*sin(1.69*t)
    crystal.material.emissiveIntensity=.38+.68*pulse
    glints.forEach((s,i)=>{s.material.opacity=.21+.18*pulse+.06*sin(i*1.31+t*2)})
    for(let i=0;i<chips.count;i++){
      const u=(t*(.13+.021*(i%4))+i*.618)%1
      const side=i%2===0?-1:1
      tmp.position.set(side*(6.2+2.9*sin(i*3.51))+u*3,1.9+(3.2+1.3*cos(i))*sin(u*PI),8+4*cos(i*3.7))
      tmp.rotation.set(i+u*5,u*8+i*.3,i*1.2-u*3)
      tmp.scale.setScalar((.063+.033*sin(i))*sin(u*PI))
      tmp.updateMatrix()
      chips.setMatrixAt(i,tmp.matrix)
    }
    chips.instanceMatrix.needsUpdate=true
  }
}

// The torn flag includes two M3 ribbon emitters in addition to its fabric
// bones. Extend the original alpha strips downwind from their live sockets.
function streamer(banner,socket,mat,width,phase){
  const segments=20
  const geometry=new T.PlaneGeometry(1,1,1,segments)
  const pos=geometry.getAttribute('position')
  pos.setUsage(T.DynamicDrawUsage)
  const strip=new T.Mesh(geometry,mat)
  strip.frustumCulled=false
  strip.castShadow=strip.receiveShadow=true
  banner.add(strip)
  const anchor=new T.Vector3()
  return t=>{
    socket.getWorldPosition(anchor)
    banner.worldToLocal(anchor)
    const gust=.76+.17*sin(.76*t)+.07*sin(1.32*t)
    for(let i=0;i<=segments;i++){
      const u=i/segments
      const wave=4.3*t-8*u+phase
      const x=anchor.x+u*(1.6+.54*gust)
      const y=anchor.y-u*u*(.88-.52*gust)+.18*u*sin(wave)
      const z=anchor.z+.26*u*cos(wave*.84)+.07*u*sin(wave*2)
      const roll=.49*sin(wave-.8)*u
      const dy=.5*width*cos(roll),dz=.5*width*sin(roll)
      pos.setXYZ(i*2,x,y+dy,z+dz)
      pos.setXYZ(i*2+1,x,y-dy,z-dz)
    }
    pos.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

function temple(group,get,banner,asset,ribbonMap,mixers){
  const pillar=get('Pillar')
  finish(pillar,.54,true)
  place(pillar,-17.35,-.24,-10.2,2.02,.13,-.42)
  group.add(place(pillar.clone(),-18.16,.71,-6.41,1.72,-.31,-1.37))
  group.add(place(pillar.clone(),19.67,.16,-8.4,1.67,.36,.48))

  place(banner,-19.93,-.24,-12.4,2.63,.17,.067)
  finish(banner,.94,true)
  const mixer=new T.AnimationMixer(banner)
  mixers.push(mixer)
  const clip=T.AnimationClip.findByName(asset.animations,'Stand')
  const motion=mixer.clipAction(clip).play()
  const cloth=new T.MeshStandardMaterial({map:ribbonMap,alphaTest:.32,side:T.DoubleSide,roughness:.93})
  cloth.color.setRGB(1.22,1.39,1.96)
  const long=streamer(banner,get('SC2Ribbon004'),cloth,1,0)
  const short=streamer(banner,get('SC2Ribbon005'),cloth,.6,1.34)
  return t=>{
    motion.time=t%clip.duration
    mixer.update(0)
    long(t)
    short(t)
  }
}

function wreck(hull,glow,cloud){
  // Retain the alignment of all three broken hull sections. The fire sites
  // are local points on the fractured upper deck, not screen coordinates.
  place(hull,24.3,-.5,-33,2.55,-1.075,.18)
  finish(hull,.5)
  const materials=new Set()
  hull.traverse(m=>{if(m.isMesh)materials.add(m.material)})
  const plumes=[[-.7,4.54,-.59],[.89,4.58,-2.82],[.13,3.12,-5.81]].map(([x,y,z],i)=>{
    const flame=softLight(hull,glow,0xff812e,1.67,1.18,.74,3)
    flame.position.set(x,y+.11,z+.15)
    const core=softLight(hull,glow,0xffcc68,.64,.48,1,3)
    core.position.copy(flame.position)
    const wisps=Array.from({length:3},()=>{
      const m=new T.SpriteMaterial({map:cloud,color:0x362c30,transparent:true,depthWrite:false,fog:false})
      const s=new T.Sprite(m)
      s.renderOrder=2
      hull.add(s)
      return s
    })
    return t=>{
      const fire=.78+.13*sin(t*6.2+i)+.09*sin(13.4*t+i*2)
      flame.material.opacity=fire
      core.scale.y=.43*fire
      wisps.forEach((s,j)=>{
        const u=(t*.16+j/3+i*.26)%1
        s.position.set(x+2.6*u*u,y+.19+u*4.2,z+.29*sin(i+u*5))
        s.scale.setScalar(1.8+u*3.8)
        s.material.opacity=.72*sin(PI*u)
        s.material.rotation=.4*sin(u*4+i)
      })
    }
  })
  return t=>{
    for(const m of materials)m.emissiveIntensity=.64+.22*sin(t*3.1)+.14*sin(t*7.3)
    for(const update of plumes)update(t)
  }
}

function flyby(group,lead,glow){
  finish(lead,.82)
  lead.material.emissiveIntensity=1.75
  const wing=[lead,lead.clone(),lead.clone()]
  const offsets=[0,-1,1]
  group.add(wing[1],wing[2])
  for(const craft of wing){
    for(const side of [-1,1]){
      const light=softLight(craft,glow,0x48baff,.56,.42,.9,2)
      light.position.set(side*.41,.18,-.55)
    }
  }
  const direction=new T.Vector3()
  return t=>{
    // Offset wingmen in depth and time. Recycle far outside the crop.
    const phase=(t+2.7)%16
    for(let i=0;i<wing.length;i++){
      const craft=wing[i],side=offsets[i]
      const u=(phase-.47*i)/10.6
      craft.visible=u>=0&&u<1
      if(!craft.visible)continue
      const a=PI*u
      craft.position.set(67-135*u,25+14*u+4.2*sin(a)+side*2.3,-45+21*u+side*4.1)
      direction.set(-135,14+4.2*PI*cos(a),21).add(craft.position)
      craft.lookAt(direction)
      craft.rotateZ(.47+.24*sin(a*2)+side*.065)
      craft.scale.setScalar(i===0?2.24:1.91)
    }
  }
}

export function aiurRuins(root,asset,ribbonMap,mixers,glow,cloud){
  const group=asset.scene
  root.add(group)
  const get=name=>{
    const node=group.getObjectByName(name)
    if(!node)throw Error('艾尔场景缺少模型或挂点 '+name)
    return node
  }
  const close=foreground(group,get,glow)
  const mid=temple(group,get,get('Banner'),asset,ribbonMap,mixers)
  const distant=wreck(get('Carrier'),glow,cloud)
  const flight=flyby(group,get('Phoenix'),glow)
  return t=>{
    close(t)
    mid(t)
    distant(t)
    flight(t)
  }
}
