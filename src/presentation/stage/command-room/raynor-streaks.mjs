import * as T from 'three'
const vector=()=>new T.Vector3()

// One depth-tested batch. A cross-section through the radial texture gives
// soft-edged ribbons. Sampling the whole disc gives the small incandescent tips.
export function streaks(room,capacity=96,order=5){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')
  const gradient=ctx.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'#fff')
  gradient.addColorStop(.32,'#ffffffaa')
  gradient.addColorStop(.68,'#ffffff23')
  gradient.addColorStop(1,'#ffffff00')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,64,64)
  const geo=new T.BufferGeometry()
  function attribute(name,n){
    const a=new T.BufferAttribute(new Float32Array(capacity*4*n),n)
    a.setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a)
    return a
  }
  const position=attribute('position',3),color=attribute('color',3),uv=attribute('uv',2)
  const faces=[]
  for(let i=0;i<capacity*4;i+=4)faces.push(i,i+1,i+2,i,i+2,i+3)
  geo.setIndex(faces)
  geo.setDrawRange(0,0)
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({
    map:new T.CanvasTexture(canvas),vertexColors:true,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,fog:false,
  }))
  mesh.frustumCulled=false
  mesh.renderOrder=order
  room.add(mesh)
  const side=vector(),up=vector(),forward=vector(),right=vector()
  let count=0
  function begin(camera){
    count=0
    forward.set(0,0,1).applyQuaternion(camera.quaternion)
    right.set(1,0,0).applyQuaternion(camera.quaternion)
    up.set(0,1,0).applyQuaternion(camera.quaternion)
  }
  function quad(a,b,radius,r,g,blue,gain,tail=1){
    const dot=a===b
    if(dot)side.copy(right)
    else side.subVectors(b,a).cross(forward).normalize()
    for(let i=0;i<4;i++){
      const end=i>1,p=end?b:a
      const dx=(i===1||i===2?radius:-radius),dy=dot?(end?radius:-radius):0
      const intensity=end?gain:gain*tail
      position.setXYZ(count,p.x+side.x*dx+up.x*dy,p.y+side.y*dx+up.y*dy,p.z+side.z*dx+up.z*dy)
      color.setXYZ(count,r*intensity,g*intensity,blue*intensity)
      uv.setXY(count++,dx>0?1:0,dot?Number(end):.5)
    }
  }
  function finish(){
    mesh.visible=count>0
    geo.setDrawRange(0,count/4*6)
    if(count)position.needsUpdate=color.needsUpdate=uv.needsUpdate=true
  }
  return {begin,quad,finish}
}

