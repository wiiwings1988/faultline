import {BufferGeometry, Color, Float32BufferAttribute} from 'three'

// Each mould is drawn as a single instanced mesh. Bake the local transforms
// and colours once, retaining hard edges and the source normals on curved caps.
export function pack(parts) {
  const positions=[], normals=[], colours=[], indices=[]
  const tint=new Color()
  for(const [part,hex] of parts) {
    if(!part.attributes.normal) part.computeVertexNormals()
    const {position:p,normal:n}=part.attributes
    const base=positions.length/3
    tint.setHex(hex)
    for(let i=0;i<p.count;i++) {
      positions.push(p.getX(i),p.getY(i),p.getZ(i))
      normals.push(n.getX(i),n.getY(i),n.getZ(i))
      colours.push(tint.r,tint.g,tint.b)
    }
    const index=part.index
    for(let i=0;i<(index?.count??p.count);i++) indices.push(base+(index?index.getX(i):i))
    part.dispose()
  }
  const shape=new BufferGeometry()
  shape.setAttribute('position',new Float32BufferAttribute(positions,3))
  shape.setAttribute('normal',new Float32BufferAttribute(normals,3))
  shape.setAttribute('color',new Float32BufferAttribute(colours,3))
  shape.setIndex(indices)
  shape.center()
  return shape
}
