import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {surface} from '../../../firebat/07/model/geo.mjs'
import {sides} from './rig.mjs'

function assign(g,count,indices,weights){
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  if(!g.attributes.color)g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(count*3).fill(1),3))
  return g
}

function hardShell(g,slot,transform){
  const count=g.attributes.position.count
  const indices=new Uint16Array(count*4),weights=new Float32Array(count*4)
  for(let i=0;i<count;i++){indices[i*4]=slot;weights[i*4]=1}
  g.applyMatrix4(transform)
  return assign(g,count,indices,weights)
}

// The neutral blend at the elbow/wrist/knee, the biased ankle rolls and the
// hip-to-leg and lumbar transitions follow the reference influence regions.
// Extra radial samples smooth the silhouette. Neither LOD removes a bend row.
// Rows run from distal to proximal. The last column is the parent weight.
const hinge=[[-1,.78,0],[-.71,.96,0],[-.4,.92,.22],[0,1,.5],[.4,.92,.78],[.71,.96,1],[1,.78,1]]
const ankle=[[-1,.81,0],[-.73,1,.14],[-.49,.94,.14],[-.17,1,.50],[.11,.94,.56],[.55,1,.84],[1,.85,1]]
const hip=[[-1,.8,0],[-.72,.99,.1],[-.37,.96,.3],[-.12,1,.32],[.12,1,.5],[.58,.92,.78],[1,.75,1]]
const vec=(...v)=>new T.Vector3(...v)
const world=b=>b.getWorldPosition(vec())

function seals({n,bones},high){
  const pieces=[]
  function band(a,b,width,depth,span,rows,segments,up,center=world(b),waist=false){
    const rotation=new T.Quaternion().setFromUnitVectors(vec(0,1,0),up.normalize())
    const g=surface(segments,rows.length-1,(u,v,i,j)=>{
      const [t,r]=rows[j],angle=2*Math.PI*u
      return vec(Math.sin(angle)*width*r,t*span,Math.cos(angle)*depth*r)
        .applyQuaternion(rotation).add(center).toArray()
    },false,true)
    const weights=[],indices=[]
    for(const [t,r,parent] of rows)for(let j=0;j<=segments;j++){
      const side=j>segments/2?'R':'L'
      const blend=waist&&t===0?.21:0
      const third=waist?bones.indexOf(n['BoneHip'+side]):0
      indices.push(bones.indexOf(a),bones.indexOf(b),third,0)
      weights.push(parent*(1-blend),(1-parent)*(1-blend),blend,0)
    }
    pieces.push(assign(g,g.attributes.position.count,indices,weights))
  }
  for(const s of sides){
    const upper=n['BoneArm'+s],fore=n['BoneForeArm'+s],hand=n['BoneHand'+s]
    const thigh=n['BoneLeg'+s],shin=n['BoneCalf'+s],foot=n['BoneFoot'+s]
    const axis=(start,end)=>world(start).sub(world(end)).normalize()
    band(upper,fore,.155,.143,.139,hinge,high?24:10,axis(upper,fore).add(axis(fore,hand)))
    band(fore,hand,.113,.115,.112,hinge,high?20:9,axis(fore,hand))
    band(n['BoneHip'+s],thigh,.178,.185,.125,hip,high?24:10,axis(thigh,shin))
    band(thigh,shin,.158,.16,.146,hinge,high?28:12,axis(thigh,shin).add(axis(shin,foot)))
    band(shin,foot,.143,.146,.124,ankle,high?22:10,axis(shin,foot))
  }
  band(n.BoneSpine01,n.BoneSpine02,.287,.251,.086,
    [[-1,.89,1],[-.7,1,.82],[-.35,.96,.5],[0,1,.4],[.39,.96,.28],[.68,1,.1],[1,.9,0]],
    high?24:12,vec(0,1,0),world(n.BoneSpine02).add(vec(0,.109,0)))
  band(n.BoneWaist,n.BoneSpine01,.277,.232,.088,hinge,high?24:12,vec(0,1,0),world(n.BoneSpine01),true)
  return pieces
}

// Bake each plate into rest space once. A true glTF skin uses the inverse
// rest matrices, so editors can pose the character without a custom shader.
export function skin(actor,high){
  const {bones,root}=actor
  const parts=new Map()
  function add(mat,g){
    if(!parts.has(mat))parts.set(mat,[])
    parts.get(mat).push(g)
  }
  root.updateMatrixWorld(true)
  for(const [index,bone] of bones.entries()){
    for(const child of [...bone.children]){
      if(!child.isMesh)continue
      add(child.material,hardShell(child.geometry,index,child.matrixWorld))
      child.removeFromParent()
    }
  }
  const gasket=new T.MeshStandardMaterial({name:'flex',color:0x252933,roughness:.69,metalness:.21,
    side:T.DoubleSide,vertexColors:true})
  for(const g of seals(actor,high))add(gasket,g)
  const scene=new T.Group()
  scene.name='Marine09'
  scene.add(root)
  const skeleton=new T.Skeleton(bones)
  let triangles=0,blendVertices=0,vertices=0
  for(const [mat,pieces] of parts){
    const geometry=mergeGeometries(pieces)
    const mesh=new T.SkinnedMesh(geometry,mat)
    mesh.bind(skeleton,new T.Matrix4())
    mesh.name='M09_'+mat.name
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
    triangles+=geometry.index.count/3
    vertices+=geometry.attributes.position.count
    const w=geometry.attributes.skinWeight
    for(let i=0;i<w.count;i++)if(w.getX(i)<1&&w.getY(i)<1)blendVertices++
    for(const g of pieces)g.dispose()
  }
  return {scene,stats:{triangles,vertices,blendVertices,joints:bones.length,materials:parts.size}}
}
