import * as T from 'three'

// The original menu Forge stores xyz / normal / display RGB / surface /
// moving part. Keep those faces and normals on the table. The ground pad
// uses peninsula coordinates, the hull and rotating lock use local ones.
function geometry({vertices,indices},pad,rotor=false){
  const positions=[],normals=[],colors=[]
  const color=new T.Color()
  for(let i=0;i<vertices.length;i+=11){
    if(Boolean(vertices[i+10])!==rotor)continue
    positions.push(vertices[i]-(pad?333:0),vertices[i+1],vertices[i+2]-(pad?25:0))
    normals.push(vertices[i+3],vertices[i+4],vertices[i+5])
    color.setRGB(vertices[i+6],vertices[i+7],vertices[i+8],T.SRGBColorSpace)
    const surface=vertices[i+9],mark=Math.floor(surface/16)
    if(mark===1)color.setHex(0x267aff)
    if(mark===40)color.setHex(0x6cdeff)
    if(surface%16===3)color.multiplyScalar(2.65)
    else if(!mark)color.setRGB(color.r*.60,color.g*.76,color.b*.97)
    colors.push(color.r,color.g,color.b)
  }
  // makeBase appends all part-1 faces after the fixed hull.
  const first=rotor?(vertices.length/11-positions.length/3):0
  const end=first+positions.length/3
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  // Forge is drawn without face culling. Its winding can disagree with
  // the supplied normals, notably on top plates. Orient complete triangles
  // before applying the inn's directional light.
  const faces=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3()
  for(let i=0;i<indices.length;i+=3){
    if(indices[i]<first||indices[i]>=end)continue
    const u=indices[i]-first,v=indices[i+1]-first,w=indices[i+2]-first
    a.fromArray(positions,u*3)
    b.fromArray(positions,v*3).sub(a)
    c.fromArray(positions,w*3).sub(a)
    if(b.cross(c).dot(n.fromArray(normals,u*3))<0)faces.push(u,w,v)
    else faces.push(u,v,w)
  }
  g.setIndex(faces)
  return g
}

export function buildMiniCommand(kit,parent){
  const {base,pad}=kit.makeMenuBase()
  const root=new T.Group(),body=new T.Group()
  root.name='Miniature • peninsula command centre'
  parent.add(root)
  root.add(body)
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.31,roughness:.51,side:T.DoubleSide})
  const hull=new T.Mesh(geometry(base,false),metal)
  const rotor=new T.Mesh(geometry(base,false,true),metal)
  const apron=new T.Mesh(geometry(pad,true),metal)
  body.add(hull,rotor,apron)
  body.scale.setScalar(.00392)
  hull.position.y=rotor.position.y=.37
  kit.shade(root,0,.006,0,1.23,1.1,.85)
  kit.glow(body,0,111,0,43,0x4cc7ff,.67)
  return {root,body,rotor,hatchOffset:48}
}
