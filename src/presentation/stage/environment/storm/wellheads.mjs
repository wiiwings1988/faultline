import * as T from 'three'

// One bolted wellhead, instanced only at the supplied resource markers.
// Each layer has its own material, independent of the coast and the actors.
function wellGeometry(){
  const steel=0x43535e,lip=0x9caaac,dark=0x17232e,paint=0xe69c3c
  const parts=[],colours=[],normals=[],indices=[]
  function append(part,tint){
    const {position,normal}=part.attributes
    const base=parts.length/3,c=new T.Color(tint)
    parts.push(...position.array)
    normals.push(...normal.array)
    for(let i=0;i<position.count;i++)colours.push(c.r,c.g,c.b)
    for(const i of part.index.array)indices.push(base+i)
    part.dispose()
  }
  function collar(y,top,bottom,h,tint){
    append(new T.CylinderGeometry(top,bottom,h,12).translate(0,y,0),tint)
  }
  function lug(angle,r,y,w,h,d,tint){
    append(new T.BoxGeometry(w,h,d).translate(0,y,r).rotateY(angle),tint)
  }
  collar(0,28,32,12,dark)
  collar(6,25,28,4,steel)
  collar(9,23,23,3,lip)
  collar(12,21,21,4,dark)
  collar(16,21,21,4,paint)
  collar(20,19,20,5,steel)
  collar(23,21,21,3,lip)
  collar(24.5,17,17,1,dark)
  for(let i=0;i<12;i++){
    const a=Math.PI*i/6
    lug(a,23,13,4,13,5,i%3?steel:paint)
    lug(a,23,20,3,1.8,3,lip)
    if(i%3)continue
    // The four buttresses extend into the soil at the edge of the plinth.
    lug(a,29,2,9,13,7,steel)
    lug(a,29,9,8,2,5,paint)
    const pipe=new T.CatmullRomCurve3([[0,3,31],[0,13,29],[0,20,26],[0,20,19]].map(v=>new T.Vector3(...v)))
    append(new T.TubeGeometry(pipe,8,1.6,6,false).rotateY(a),lip)
  }
  for(let i=-2;i<=2;i++)append(new T.BoxGeometry(2,2,2*Math.sqrt(17*17-i*i*25)).translate(i*5,26,0),steel)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(parts,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  g.setIndex(indices)
  return g
}

export function addWellheads(root,{layout,vents,heightAt}){
  if(!vents.length)return
  const body=new T.InstancedMesh(wellGeometry(),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.63,metalness:.44
  }),vents.length)
  body.name='storm.wellheads'
  body.castShadow=body.receiveShadow=true
  const throat=new T.InstancedMesh(new T.RingGeometry(6.5,14,18).rotateX(-Math.PI/2).translate(0,25.12,0),
    new T.MeshBasicMaterial({color:0x72e7ba}),vents.length)
  throat.name='storm.wellheads.glow'
  const transform=new T.Matrix4()
  vents.forEach(({x,y},i)=>{
    const radius=layout.rocks.find(p=>p.x===x&&p.y===y)?.r??36
    const scale=Math.min(1.45,radius/34)
    transform.makeScale(scale,scale,scale).setPosition(x,heightAt(x,y),y)
    body.setMatrixAt(i,transform)
    throat.setMatrixAt(i,transform)
  })
  root.add(body,throat)
  return {
    setVisible(visible){body.visible=throat.visible=visible},
    dispose(){
      for(const mesh of [body,throat]){
        mesh.removeFromParent()
        mesh.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}
