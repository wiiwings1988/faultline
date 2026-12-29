// PLACEHOLDER_WC3. Close foreground of the night elf room. All ground
// layers use the same surface height, including the bases of the plants.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  attribute,mix,normalMap,positionGeometry,positionLocal,sin as wave,
  smoothstep,texture,vec2,vec3,
} from 'three/tsl'
import {landscapeAssets} from '../environment/wc3-scenery-index.mjs'

const {sin,cos,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(31781.123*sin(19.91*i+56.27),1)
export function groundHeight(x,z){
  const ramp=T.MathUtils.smoothstep(z,12,18)
  return -.18+ramp*(.16*sin(.53*x+.29*z)+.12*cos(.93*x-.62*z)+.055*sin(1.75*z+1.17*x))
}

export async function loadGround(loader,resources){
  const codes=['Arck','Agrd','Alvd']
  if(codes.some(code=>!landscapeAssets.brushes?.[code]))return null
  const images=new T.TextureLoader()
  async function channel(src,srgb){
    const map=await images.loadAsync(src)
    if(resources.disposed)map.dispose()
    else resources.owned.add(map)
    map.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=8
    return map
  }
  return Promise.all(codes.map(async code=>{
    const {default:brush}=await loader.loadModule(landscapeAssets.brushes[code])
    const [color,normal,mask]=await Promise.all([
      channel(brush.color,true),channel(brush.normal,false),channel(brush.mask,false),
    ])
    return {color,normal,mask}
  }))
}

function forestFloor(grain,brushes,noise){
  if(!brushes)return new T.MeshStandardMaterial({map:grain,color:0x535368,roughness:.87})
  const mat=new MeshStandardNodeMaterial({metalness:0})
  const p=positionGeometry.xz.mul(vec2(1,-1))
  const broad=texture(noise,p.mul(.042)).r
  const silt=texture(noise,p.mul(.16)).r
  const mixField=broad.mul(.7).add(silt.mul(.3))
  const moss=smoothstep(.39,.62,mixField)
  const leaf=smoothstep(.5,.71,mixField.add(silt.sub(.5).mul(.39)))
  const st=p.add(vec2(broad,silt).mul(.86))
  const coords=[st.mul(.057),st.yx.mul(vec2(-.083,.083)),st.mul(.147)]
  function blend(key){
    const layers=brushes.map((brush,i)=>texture(brush[key],coords[i]).rgb)
    return mix(mix(layers[0],layers[1],moss),layers[2],leaf)
  }
  mat.colorNode=blend('color').mul(vec3(.68,.74,.95)).mul(silt.mul(.54).add(.64))
  // The local atlas carries XY normals and roughness in mask.r.
  mat.normalNode=normalMap(vec3(blend('normal').rg,1),vec2(.87))
  mat.roughnessNode=blend('mask').r.mul(.74).add(.13)
  return mat
}

function flagstones(scene,grain){
  // Broken approach to the well. Let the lower faces run below the
  // forest floor so roots and loose soil can cover individual corners.
  const positions=[],coords=[],colors=[]
  function tri(a,b,c,light){
    for(const p of [a,b,c]){
      positions.push(...p)
      coords.push(p[0]/5.8,(p[2]+p[1]*.86)/5.8)
      colors.push(.51*light,.55*light,.69*light)
    }
  }
  for(let row=0;row<12;row++)for(let col=-3;col<=3;col++){
    const id=17*row+col+8
    if(rand(id+68)<.24+.11*Math.abs(col))continue
    const z=10.3+row*2.47+.67*col+.36*rand(id)
    const x=col*3.4+2.14*sin(z*.28)+1.5*(row%2)-1
    const y=groundHeight(x,z)+.08+.15*rand(id+558)
    const a=.18+.34*(rand(id+280)-.5)
    const w=1.35+.34*rand(id+600),d=.89+.36*rand(id+71)
    const shade=.46+.39*rand(id+889)
    const outline=[[-.83,-1],[-1,-.56],[-1,.6],[-.59,1],[.76,1],[1,.64],[1,-.68],[.57,-1]]
    const ring=outline.map(([u,v],i)=>{
      const l=w*u*(.8+.23*rand(id*29+i)),r=d*v*(.85+.19*rand(id*33+i))
      const dx=l*cos(a)-r*sin(a),dz=l*sin(a)+r*cos(a)
      const h=y+.082*l*sin(id)+.073*r*cos(id*.91)
      return [[x+dx*.93,h,z+dz*.93],[x+dx,h-.1,z+dz],[x+dx,h-.71,z+dz]]
    })
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length]
      tri([x,y,z],a[0],b[0],shade)
      for(let k=0;k<2;k++){
        const tint=k ? .36:shade*1.12
        tri(a[k],a[k+1],b[k],tint)
        tri(b[k],a[k+1],b[k+1],tint)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({
    map:grain,bumpMap:grain,bumpScale:.4,roughness:.63,vertexColors:true,
  }))
  mesh.castShadow=mesh.receiveShadow=true
  scene.add(mesh)
}

function litter(scene,clock){
  const positions=[],colors=[],flex=[],indices=[]
  function point(x,y,z,c,light,bend){
    positions.push(x,y,z)
    colors.push(c.r*light,c.g*light,c.b*light)
    flex.push(bend)
  }
  // Clumps with fixed roots and a delayed bend at their tips.
  const green=new T.Color()
  for(let i=0;i<244;i++){
    const z=7+30*rand(i+45)
    const x=(i%2?1:-1)*(2+rand(i+623)*15)
    if(Math.abs(x-2.14*sin(z*.28))<4.9&&rand(i)<.74)continue
    green.setHex(i%3===0?0x4c7572:0x395853)
    const size=.3+.8*rand(i+555)
    for(let j=0;j<17;j++){
      const id=i*17+j,a=rand(id+41)*2*PI
      const dx=sin(a),dz=cos(a),radius=rand(id+31)*.69
      const u=x+radius*dx,v=z+radius*dz
      const h=size*(.35+.58*rand(id+78)),w=.03+.074*rand(id+159)
      const y=groundHeight(u,v)-.065,k=positions.length/3
      point(u-dz*w,y,v+dx*w,green,.16,0)
      point(u+dz*w,y,v-dx*w,green,.16,0)
      point(u+.19*h*dx-.62*dz*w,y+h*.61,v+.19*h*dz+.62*dx*w,green,.57,.32*h)
      point(u+.19*h*dx+.62*dz*w,y+h*.61,v+.19*h*dz-.62*dx*w,green,.57,.32*h)
      point(u+.62*h*dx,y+h,v+.62*h*dz,green,1.22,h)
      indices.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4)
    }
  }
  // Folded leaves at the bases of the stones. Vary their colours by patch.
  for(let i=0;i<535;i++){
    const z=8+29*rand(i+779),x=32*rand(i+832)-16
    const a=2*PI*rand(i+383),u=sin(a),v=cos(a)
    const h=groundHeight(x,z)+.04,r=.12+.38*rand(i+256)
    const k=positions.length/3
    const c=green.setHex([0x784782,0x765689,0x496971,0x8e6750][i%4])
    point(x-u*r,h,z-v*r,c,.57,0)
    point(x+.46*v*r,h+.08*r,z-.46*u*r,c,.8,0)
    point(x,h+.26*r,z,c,1.08,0)
    point(x-.46*v*r,h,z+.46*u*r,c,.72,0)
    point(x+u*r,h+.1*r,z+v*r,c,.87,0)
    indices.push(k,k+1,k+2,k+2,k+1,k+4,k,k+2,k+3,k+3,k+2,k+4)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('sway',new T.Float32BufferAttribute(flex,1))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mat=new MeshStandardNodeMaterial({vertexColors:true,roughness:.82,side:T.DoubleSide})
  const p=positionLocal
  const bend=wave(clock.mul(2.56).sub(p.x.mul(.83)).add(p.z.mul(.57))).mul(.125).add(.22)
  mat.positionNode=p.add(vec3(bend,0,.035).mul(attribute('sway','float')))
  const mesh=new T.Mesh(g,mat)
  mesh.receiveShadow=true
  scene.add(mesh)
}

export function groveFloor(scene,grain,brushes,storm){
  const plane=new T.PlaneGeometry(180,130,144,132).rotateX(-PI/2).translate(0,0,-13)
  const {position,uv}=plane.attributes
  for(let i=0;i<position.count;i++){
    position.setY(i,groundHeight(position.getX(i),position.getZ(i)))
    uv.setXY(i,uv.getX(i)*14,uv.getY(i)*10)
  }
  plane.computeVertexNormals()
  const floor=new T.Mesh(plane,forestFloor(grain,brushes,storm.noise))
  floor.receiveShadow=true
  scene.add(floor)
  flagstones(scene,grain)
  litter(scene,storm.time)
}
