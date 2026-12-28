// PLACEHOLDER_WC3. NagaStairsSmall is already oriented in the local export.
// Coordinates here are in the original exported model, before actor scales.
// Each row points down the treads, perpendicular to the long dimension.
import * as T from 'three'

const downhill=[[1,0],[0,1],[-1,0],[0,-1]]

// The second geoset is the map terrain overlay, not a flight of stairs.
// It stretches a complete colour atlas over 17 faces, covering the treads.
// Identify the actual sheet by geometry so primitive order is immaterial.
function terrainSheet(g,dx,dz){
  const p=g.attributes.position
  if(p.count!==23 || g.index?.count!==51)return false
  for(let i=0;i<p.count;i++){
    if(Math.abs(Math.abs(p.getZ(i)*dx-p.getX(i)*dz)-110.49)>.1)return false
  }
  return true
}

// Some original treads span the entire width as two triangles. Subdivide in
// source space before bending, reusing shared edges and the authored UV seams.
function tessellate(g){
  const {position,uv}=g.attributes
  const points=[],indices=[],middle=new Map()
  for(let i=0;i<position.count;i++){
    points.push([position.getX(i),position.getY(i),position.getZ(i),uv.getX(i),uv.getY(i)])
  }
  function length(a,b){
    const p=points[a],q=points[b]
    return (p[0]-q[0])**2+(p[2]-q[2])**2
  }
  function split(a,b,c){
    const key=a<b?a+':'+b:b+':'+a
    let m=middle.get(key)
    if(m===undefined){
      m=points.length
      points.push(points[a].map((n,i)=>(n+points[b][i])*.5))
      middle.set(key,m)
    }
    triangle(a,m,c)
    triangle(m,b,c)
  }
  function triangle(a,b,c){
    const ab=length(a,b),bc=length(b,c),ca=length(c,a)
    const longest=Math.max(ab,bc,ca)
    if(longest<=12**2)indices.push(a,b,c)
    else if(ab===longest)split(a,b,c)
    else if(bc===longest)split(b,c,a)
    else split(c,a,b)
  }
  const ix=g.index?.array
  for(let i=0;i<(ix?.length??position.count);i+=3){
    if(ix)triangle(ix[i],ix[i+1],ix[i+2])
    else triangle(i,i+1,i+2)
  }
  return {points,indices}
}

function fittedGeometry(source,p,region,dx,dz){
  const {points,indices}=source
  const positions=[],uv=[]
  const cos=Math.cos(p.angle),sin=Math.sin(p.angle)
  for(const [x,y,z,u,v] of points){
    const sx=x*p.scaleX,sz=z*p.scaleY
    const wx=p.x+sx*cos+sz*sin,wz=p.y+sz*cos-sx*sin
    const run=x*dx+z*dz,side=z*dx-x*dz
    // The six treads rise 8 per 22.5 run. Remove the baked incline but
    // retain their relief. The two parapets begin outside the tread strip.
    const grade=T.MathUtils.clamp(28.95-run*.358,0,48.3)
    const delta=(y-grade)*p.scaleZ
    const tread=1.65+T.MathUtils.clamp(delta*.33,-1.2,1.3)+Math.min(0,delta+6)
    const rail=T.MathUtils.smoothstep(Math.abs(side),92,108)
    // The cap of a post can extend past the ramp onto a cliff. Seat both
    // sides of that post on the same edge instead of shearing it downwards.
    const over=side-T.MathUtils.clamp(side,-101,101)
    const ox=-dz*over*p.scaleX,oz=dx*over*p.scaleY
    const bed=region.heightAt(wx-ox*cos-oz*sin,wz-oz*cos+ox*sin)
    positions.push(wx,bed+T.MathUtils.lerp(tread,delta+1,rail),wz)
    uv.push(u,v)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function mountWarcraftStairs(root,group,region,geometry){
  const match=/^ZTr([0-3])_0$/.exec(group.label)
  if(!match)return false
  const [dx,dz]=downhill[Number(match[1])]
  const parts=[]
  group.model.traverse(node=>{
    if(node.isMesh && !terrainSheet(node.geometry,dx,dz))parts.push(node)
  })
  if(!parts.length)return false
  for(const node of parts){
    const source=tessellate(node.geometry)
    for(const p of group.items){
      const g=fittedGeometry(source,p,region,dx,dz)
      geometry.add(g)
      const mesh=new T.Mesh(g,node.material)
      mesh.name='warcraft.'+group.label
      mesh.matrixAutoUpdate=false
      mesh.castShadow=mesh.receiveShadow=true
      root.add(mesh)
    }
  }
  return true
}
