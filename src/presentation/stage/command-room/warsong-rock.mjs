// PLACEHOLDER_WC3. One static mesh for the fractured sandstone steps,
// their footholds and the smaller pieces of scree on the approach.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,abs,attribute,cameraViewMatrix,dot,mix,normalViewGeometry,
  normalWorldGeometry,normalize,positionWorld,pow,smoothstep,texture,
  texture3D,vec2,vec3,vec4,
} from 'three/tsl'

const {sin,cos,abs:mag,PI}=Math
const {lerp,smoothstep:ramp}=T.MathUtils
const rand=i=>T.MathUtils.euclideanModulo(sin(i*91.117+74.25)*27683.23,1)

// Project in stone space. A vertical cut gets as much texture resolution
// as the tread. The local ground sheets encode normal XY in RG and
// roughness in mask.r. Blend slopes in a common world-space basis.
function sandstoneMaterial(rock,grain,flow){
  const m=new MeshStandardNodeMaterial({roughness:.89,metalness:0})
  const n=normalWorldGeometry,p=positionWorld
  const weights=pow(abs(n),vec3(4))
  const w=weights.div(dot(weights,vec3(1)))
  const axes=[p.zy,vec2(p.x,p.z.negate()),p.xy]
  const st=axes.map((v,i)=>v.mul(i===1?vec2(.099):vec2(.092,.137)))
  const sample=map=>{
    const [x,y,z]=st.map(coord=>texture(map,coord))
    return x.mul(w.x).add(y.mul(w.y)).add(z.mul(w.z))
  }
  const field=texture3D(flow)
  const strata=field.sample(p.mul(vec3(.026,.224,.029))).x
  const sand=field.sample(p.mul(.52)).y
  const worn=smoothstep(.26,.75,strata.add(sand.sub(.5).mul(.38)))
  const base=sample(rock?.color??grain).rgb
  const tint=attribute('stratum','vec3')
  m.colorNode=Fn((_,builder)=>{
    if(builder.material.isShadowPassMaterial)return vec4(1)
    const light=mix(vec3(.84,.79,.74),vec3(1.22,1.16,1.09),worn)
    const mineral=base.mul(rock?vec3(1.19,1.48,1.67):vec3(.75,.56,.38))
    const dust=smoothstep(.53,.93,n.y).mul(sand).mul(.24)
    const stone=mix(mineral,vec3(.27,.126,.056),dust)
    return vec4(stone.mul(tint).mul(light).mul(sand.mul(.38).add(.81)),1)
  })()
  if(rock){
    const [x,y,z]=st.map(coord=>texture(rock.normal,coord).rg.mul(2).sub(1))
    const relief=vec3(0,x.y,x.x).mul(w.x).add(vec3(y.x,0,y.y.negate()).mul(w.y))
      .add(vec3(z.x,z.y,0).mul(w.z))
    const slope=relief.sub(n.mul(dot(n,relief)))
    const view=cameraViewMatrix.mul(vec4(slope,0)).xyz
    m.normalNode=normalize(normalViewGeometry.add(view.mul(.88)))
    m.roughnessNode=sample(rock.mask).r.mul(.67).add(.21)
  }
  return m
}

// Periodic noise along the perimeter. Each octave meets across the seam
// so the cliff has shared vertices and continuous normals all the way round.
function ripple(u,n,seed){
  const t=u*n,i=Math.floor(t),f=t-i
  return lerp(rand(seed+i%n),rand(seed+(i+1)%n),f*f*(3-2*f))-.5
}

export function sandstone(scene,rock,grain,flow,feet,place,ground){
  const positions=[],tones=[],indices=[]
  const [rear,front]=feet
  function vertex(x,y,z,tint,warmth){
    positions.push(x,y,z)
    tones.push(tint*warmth,tint,tint*(2-warmth))
    return positions.length/3-1
  }

  function block(x,z,top,rx,rz,yaw,seed,sole=false){
    const h=top-ground(x,z)+.42
    const large=h>1.18
    const n=sole?112:large?64:32
    const depth=large?1.35:1.14
    const shade=.86+.23*rand(seed+11)
    const heat=.948+.126*rand(seed+4)
    const cut=.086+.061*rand(seed+23)
    const radius=Math.min(rx,rz)
    const bevel=Math.min(h*.13,radius*.073)
    const shift=rand(seed+31)-.5
    const rim=[]
    for(let i=0;i<n;i++){
      const u=i/n,a=2*PI*u,c=cos(a),s=sin(a)
      // Angular corners, worn shoulders and a few deep vertical faults.
      const outline=(mag(c)**3.6+mag(s)**3.6)**(-1/3.6)
      const eroded=.19*ripple(u,6,seed)+.13*ripple(u,12,seed+51)+.053*ripple(u,27,seed+81)
      const fault=1-ramp(mag(ripple(u,7,seed+119)),.003,.054)
      const r=outline*(1+eroded-fault*cut)
      const dx=c*rx*r,dz=s*rz*r
      rim.push({dx:dx*cos(yaw)-dz*sin(yaw),dz:dx*sin(yaw)+dz*cos(yaw),
        fault,rag:ripple(u,21,seed+245),run:ripple(u,5,seed+337)})
    }
    // Each row describes the mean radius, depth beneath the tread and
    // occlusion. Slip the beds sideways and recess their broken joints.
    const rows=[]
    const cap=sole?12:large?6:3
    for(let i=1;i<=cap;i++)rows.push([.92*i/cap,0,1])
    rows.push([.967,bevel*.27,1.13],[1,bevel,.99])
    if(large){
      const breaks=sole&&h>3?[.21,.51,.79]:[.36+.13*shift,.71+.16*shift]
      for(const t of breaks){
        const r=1+(depth-1)*t
        const lip=bevel*(.73+.38*rand(seed+53*t))
        rows.push([r+.02,h*t-lip*.44,.9],[r-.064,h*t,.48],
          [r-.035,h*t+lip*.44,.68],[r+.046,h*t+lip,1.08])
      }
    }
    rows.push([depth,h*.94,.52],[depth+.05,h+.54,.33])
    const middle=vertex(x,top,z,sole ? .24:shade,heat)
    let previous
    for(let row=0;row<rows.length;row++){
      const [r,drop,light]=rows[row],level=drop/h
      const band=[]
      for(let i=0;i<n;i++){
        const {dx,dz,fault,rag,run}=rim[i]
        const loose=sole?ramp(r,.69,.99):ramp(r,0,.94)
        const detail=ripple(i/n,35,seed+row*131)
        const shear=level*(shift*.37+.31*run)
        const scale=r+shear+loose*(.033*detail+.048*rag)
        const px=x+dx*scale-level*radius*.14
        const pz=z+dz*scale+level*radius*.18
        const tilt=.061*(px-x)+.048*(pz-z)+run*.23+rag*.14
        const chips=loose*bevel*(.54*rag+.42*detail+.23*run)
        const y=top-drop+chips+loose*tilt*Math.min(1,h*.45)
        const tone=shade*light*(1+loose*(.17*run+.19*detail-.43*fault))
        const contact=sole ? .24+.76*ramp(r,.05,.77):1
        band.push(vertex(px,y,pz,tone*contact,heat))
        // Sink chips into exposed shelves, never onto the boot contact.
        if(large&&row===cap-1&&rand(i*61+seed)>.84){
          const size=.09+.27*rand(i+seed*2)
          place('rock',px,y-.52*size,pz,size,6.28*rand(seed+i))
        }
      }
      for(let i=0;i<n;i++){
        const j=(i+1)%n
        if(!previous)indices.push(middle,band[j],band[i])
        else indices.push(previous[i],previous[j],band[i],band[i],previous[j],band[j])
      }
      previous=band
    }
  }

  // Both load-bearing surfaces come from the posed soles. Break up
  // their exposed faces with offset, interlocking slabs of different ages.
  block(rear.x,rear.z,rear.y+.057,4.37,3.74,.29,27,true)
  block(front.x,front.z,front.y+.057,3.44,3.79,-.27,73,true)
  for(const [x,z,height,rx,rz,angle,seed] of [
    [-3.08,.75,.68,2.01,2.86,-.56,124],
    [-2.63,3.76,.55,2.16,2.43,.32,69],
    [.55,3.43,.43,2.64,2.39,-.19,301],
    [2.76,2.34,.69,1.64,1.61,.41,54],
    [4.21,1.08,.31,1.96,2.41,.52,17],
    [-3.15,5.38,.22,1.94,1.54,-.38,182],
    [2.32,5.17,.2,1.88,1.69,-.28,297],
  ])block(front.x+x,front.z+z,front.y*height,rx,rz,angle,seed)
  block(-.21,-.51,.37,7.58,5.13,.5,217)
  for(let i=0;i<24;i++){
    const x=rand(i+619)*19-9.5,z=9+rand(i-48)*24
    block(x,z,ground(x,z)+.08+.19*rand(i+47),.7+rand(i)*1.52,.54+rand(i+11),rand(i)*1.84,i*17)
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('stratum',new T.Float32BufferAttribute(tones,3))
  geo.computeVertexNormals()
  const outcrop=new T.Mesh(geo,sandstoneMaterial(rock,grain,flow))
  outcrop.castShadow=outcrop.receiveShadow=true
  scene.add(outcrop)
}
