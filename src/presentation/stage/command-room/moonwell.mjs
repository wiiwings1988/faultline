// PLACEHOLDER_WC3. The moonwell is an independent room on the shared
// camera. Dragging orbits the fixed outcrop and the planted hunter.
import * as T from 'three'
import {abs,float,positionGeometry,sin as wave,smoothstep,texture,vec2,vec3} from 'three/tsl'
import {consumeBaseColor,ensureNodeMaterial,getBaseEmissive} from '../../models/tsl-node-material.mjs'
import {loadWc3Pack,disposeRig} from '../../models/wc3/load.mjs'
import {PAD_TOP} from './pad.mjs'
import {perchHunter} from './moonwell-hunter.mjs'
import {moonStorm} from './moonwell-storm.mjs'
import {loadGround,groundHeight,groveFloor} from './moonwell-ground.mjs'
import {radiance} from './moonwell-fire.mjs'

const {sin,cos,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(14366.631*sin(37.785*i+14.836),1)

export async function loadMoonwell(loader,pack,resources,stoneMap){
  const [models,stone,brushes]=await Promise.all([
    loadWc3Pack(loader,pack).then(model=>{
      if(resources.disposed)disposeRig(model)
      else resources.roots.add(model.scene)
      return model.scene
    }),stoneMap(),loadGround(loader,resources),
  ])
  return {models,stone,brushes,resources}
}

// Keep the cut stationary on each stone while light moves through it.
// Bind-space projection joins the fracture across the original UV seams.
function fissures(source,storm,scale){
  const mat=ensureNodeMaterial(source)
  const p=positionGeometry.mul(scale)
  const st=p.xy.add(p.z.mul(vec2(.44,-.32)))
  const split=texture(storm.noise,st.mul(.074)).r
    .add(texture(storm.noise,st.mul(.38)).r.mul(.135))
  const distance=abs(split.sub(.55))
  const groove=float(1).sub(smoothstep(.005,.039,distance))
  const vein=float(1).sub(smoothstep(.002,.011,distance))
  const pulse=wave(storm.time.mul(1.47).sub(p.y.mul(.76)).add(p.x.mul(.41))).mul(.24).add(.68)
  const fade=float(1).sub(smoothstep(2,14,p.y))
  const base=consumeBaseColor(mat)
  mat.colorNode=base.mul(float(1).sub(groove.mul(.61)))
  mat.emissiveNode=getBaseEmissive(mat).add(vec3(.19,.74,.031).mul(vein).mul(fade).mul(pulse))
  if(source!==mat)source.dispose()
  return mat
}

// Preserve alignment between the carved stone, moonwell ornaments and
// alpha-cut foliage. Sink the roots and foundations under the ground.
function grove(scene,models,storm){
  const pieces=new Map()
  models.traverse(node=>{
    if(!node.isMesh)return
    const key=(node.userData.name||node.name).replace(/_\d+$/,'')
    if(!pieces.has(key))pieces.set(key,{meshes:[],bounds:new T.Box3(),transforms:[]})
    const part=pieces.get(key)
    part.meshes.push(node)
    part.bounds.union(new T.Box3().setFromBufferAttribute(node.geometry.attributes.position))
    if(key==='sentinel'||key==='keeper'){
      node.material=fissures(node.material,storm,key==='sentinel' ? .07:.05)
    }
    const m=node.material
    m.side=T.DoubleSide
    if(m.map)m.map.anisotropy=4
    if(m.emissiveMap)m.emissiveIntensity=.55
    m.color.setHex(key==='tree'||key==='fern'?0x79959d:0xaca6c2)
  })
  const node=new T.Object3D(),point=new T.Vector3()
  function frameTree(part,matrix,side){
    // Account for the full crown, including tilted branches. A trunk behind
    // the well can still have leaves in front of the hero. Keep the nearest
    // leaf behind the statues, with room for parallax on the shared camera.
    let front=-Infinity,outerShift=0
    for(const mesh of part.meshes){
      const vertices=mesh.geometry.attributes.position
      for(let i=0;i<vertices.count;i++){
        point.fromBufferAttribute(vertices,i).applyMatrix4(matrix)
        front=Math.max(front,point.z)
        outerShift=Math.max(outerShift,11-.21*point.z-side*point.x)
      }
    }
    const retreat=Math.max(0,front+24)
    matrix.elements[14]-=retreat
    matrix.elements[12]+=side*(outerShift+.21*retreat)
  }
  function place(key,x,y,z,h,yaw,tilt=0){
    const part=pieces.get(key)
    if(!part)throw Error('月井废墟缺少模型 '+key)
    const b=part.bounds
    const anchor=b.getCenter(new T.Vector3())
    anchor.y=key==='moonwell'||key==='keeper'||key==='tree'?0:b.min.y
    node.position.set(x,y,z)
    node.scale.setScalar(h/(b.max.y-anchor.y))
    node.rotation.set(0,yaw,tilt,key==='tree'?'ZXY':'YXZ')
    node.updateMatrix()
    const matrix=node.matrix.clone().multiply(new T.Matrix4().makeTranslation(-anchor.x,-anchor.y,-anchor.z))
    if(key==='tree')frameTree(part,matrix,Math.sign(x))
    part.transforms.push(matrix)
  }
  // Leave the central notch open for the moon, between the folding spars.
  for(const s of [-1,1]){
    for(let i=0;i<13;i++){
      const z=-38-i*4.2
      const x=s*(23+rand(i+23*s)*18)
      place('tree',x,-4,z,28+rand(i+51*s)*27,i*.93,-s*.19)
      place('tree',x+s*21,-4,z,34+rand(i+52*s)*22,i*2,-s*.09)
    }
    place('tree',s*19,-3,-37,45,s*.92,-s*.36)
    place('tree',s*26,-3,-44,52,s*1.67,-s*.28)
    place('pillar',s*17.1,-1,-5.8,12.9+s*2,-s*.68,-s*.17)
    place('obelisk',s*14.7,-.66,-2.4,6.48,s*.44)
    for(let i=0;i<14;i++){
      const x=s*(12.4+rand(i+51*s)*5.6),z=12-i*2.7
      place('fern',x,-.41,z,1.15+rand(i+91*s)*2.4,i*.73)
      if(i%2===0)place('rubble',x,-.83,z-1.9,1.4+rand(i+88)*2.35,i*.32)
    }
  }
  // Frame the foreground with low tufts and scree. Keep the broken
  // approach visible down the middle, including on a shallow orbit.
  for(const s of [-1,1])for(let i=0;i<20;i++){
    const z=10+i*1.26,x=s*(7.2+rand(i+31*s)*7.1)
    place('fern',x,groundHeight(x,z)-.19,z,.59+1.15*rand(i+44*s),i*1.37)
    place('basalt',x-s*2.56,groundHeight(x-s*2.56,z)-.16,z,.36+.69*rand(i+88*s),i*.94)
  }
  place('sentinel',-14.85,-2.36,-17.4,22,.54,-.12)
  place('keeper',16.83,-2,-23,26,-.49,.14)
  place('moonwell',-9.74,-.72,-19.1,10.4,.27)
  place('pillar',-7.3,-1,-29,8,.45,-.47)
  place('pillar',7.4,-2,-26,12,-.13,.25)
  for(let i=0;i<22;i++){
    const a=i*2.4,r=10.3+rand(32+i)*7.3
    const h=.73+1.21*rand(34+i)
    place('basalt',r*sin(a),-.64,r*cos(a),h*(cos(a)>.43?.54:1),a+.46)
  }
  for(const [key,part] of pieces)for(const piece of part.meshes){
    // Old offline packs may have bare foliage cards with no cutout map.
    if(key==='tree'&&!piece.material.map)continue
    const group=new T.InstancedMesh(piece.geometry,piece.material,part.transforms.length)
    part.transforms.forEach((m,i)=>group.setMatrixAt(i,m))
    group.receiveShadow=true
    group.castShadow=key!=='tree'&&key!=='fern'
    scene.add(group)
  }
  return pieces.get('basalt')
}

// Embedded shelves of different heights form one irregular bed of rock.
// Keep the bevels below the two hoof contacts and bury the bottom ring.
function slab(parent,mat,x,z,top,rx,rz,seed){
  const n=13,positions=[],uv=[]
  const ring=(i,k,h)=>{
    const a=2*PI*(i+.22*rand(seed+i%n))/n
    const r=(.78+.31*rand(seed+i%n+187))*k
    return new T.Vector3(rx*r*sin(a),h,rz*r*cos(a))
  }
  const origin=new T.Vector3(-rx*.15,top+.16,-rz*.18)
  function tri(a,b,c,cap=false){
    const axis=Math.abs(a.x-b.x)+Math.abs(c.x-b.x)>Math.abs(a.z-b.z)+Math.abs(c.z-b.z)
    for(const p of [a,b,c]){
      positions.push(p.x,p.y,p.z)
      uv.push(((cap||axis?p.x:p.z)+x)/7,(cap?p.z+z:p.y)/7)
    }
  }
  for(let i=0;i<n;i++){
    const row=k=>{
      const edge=top-.44*rand(k%n+seed)
      return [ring(k,.74,edge),ring(k,.91,edge-.23),
        ring(k,.93+.17*rand(k%n+seed),edge-.49),ring(k,1.22,-PAD_TOP-.62)]
    }
    const a=row(i),b=row(i+1)
    tri(origin,a[0],b[0],true)
    for(let k=0;k<3;k++){
      tri(a[k],a[k+1],b[k])
      tri(a[k+1],b[k+1],b[k])
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  const rock=new T.Mesh(g,mat)
  rock.position.set(x,0,z)
  rock.castShadow=rock.receiveShadow=true
  parent.add(rock)
}

// Use the grove's actual basalt meshes for fractured edges and scree.
// Heights are relative to the ground, independent of the rotation pivot.
function scree(outcrop,part){
  const size=part.bounds.getSize(new T.Vector3()),centre=part.bounds.getCenter(new T.Vector3())
  const origin=new T.Matrix4().makeTranslation(-centre.x,-part.bounds.min.y,-centre.z)
  const node=new T.Object3D(),instances=[]
  const shade=new T.MeshBasicMaterial({
    map:radiance(),color:0x060913,transparent:true,depthWrite:false,opacity:.86,
  })
  const contact=new T.PlaneGeometry(1,1).rotateX(-PI/2)
  function cluster(x,z,width,height,depth,yaw){
    node.position.set(x,-PAD_TOP-.18-height*.12,z)
    node.rotation.y=yaw
    node.scale.set(width/size.x,height/size.y,depth/size.z)
    node.updateMatrix()
    instances.push(node.matrix.clone().multiply(origin))
    const ao=new T.Mesh(contact,shade)
    ao.scale.set(width*1.68,1,depth*1.75)
    ao.position.set(x,-PAD_TOP-.16,z)
    ao.rotation.y=yaw
    outcrop.add(ao)
  }
  cluster(-1,-.6,17.4,2.76,13.6,.37)
  cluster(-6.6,-.5,8.4,2.74,6.8,.9)
  cluster(4.65,-2.6,9.32,2.45,6.5,-1.14)
  cluster(6.79,2.8,7.65,1.44,7.1,-.68)
  cluster(-3.86,4.55,9.25,1.95,6.85,-2.69)
  cluster(1.4,5.85,8.39,1.24,6.6,1.1)
  for(let i=0;i<19;i++){
    const a=i*2.4,r=6.2+rand(24+i)*5.1
    cluster(r*sin(a),r*cos(a)*.83,2.1+3.7*rand(i),.39+rand(56+i)*.78,2.6+2.15*rand(78+i),a)
  }
  for(const mesh of part.meshes){
    const group=new T.InstancedMesh(mesh.geometry,mesh.material,instances.length)
    instances.forEach((m,i)=>group.setMatrixAt(i,m))
    group.castShadow=group.receiveShadow=true
    outcrop.add(group)
  }
}

// A single ledge runs from the braced rear toes up to the planted front
// hoof. In section, the top projects past the fractured wall and the
// underside cuts back towards the root, leaving air beneath the tip.
function ledge(outcrop,mat,feet){
  const rear=feet.trail.getCenter(new T.Vector3())
  const front=feet.lead.getCenter(new T.Vector3())
  const run=front.clone().sub(rear).setY(0)
  const span=run.length()
  run.normalize()
  const across=new T.Vector3(run.z,0,-run.x)
  const low=feet.trail.min.y+.105,high=feet.lead.min.y+.105
  const point=(u,y,v)=>rear.clone().setY(y).addScaledVector(run,u).addScaledVector(across,v)
  // Each row gives distance along the ledge, contact height, left and
  // right edge, and the much shorter run of the buried foundation.
  const profile=[
    [-2.92,low-.28,-.94,1.14,-2.78],
    [-1.68,low,-2.12,2.21,-1.8],
    [.42,low,-2.44,2.36,-.94],
    [.29*span,low,-2.52,2.16,-.26],
    [.48*span,low+.6*(high-low),-2.23,2.82,.45],
    [.64*span,high,-2.88,2.46,1.24],
    [span-.37,high,-2.55,2.77,2.08],
    [span+1.65,high,-2.4,2.12,2.53],
    [span+2.56,high-.07,-1.54,1.46,2.94],
    [span+3.39,high-.31,-.82,.29,3.18],
  ]
  const positions=[],uv=[]
  const ab=new T.Vector3(),ac=new T.Vector3()
  function tri(a,b,c){
    const n=ab.subVectors(b,a).cross(ac.subVectors(c,a))
    const flat=Math.abs(n.y)>Math.max(Math.abs(n.x),Math.abs(n.z))
    for(const p of [a,b,c]){
      positions.push(p.x,p.y,p.z)
      uv.push((flat||Math.abs(n.z)>Math.abs(n.x)?p.x:p.z)/6,(flat?p.z:p.y)/6)
    }
  }
  function quad(a,b,c,d){
    tri(a,b,c)
    tri(a,c,d)
  }
  function edge(i,side){
    const [u,y,l,r,base]=profile[i],v=side<0?l:r
    const seed=i+17*side
    const lip=(i===0?-.19:i===profile.length-1 ? .17:0)
    const h=y-.77-.31*rand(seed)
    return [
      point(u,y,v),
      point(u+lip,y-.14-.12*rand(seed+14),v+side*(.14+.23*rand(seed+17))),
      point(u+.58*lip,h,v+side*(.39*rand(seed+3)-.1)),
      point(.39*u+.61*base,h*.51,.71*v+side*(.25+.34*rand(seed+21))),
      point(base,-PAD_TOP-.53,v*.83+side*.32),
    ]
  }
  const rows=profile.map((_,i)=>[edge(i,-1),edge(i,1)])
  for(let i=1;i<rows.length;i++){
    const [l,r]=rows[i-1],[nextL,nextR]=rows[i]
    quad(l[0],nextL[0],nextR[0],r[0])
    for(let k=0;k<l.length-1;k++){
      quad(nextL[k],l[k],l[k+1],nextL[k+1])
      quad(r[k],nextR[k],nextR[k+1],r[k+1])
    }
  }
  for(const i of [0,rows.length-1]){
    const [l,r]=rows[i]
    for(let k=0;k<l.length-1;k++){
      if(i===0)quad(l[k],r[k],r[k+1],l[k+1])
      else quad(r[k],l[k],l[k+1],r[k+1])
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  const stone=new T.Mesh(geometry,mat)
  stone.castShadow=stone.receiveShadow=true
  outcrop.add(stone)
  const shade=new T.MeshBasicMaterial({color:0x04040b,map:radiance(),transparent:true,opacity:.96,depthWrite:false})
  for(const [box,p,y] of [[feet.trail,rear,low],[feet.lead,front,high]]){
    const size=box.getSize(new T.Vector3())
    const shadow=new T.Mesh(new T.PlaneGeometry(size.x*1.38,size.z*1.32).rotateX(-PI/2),shade)
    shadow.position.set(p.x,y+.012,p.z)
    outcrop.add(shadow)
  }
}

function shatteredStone(scene,outcrop,feet,library,basalt,storm){
  const {stone,brushes}=library
  const grain=stone.clone()
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.needsUpdate=true
  const rock=new T.MeshStandardMaterial({color:0x737886,map:grain,bumpMap:grain,bumpScale:.44,
    roughness:.84,side:T.DoubleSide})
  groveFloor(scene,grain,brushes,storm)
  slab(outcrop,rock,-1.68,-.91,.51,6.97,5.53,71)
  slab(outcrop,rock,3.52,-2.18,.24,4.42,3.36,52)
  slab(outcrop,rock,-4.24,1.62,.04,4.25,3.18,39)
  ledge(outcrop,rock,feet)
  scree(outcrop,basalt)
}

export function createMoonwell(scene,library,rig,gltf){
  const {models,resources}=library
  const storm=moonStorm(scene,resources)
  const basalt=grove(scene,models,storm)
  const outcrop=new T.Group()
  outcrop.position.y=PAD_TOP
  scene.add(outcrop)
  const hunter=perchHunter(rig,gltf,outcrop,resources)
  shatteredStone(scene,outcrop,hunter.feet,library,basalt,storm)
  const up=new T.Vector3(0,1,0),orbit=new T.Quaternion()
  return {
    // The shared projection resets the camera before each room update.
    // Rotate its whole frame, retaining lens, aim height and panel offset.
    orbit(camera,turn){
      orbit.setFromAxisAngle(up,-.315*Math.tanh(turn))
      camera.position.applyQuaternion(orbit)
      camera.quaternion.premultiply(orbit)
      camera.updateMatrixWorld()
    },
    update(t){
      const gust=storm.update(t)
      hunter.update(t,gust)
    },
  }
}
