// A luminous, view-dependent plasma core inside swept, tapering blades.
// All layers share a palm-space centre and are depth tested against the hand.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,uniform,positionLocal,normalView,positionView,normalize,dot,clamp,
  float,sin as wave,vec3,mix,smoothstep,
} from 'three/tsl'

const {PI,sin,cos}=Math

function plasma(clock,charge) {
  const mat=new MeshBasicNodeMaterial({fog:false})
  mat.colorNode=Fn(()=>{
    const p=normalize(positionLocal)
    const facing=clamp(dot(normalize(normalView),normalize(positionView.negate())),0,1)
    const rim=float(1).sub(facing)
    const a=wave(p.y.mul(8).add(p.z.mul(3)).add(clock.mul(1.9)))
    const b=wave(p.x.mul(7).sub(p.z.mul(5)).sub(clock.mul(1.35)))
    const pulse=wave(p.y.mul(15).add(a.mul(3)).add(b.mul(2)).sub(clock.mul(3.2)))
    const strands=smoothstep(.66,1,pulse).mul(rim.add(.2))
    // Preserve a small luminous heart. Low-frequency violet eddies move
    // independently of the faster cyan filaments under the outer shell.
    const core=smoothstep(.62,1,facing.add(a.mul(.047)).add(b.mul(.052)))
    const swirl=wave(p.x.mul(3.8).add(p.y.mul(4.6)).add(a.mul(1.22))
      .sub(b.mul(.72)).add(clock.mul(.7)))
    const violet=smoothstep(-.61,.85,swirl)
    const blue=mix(vec3(.016,.054,.61),vec3(.018,.91,1.96),facing)
    const iris=mix(blue,vec3(.34,.044,1.27),violet.mul(.84))
    const veins=mix(vec3(.04,1.24,1.87),vec3(1.06,.23,1.85),violet)
    return iris.add(vec3(1.35,1.75,2.04).mul(core))
      .add(veins.mul(strands))
      .add(vec3(.42,1.27,2.25).mul(rim.pow(3))).mul(charge)
  })()
  return new T.Mesh(new T.SphereGeometry(1.16,56,36),mat)
}

// The thick blue end forks away from the core and comes to a long, bright
// point. The three rings have different axial tilts, not screen-space ellipses.
function orbit(index) {
  const xyz=[],colors=[],tri=[]
  const radius=1.32+.115*index
  const palette=index===1
    ? [[.56,.10,1.94],[1.48,.86,2.82],[.17,.023,.77],[.46,.13,1.34]]
    : [[.02,1.13,2.64],[.94,2.43,3.4],[.012,.28,1.15],[.17,.18,1.18]]
  for(let j=0;j<3;j++){
    const start=xyz.length/3
    for(let k=0;k<=44;k++){
      const f=k/44, angle=(j+f*.91)*2*PI/3
      const flare=(index===0?1.27:.51)*f**5
      const width=(index===0 ? .17:.094)*sin(PI*f)**.69
      const r=radius+flare
      for(let i=0;i<4;i++){
        const radial=r+width*[1,.08,-1,.08][i]
        xyz.push(cos(angle)*radial,sin(angle)*radial,width*[0,.8,0,-.8][i])
        colors.push(...palette[i])
        if(k===44)continue
        const a=start+4*k+i,b=start+4*k+(i+1)%4
        tri.push(a,b,a+4,b,b+4,a+4)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(tri)
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}))
}

export function tideSphere(scene,rig,map) {
  const hand=rig.root.getObjectByName('bone_hand_left')
  const knuckle=rig.root.getObjectByName('L_mid_finger_01_bind_jnt')
  const spell=new T.Group()
  scene.add(spell)
  const clock=uniform(0),charge=uniform(1)
  const rings=[orbit(0),orbit(1),orbit(2)]
  const aqua=new T.Color(0x32d8ff),amethyst=new T.Color(0xa156ff)
  const point=new T.PointLight(aqua,26,10.4,1.82)
  spell.add(plasma(clock,charge),...rings,point)
  const glow=(color,size,order)=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({
      color,map,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,
    }))
    sprite.scale.setScalar(size)
    sprite.renderOrder=order
    spell.add(sprite)
    return sprite
  }
  const outer=glow(0x8540ff,9.8,6),halo=glow(0x12cfff,6.5,7)
  const glints=[glow(0x95faff,.75,8),glow(0xe189ff,.6,8),glow(0xc4b1ff,.44,8)]
  const finger=new T.Vector3()
  return (t,{open,lift})=>{
    hand.getWorldPosition(spell.position)
    spell.position.lerp(knuckle.getWorldPosition(finger),.94)
    spell.position.y+=1.64+.43*open+.105*sin(2.6*t)
    const pulse=.5+.5*sin(3.8*t)
    clock.value=t
    charge.value=.78+.23*open+.11*pulse
    spell.scale.setScalar(.77+.29*open+.023*sin(3.4*t))
    rings[0].rotation.set(.62+.13*sin(t),-.4,t*.86)
    rings[1].rotation.set(-.89,.26*sin(.8*t),-t*1.27)
    rings[2].rotation.set(.24,1.22+.19*sin(t),t*1.43)
    for(let i=0;i<glints.length;i++){
      const a=i*PI*2/3+t*1.6
      glints[i].position.set(1.66*cos(a),1.26*sin(a),.91*sin(a))
    }
    outer.material.opacity=.54+.12*pulse
    halo.material.opacity=.6+.14*open
    point.color.lerpColors(aqua,amethyst,.28+.19*sin(1.37*t))
    point.intensity=14+19*lift+4*pulse
  }
}
