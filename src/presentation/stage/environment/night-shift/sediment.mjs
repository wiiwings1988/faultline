import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Fn, clamp, float, mix, positionWorld, smoothstep, texture, uniform, vec3, vec4} from 'three/tsl'
import {seeded} from '../terrain/surface.ts'
import {laneAt} from './paving.mjs'

// Keep the silt and ground contact in model coordinates. Each stain follows a
// real kerb, anchor or fracture, with a rough flood line around the shoulder.
const side=960, scale=3
const limit=side/scale/2
function createChart(){
  const data=new Uint8Array(side*side*2)
  function mark(x,z,radius,strength,channel=0){
    const cx=(x+limit)*scale,cz=(z+limit)*scale,r=radius*scale
    const left=Math.max(0,Math.floor(cx-r)),right=Math.min(side-1,cx+r)
    const low=Math.max(0,Math.floor(cz-r)),high=Math.min(side-1,cz+r)
    for(let j=low;j<=high;j++)for(let i=left;i<=right;i++){
      const f=1-((i+.5-cx)**2+(j+.5-cz)**2)/(r*r)
      if(f<=0)continue
      const k=2*(j*side+i)+channel
      data[k]=Math.max(data[k],Math.min(255,255*f*f*strength))
    }
  }
  function footprint(root,height){
    root.traverse(node=>{
      if(!node.isMesh||node.isInstancedMesh||!node.castShadow)return
      const g=node.geometry,attr=g.attributes.position
      const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
      const point=(p,i)=>p.fromBufferAttribute(attr,g.index?g.index.getX(i):i)
      const count=g.index?.count??attr.count
      for(let i=0;i<count;i+=3){
        point(a,i);point(b,i+1);point(c,i+2)
        if(Math.min(a.y,b.y,c.y)>2.85||Math.max(a.y,b.y,c.y)<-2.5)continue
        const x=(a.x+b.x+c.x)/3,z=(a.z+b.z+c.z)/3
        const h=(a.y+b.y+c.y)/3-height(x,z)
        if(h<-.8||h>2.5)continue
        const span=Math.min(1.8,.79+Math.max(a.distanceTo(b),b.distanceTo(c))*.17)
        mark(x,z,span,.94-.23*Math.max(h,0))
        mark(a.x,a.z,span*.85,.67)
      }
    })
  }
  const tex=new T.DataTexture(data,side,side,T.RGFormat)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  tex.name='night-shift.footprints'
  return {tex,mark,footprint}
}

export function buildSediment(surface,height,props) {
  const {tex,mark,footprint}=createChart()
  const rand=seeded(142749)
  const vertex=[],color=[]
  const palette=[0x82735f,0x443f38,0x544c40,0x352f28,0x655c4c,0x986748,0x71604a]
  const tint=new T.Color()
  function chunk(x,z,r,angle){
    const y=height(x,z)
    if(y<=-2.5 || y>.62)return
    const u=r*Math.cos(angle),v=r*Math.sin(angle)
    const n=5+Math.floor(3*rand())
    const ratio=.32+.56*rand(), h=r*(.17+rand()*.38)
    const rim=[]
    tint.setHex(palette[Math.floor(rand()*palette.length)])
    for(let k=0;k<n;k++){
      const t=-2*Math.PI*(k+rand()*.5)/n
      const dx=Math.cos(t)*(.71+rand()*.34),dz=Math.sin(t)*ratio
      rim.push([x+u*dx-v*dz,y-.12-h*.37,z+v*dx+u*dz])
    }
    const top=rim.map(([px,,pz])=>[x+(px-x)*.71,y+h*(.3+.6*rand()),z+(pz-z)*.71])
    const mid=[x+.14*u,y+h,z+.14*v]
    function push(p,f){vertex.push(...p);color.push(tint.r*f,tint.g*f,tint.b*f)}
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      push(mid,1.15);push(top[i],.85);push(top[j],.85)
      push(top[i],.82);push(rim[i],.17);push(rim[j],.17)
      push(top[i],.82);push(rim[j],.17);push(top[j],.82)
    }
    mark(x,z,.65+r*1.48,.86)
  }
  function bank(x0,z0,x1,z1,density,width){
    const d=Math.hypot(x1-x0,z1-z0)
    const dx=(x1-x0)/d,dz=(z1-z0)/d
    for(let j=0;j<d;j+=.65){
      const u=x0+j*dx,v=z0+j*dz
      const size=width*(.28+.4*rand()+.62*Math.cos(j*.19+v*.05)**4)
      mark(u,v,size*1.37,.85,1)
      if(rand()>.22*density)continue
      for(let k=0;k<8;k++){
        const across=(rand()-.5)*size*2.6,along=(rand()-.5)*5.9
        const r=(.25+rand()**2*1.18)*(.65+.45*density)
        chunk(u+along*dx-across*dz,v+along*dz+across*dx,r,Math.atan2(dz,dx)+(rand()-.5)*2.5)
      }
    }
  }
  // Crane landing, lost cargo, pump apron and storm-drain outwash.
  bank(-62,-76,-62,20,1,6)
  bank(-84,43,-63,22,.87,5)
  bank(-81,53,-48,53,1.32,8)
  bank(-40,87,-38,20,1.25,6.6)
  bank(-46,72,-30,75,1.42,10.2)
  bank(38,-112,38,-27,1.07,8)
  bank(53,-31,128,-31,.97,5.5)
  bank(52,17,52,52,1.15,5.6)
  bank(52,52,106,52,1.04,5.4)
  bank(38,19,38,120,.94,6)
  bank(-27.3,87,-20,72,.92,4.1)
  bank(27,-89,20,-75,.88,3.9)
  bank(-26,-31,-22,-14,.81,3.6)
  for(const root of props)footprint(root,height)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertex,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.computeVertexNormals()
  const mat=new MeshStandardNodeMaterial({vertexColors:true})
  mat.roughnessNode=mix(.88,.48,surface.terrainWet)
  const root=new T.Mesh(geo,mat)
  root.name='night-shift.outwash'
  root.receiveShadow=root.castShadow=true
  const map=texture(tex),enabled=uniform(1)

  // Apply only to receiving materials. A patch cannot stain feet, new units,
  // the exposed pump water or the small objects that made the contact.
  function receive(m){
    const base=m.colorNode,rough=m.roughnessNode
    const p=laneAt(positionWorld)
    const uv=p.div(2*limit).add(.5)
    const grit=surface.noiseMap.sample(p.mul(.97/256)).level(0).r
    const wash=surface.noiseMap.sample(p.mul(.27/256)).level(0).r
    const mask=map.sample(uv).level(0)
    const deposit=smoothstep(.15,.78,mask.g.mul(.92).add(grit.mul(.21)).add(wash.mul(.41)).sub(.32))
      .mul(enabled).mul(smoothstep(.7,2.4,positionWorld.y).oneMinus())
    m.colorNode=Fn(()=>{
      const mud=vec3(.079,.049,.026).mul(grit.add(.4))
      const rgb=mix(base.rgb,mud,deposit.mul(.91))
      return vec4(rgb.mul(float(1).sub(mask.r.mul(enabled).mul(.76))),base.a)
    })()
    m.roughnessNode=clamp(mix(rough,float(.76).sub(surface.terrainWet.mul(.21)),deposit),.1,1)
  }
  return {root,receive,show(on){enabled.value=on?1:0},dispose(){
    root.removeFromParent();mat.dispose();geo.dispose();tex.dispose()
  }}
}
