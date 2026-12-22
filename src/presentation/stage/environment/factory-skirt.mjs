import * as T from 'three'

// These fixtures are isolated copies of the factory in the two-zone lab.
// On a cliff they need a foundation on all four sides, not the original
// below-grade portion of the lab floor.
export function factorySkirts(source){
  const materials=new Map()
  source.getObjectByName('Foundry').traverse(n=>{
    if(n.isMesh)materials.set(n.material.name,n.material)
  })
  const cache=new Map()
  function course(parent,key,shape,low,high,finish){
    let g=cache.get(key)
    if(!g){
      const bevel=Math.min(.48,(high-low)*.19)
      g=new T.ExtrudeGeometry(shape,{depth:high-low-bevel*2,
        bevelSize:bevel,bevelThickness:bevel,bevelSegments:1})
      g.rotateX(-Math.PI/2).translate(0,low+bevel,0)
      const {position:p,normal:n,uv}=g.attributes
      for(let i=0;i<p.count;i++){
        const side=Math.abs(n.getY(i))<.5
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
        uv.setXY(i,(Math.abs(n.getX(i))>.5?z:x)/144+.5,(side?y:z)/156+.5)
      }
      cache.set(key,g)
    }
    const material=materials.get('Foundry / '+finish)
    if(!material)throw Error('厂墙缺少材质 '+finish)
    const mesh=new T.Mesh(g,material)
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
  }
  return (parent,shaft)=>{
    const key=shaft?'well':'wall'
    const casing=offset=>{
      const x=(shaft?41.3:50)+offset,z=(shaft?41.3:60)+offset,c=shaft?1:15
      const shape=new T.Shape([[-x,-z],[x-c,-z],[x,-z+c],[x,z],[-x,z]]
        .map(([u,v])=>new T.Vector2(u,v)))
      if(shaft){
        const hole=new T.Path()
        hole.moveTo(-36,-36);hole.lineTo(-36,36);hole.lineTo(36,36);hole.lineTo(36,-36);hole.closePath()
        shape.holes.push(hole)
      }
      return shape
    }
    // Never span the opening: the inner machinery sits below the rim.
    course(parent,key,casing(-1),-76,-1.6,'steel')
    course(parent,key+'-lip',casing(0),-5.3,-1.1,'gunmetal')
    course(parent,key+'-seal',casing(-.4),-7.1,-5.3,'blackened')
    if(shaft){
      course(parent,key+'-waist',casing(-.44),-25,-21,'gunmetal')
      course(parent,key+'-foot',casing(.3),-50,-46,'blackened')
      for(let i=0;i<4;i++){
        const face=new T.Group()
        face.rotation.y=i*Math.PI/2
        parent.add(face)
        for(const dx of [-36,-12,12,36]){
          const rib=new T.Group()
          rib.position.set(dx,0,41)
          face.add(rib)
          const outline=new T.Shape()
          outline.moveTo(-1.54,-1.5);outline.lineTo(1.54,-1.5)
          outline.lineTo(1.54,1.5);outline.lineTo(-1.54,1.5);outline.closePath()
          course(rib,key+'-rib',outline,-46,-7,'gunmetal')
        }
      }
    }
  }
}
