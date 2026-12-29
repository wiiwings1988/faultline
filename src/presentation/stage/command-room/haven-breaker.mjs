// Swash on the turning platform and spindrift shed by both breaking fronts.
import * as T from 'three'
import {uniform} from 'three/tsl'
import {PAD_TOP} from './pad.mjs'
import {createGuardian} from './haven-guardian.mjs'
import {tidalSurface} from './haven-water.mjs'
import {seaWind} from './haven-motion.mjs'

const {sin,cos,PI,floor}=Math
const {smoothstep,lerp}=T.MathUtils
const random=i=>T.MathUtils.euclideanModulo(sin(97.4*i+3.6)*24718.62,1)
const tau=2*PI

function surface(scene,material,columns,rows,extent) {
  const geometry=new T.BufferGeometry()
  const count=(columns+1)*(rows+1)
  const pos=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const air=new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage)
  const coords=[],indices=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const a=tau*i/columns
    coords.push(.5+.5*(j/rows)*sin(a),.5+.5*(j/rows)*cos(a))
    if(j===rows||i===columns)continue
    const k=j*(columns+1)+i,b=k+columns+1
    indices.push(k,b,b+1)
    if(j>0)indices.push(k,b+1,k+1)
  }
  geometry.setAttribute('position',pos)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geometry.setAttribute('aeration',air)
  geometry.setIndex(indices)
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.receiveShadow=true
  scene.add(mesh)
  return {
    put(i,j,y,amount){
      const k=j*(columns+1)+i
      pos.setXYZ(k,extent*(2*coords[2*k]-1),y,extent*(2*coords[2*k+1]-1))
      air.setX(k,amount)
    },
    sample(u,v,out){
      const i=Math.round(u*columns),j=Math.round(v*rows)
      return out.fromBufferAttribute(pos,j*(columns+1)+i)
    },
    finish(){
      pos.needsUpdate=air.needsUpdate=true
      geometry.computeVertexNormals()
      const normals=geometry.attributes.normal
      for(let i=0;i<=columns;i++)normals.setXYZ(i,0,1,0)
      for(let j=1;j<=rows;j++){
        const k=j*(columns+1)
        normals.copyAt(k+columns,normals,k)
      }
    },
  }
}

function shoreWash(scene,finish){
  // Hold the previous high-water mark through the full casting cycle.
  // The inner crest still travels around the boots and spills over the rim.
  const level=PAD_TOP+.94
  const cols=168,rows=68,extent=17.85
  const grid=surface(scene,finish('shore'),cols,rows,extent)
  const ridge=new Float32Array(cols+1)
  return {
    sample(u,v,out){
      const r=ridge[Math.round(u*cols)]+(v-.415)*8
      return grid.sample(u,r/extent,out)
    },
    update(t,lift){
      const phase=1.19*t
      for(let i=0;i<=cols;i++){
        const a=tau*i/cols,x=sin(a),z=cos(a)
        const cross=sin(4*a-1.24*t)+.47*sin(11*a+.95*t)
        const sea=.5+.5*cos(phase+.84*x-.64*z+.33*sin(4*a-t*.77))
        const push=lerp(.76,1,smoothstep(sea,.04,.99))
        const radius=ridge[i]=13.17-(9.05+.53*lift)*push+.49*cross
        const breaker=(.49+.51*Math.abs(x))*(1.83+.44*lift+.32*sin(7*a+2*t)+.2*cross)
        for(let j=0;j<=rows;j++){
          const r=extent*j/rows,d=r-radius
          const chop=sin(22*a-2.3*d+3.4*t)+.56*sin(47*a+1.43*d-4*t)
          const crest=Math.exp(-((d+.13*chop)**2)*(d<0?1.1:.38))
          const back=Math.exp(-(((r-12.54-.42*cross)/1.73)**2))
          const ripple=.14*sin(r*1.41+2*t+cross)+.085*chop
          const wash=smoothstep(r,0,3.4)
          const h=level+wash*(ripple+crest*(breaker+.32*chop)+back*(.97+.25*cross))
          const drop=smoothstep(r,12.5,extent)
          grid.put(i,j,lerp(h,-4.15,drop),.15+wash*(.72*crest+.54*back+.085*chop))
        }
      }
      grid.finish()
    },
  }
}

// Use two different scales of irregular foam: drifting spindrift and dense
// ballistic droplets. Their origins are retained until the next emission.
function spumeMap(){
  const n=128,rgba=new Uint8Array(n*n*4)
  function noise(u,v){
    const x=floor(u),y=floor(v),id=x+y*137
    const a=smoothstep(u-x,0,1),b=smoothstep(v-y,0,1)
    return lerp(lerp(random(id),random(id+1),a),lerp(random(id+137),random(id+138),a),b)
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n,r=Math.max(0,1-4*((u-.5)**2+(v-.5)**2))
    const width=noise(u*5,v*5)
    const a=.49*width+.33*noise(u*13+width,v*13)+.18*noise(u*37,v*37)
    rgba.set([255,255,255,Math.round(255*r**1.32*smoothstep(a,.26,.74))],4*(j*n+i))
  }
  const map=new T.DataTexture(rgba,n,n)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

function spray(scene,grid,coast,cloud,map){
  const count=cloud?(coast?96:176):(coast?540:880)
  const mat=new T.MeshBasicMaterial({color:cloud?0xc0dde6:0xdaf6f9,map:cloud?map:null,
    transparent:true,depthWrite:false,opacity:cloud ? (coast ? .25:.32):.81})
  const batch=new T.InstancedMesh(cloud?new T.PlaneGeometry():new T.IcosahedronGeometry(.77,0),mat,count)
  batch.frustumCulled=false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  batch.renderOrder=cloud?2:3
  scene.add(batch)
  const drops=Array.from({length:count},(_,i)=>({
    at:new T.Vector3(),velocity:new T.Vector3(),born:-1,phase:random(i+47),
    life:(coast ? .52:.85)*(.7+.85*random(i+19)),
    size:(cloud?2.46:.076)*(.38+random(i+67))*(coast ? .57:1),
  }))
  const obj=new T.Object3D()
  let previous
  return t=>{
    const reset=previous===undefined||t-previous>.5
    previous=t
    for(let i=0;i<count;i++){
      const p=drops[i],step=t/p.life+p.phase,cycle=floor(step),f=step-cycle
      if(reset||cycle!==p.born){
        p.born=cycle
        const id=i+cycle*171
        grid.sample(random(id),.37+.11*random(id+13),p.at)
        const kick=coast ? .92:1.4
        p.velocity.set((coast?-p.at.x*.23:-2.7)+kick*(random(id+5)-.5)*4,
          kick*(1.64+3.8*random(id+8)),(random(id+1)-.34)*kick*4-(coast?p.at.z*.23:0))
        p.force=coast?smoothstep(p.at.y,.85,2.43):smoothstep(p.at.y,16,26)
      }
      const age=p.life*f,w=seaWind(t-age*.5)
      obj.position.copy(p.at).addScaledVector(p.velocity,age)
      obj.position.x+=w.x*age*age*(cloud?3.2:1.5)
      obj.position.y-=age*age*(cloud?3.5:7.4)
      const size=p.size*p.force*sin(f*PI)**.78
      obj.scale.set(size*(cloud?1.65:1),size*(cloud?1:1.66),cloud?1:size)
      obj.rotation.set(0,0,cloud?i+age*.35:Math.atan2(-p.velocity.x,p.velocity.y-14.8*age))
      obj.updateMatrix()
      batch.setMatrixAt(i,obj.matrix)
    }
    batch.instanceMatrix.needsUpdate=true
  }
}

export function createBreaker(scene,resources,sky,elemental){
  const time=uniform(0),power=uniform(1)
  const finish=tidalSurface(resources,sky,time,power)
  const sea=createGuardian(scene,finish,elemental,resources),shore=shoreWash(scene,finish)
  const foam=spumeMap()
  const layers=[sea,shore].flatMap((surface,i)=>[
    spray(scene,surface,!!i,true,foam),spray(scene,surface,!!i,false,foam),
  ])
  return (t,{lift,open})=>{
    time.value=t
    power.value=.8+.42*open
    sea.update(t,lift)
    shore.update(t,lift)
    for(const update of layers)update(t)
  }
}
