// Analytic displacement is the integral of the same gust that bends the
// hair and cloak. Free snow keeps its travel when the gust subsides.
import * as T from 'three'

const {sin,cos,PI,floor} = Math
const {lerp} = T.MathUtils
const fract=x=>x-floor(x)
const random=n=>fract(sin(n*135.4+27.63)*39416.84)
const phase=t=>t*.61-1.8
export const wind=t=>.85+.47*sin(phase(t))-.18*cos(2*phase(t))+.10*sin(t*1.63)
const travel=t=>.85*t-.47/.61*cos(phase(t))-.09/.61*sin(2*phase(t))-.10/1.63*cos(t*1.63)

function noise(x,y) {
  const i=floor(x)+floor(y)*2793
  const smooth=v=>v*v*(3-2*v)
  const u=smooth(fract(x)),v=smooth(fract(y))
  return lerp(lerp(random(i),random(i+1),u),lerp(random(i+2793),random(i+2794),u),v)
}

function grain(snow) {
  const n=snow?32:192
  const pixels=new Uint8Array(4*n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n, v=(y+.5)/n
    const r=Math.max(0,1-4*((u-.5)**2+(v-.5)**2))
    let a=r*r
    if(!snow){
      const w=noise(5*u,5*v)*.18
      const density=.51*noise(u*6+16,v*5+w)+.27*noise(14*u+w,12*v)+
        .15*noise(29*u,25*v+19)+.07*noise(76*u,64*v)
      a=r**1.5*Math.max(0,density-.21)*1.43
    }
    pixels.set([255,255,255,Math.min(255,a*255)],4*(y*n+x))
  }
  const tex=new T.DataTexture(pixels,n,n)
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function layer(scene,map,count,color,opacity,order,glow=false) {
  const material=new T.MeshBasicMaterial({map,color,opacity,depthWrite:false,transparent:true,
    blending:glow?T.AdditiveBlending:T.NormalBlending,fog:!glow})
  const group=new T.InstancedMesh(new T.PlaneGeometry(),material,count)
  group.frustumCulled=false
  group.renderOrder=order
  group.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(group)
  const matrix=new T.Matrix4()
  return (i,x,y,z,w,h,angle=0)=>{
    const c=cos(angle),s=sin(angle)
    matrix.set(c*w,-s*h,0,x,s*w,c*h,0,y,0,0,1,z,0,0,0,1)
    group.setMatrixAt(i,matrix)
    if (i===count-1) group.instanceMatrix.needsUpdate=true
  }
}

function snowfield(scene) {
  const count=3300
  const put=layer(scene,grain(true),count,0xdaf5ff,.88,9)
  const crystals=Array.from({length:count},(_,i)=>{
    const z=i<650?5+random(i)*31:-55+random(i)*60
    const width=i<650?48:101
    return {z,width,seed:random(i+13),speed:3.5+random(i+26)*4.2,
      x:width*random(i+153),r:.08+.145*random(i+37)**3,drift:3.2+random(i+29)*3.4}
  })
  return t=>{
    const windSpeed=wind(t),path=travel(t)
    for (let i=0;i<count;i++) {
      const p=crystals[i]
      const q=fract(p.seed+t*p.speed/47)
      const x=fract((p.x+p.drift*path+.58*sin(i+1.7*t))/p.width)-.5
      const y=42-q*47
      const v=p.drift*windSpeed
      const width=p.r*(.77+.23*cos(i+2.1*t))
      put(i,x*p.width,y,p.z+.9*sin(.65*t+i),width,width*(1.35+v*.24),Math.atan2(v,p.speed))
    }
  }
}

function weatherSky(scene) {
  scene.background=new T.Color(0x5a829d)
  scene.fog=new T.Fog(0x7ca0bd,92,175)
  const dome=new T.SphereGeometry(138,72,36)
  const colors=[]
  const high=new T.Color(0x07142b), low=new T.Color(0x92c1cf)
  const v=new T.Vector3()
  for (let i=0;i<dome.attributes.position.count;i++) {
    v.fromBufferAttribute(dome.attributes.position,i).normalize()
    const k=T.MathUtils.smoothstep(v.y+noise(v.x*6,v.z*6)*.13,.02,.48)
    const c=low.clone().lerp(high,k)
    colors.push(c.r,c.g,c.b)
  }
  dome.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const sky=new T.Mesh(dome,new T.MeshBasicMaterial({
    side:T.BackSide,vertexColors:true,depthWrite:false,fog:false,
  }))
  sky.renderOrder=-4
  scene.add(sky)
}

function frostTrail(scene,rig,cloud) {
  const sword=rig.meshes.find(m=>m.name.includes('weapon_geo'))
  const pos=sword.geometry.attributes.position
  const tip=new T.Vector3(),top=new T.Vector3(),point=new T.Vector3()
  tip.y=Infinity
  top.y=-Infinity
  for (let i=0;i<pos.count;i++) {
    point.fromBufferAttribute(pos,i)
    if(point.y<tip.y) tip.copy(point)
    if(point.y>top.y) top.copy(point)
  }
  const light=new T.PointLight(0x40bfff,28,10,1.8)
  scene.add(light)
  const vapour=layer(scene,cloud,30,0x52ceff,.35,7,true)
  const foot=new T.Vector3(),hilt=new T.Vector3()
  return t=>{
    // The sword uses its own rigid, unanimated joint. Transform its endpoints
    // through the rotating assembly before the vapour drifts in world space.
    sword.updateWorldMatrix(true,false)
    foot.copy(tip).applyMatrix4(sword.matrixWorld)
    hilt.copy(top).applyMatrix4(sword.matrixWorld)
    light.position.lerpVectors(foot,hilt,.31)
    light.position.z+=.5
    light.intensity=29+6*sin(t*1.48)+4*wind(t)
    for(let i=0;i<30;i++){
      const life=1.05+random(i)*.91, q=fract(t/life+i*.618)
      const shift=travel(t)-travel(t-q*life)
      point.lerpVectors(foot,hilt,random(i+20)**2*.71)
      const r=(.32+q*1.4)*sin(PI*q)
      vapour(i,point.x+.74*shift+.19*sin(2*t+i),point.y+q*1.68,point.z+.22,
        r*1.6,r*3.7,-.24-.39*wind(t))
    }
  }
}

export function blizzard(scene,rig) {
  weatherSky(scene)
  const cloud=grain(false)
  const snow=snowfield(scene)
  const veil=layer(scene,cloud,44,0x92bfdb,.46,3)
  const floorMist=layer(scene,cloud,46,0xc3e6f7,.38,6)
  const sword=frostTrail(scene,rig,cloud)
  return t=>{
    const path=travel(t)
    for (let i=0;i<44;i++){
      const q=fract(random(i)+path*.022)
      const k=sin(PI*q)
      veil(i,142*q-71,4+random(i+2)*34+2*sin(i+.34*t),-65+random(i+44)*48,
        k*(36+random(i+3)*34),k*(9+random(i+7)*14),.11*sin(i+.12*t))
    }
    for(let i=0;i<46;i++){
      const q=fract(random(i+110)+path*(.031+random(i+130)*.052))
      const x=60*q-30, z=34*random(i+82)-15
      const k=sin(q*PI)
      const edge=T.MathUtils.smoothstep(Math.hypot(x,z),7,14)
      floorMist(i,x,.43+edge*(.73+.51*sin(t*.6+i))+random(i+1)*1.04,z,
        k*(11+random(i)*13),k*(1.7+edge*4+.46*sin(t+i)),.09*cos(i+t*.43))
    }
    sword(t)
    snow(t)
  }
}
