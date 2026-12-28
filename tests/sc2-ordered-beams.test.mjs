import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {prepareBeamFaces,projectBeamFaces} from '../src/presentation/sc2/ordered-beams.mjs'

const entry=object=>({id:object.id,z:93,renderOrder:object.renderOrder,object,geometry:object.geometry,material:object.material})
function cross(t){
  const geom = new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute([
    -1,0,0, 1,0,0, 1,0,1, -1,0,0, 1,0,1, -1,0,1,
    0,-1,0, 0,1,0, 0,1,1, 0,-1,0, 0,1,1, 0,-1,1,
  ],3))
  geom.setAttribute('uv',new T.Float32BufferAttribute(Array.from({length:24},(_,i)=>i/24),2))
  const mat = new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.7})
  const obj = new T.Mesh(prepareBeamFaces(geom),mat)
  obj.renderOrder=4
  t.after(()=>{mat.dispose();geom.dispose()})
  return obj
}

test('each crossed ribbon draws its original back then front triangles without sorting across beams',t=>{
  const a=cross(t),b=cross(t)
  const separator=entry(new T.Object3D())
  const list=[entry(a),separator,entry(b)]
  projectBeamFaces(list)
  assert.equal(list.length,3)
  assert.equal(list[1],separator)
  assert.deepEqual(list.map(e=>e.id),[a.id,separator.id,b.id])
  const mesh=list[0].object
  assert.notEqual(mesh,a)
  assert.equal(mesh.material.side,T.FrontSide)
  assert.equal(a.material.side,T.DoubleSide)
  assert.equal(a.geometry.index,null)
  assert.deepEqual(mesh.geometry.attributes.uv.array,a.geometry.attributes.uv.array)
  assert.deepEqual(mesh.geometry.attributes.position.array,a.geometry.attributes.position.array)
  const v=i=>new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i)
  const facing=(i,j,k,eye)=>v(j).sub(v(i)).cross(v(k).sub(v(i))).dot(eye)
  for(let x of [-1,1])for(let y of [-1,1]){
    const eye=new T.Vector3(x,y,1)
    const expected=[],actual=[]
    for(let side of [-1,1])for(let i=0;i<12;i+=3)if(side*facing(i,i+1,i+2,eye)>0)expected.push(i)
    const index=mesh.geometry.index.array
    for(let i=0;i<index.length;i+=3)if(facing(index[i],index[i+1],index[i+2],eye)>0)actual.push(index[i])
    assert.deepEqual(actual,expected)
  }
})

test('reused streaks retain current texture, color, alpha and pose and release the private draw resources',t=>{
  const src=cross(t)
  const prepare=()=>{const draw=entry(src);projectBeamFaces([draw]);return draw.object}
  const first=prepare()
  src.material.opacity=.23
  src.material.color.setHex(0xcc4422)
  src.material.map=new T.Texture()
  src.position.set(10,20,-7)
  src.updateMatrixWorld()
  const second=prepare()
  assert.equal(second,first)
  assert.equal(second.material.map,src.material.map)
  assert.equal(second.material.opacity,.23)
  assert.ok(second.material.color.equals(src.material.color))
  assert.ok(second.matrixWorld.equals(src.matrixWorld))
  src.onBeforeRender=()=>{}
  assert.equal(prepare(),src)
  let dropped=0
  second.material.addEventListener('dispose',()=>dropped++)
  second.geometry.addEventListener('dispose',()=>dropped++)
  src.material.dispose()
  src.geometry.dispose()
  assert.equal(dropped,2)
})
