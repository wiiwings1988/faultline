import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'
import {mountAuthenticDeathShrapnel,releaseShrapnelSource} from '../src/presentation/models/sc2/death-shrapnel.mjs'
import {Remains} from '../src/presentation/effects/remains.mjs'

test('repeated bursts reuse clean surface identities and keep independent fade parameters',t=>{
  const geo=new T.BoxGeometry(), ao=new T.Texture()
  const originals=Array.from({length:5},()=>{
    const mat=new T.MeshStandardMaterial({aoMap:ao})
    mat.userData.sc2Dissolve={blend:1}
    return mat
  })
  const spec={mainBurstSec:.3,templates:originals.map(origMat=>({geo,origMat,diag:1,cx:0,cy:1,cz:0,halfH:.5,halfSpan:.5}))}
  const create=()=>mountAuthenticDeathShrapnel({spec,kind:'sc2_roach',team:0,radius:12,seed:7,
    parentRoot:new T.Group(),compileMaterial:mat=>mat})
  const a=create(), b=create()
  const warm=new T.Group()
  a.addPrewarmVariants(warm)
  assert.equal(a.holder.children.length,2)
  assert.equal(warm.children.length,3)
  assert.equal(a.holder.children[0].material,b.holder.children[0].material)
  assert.equal(a.holder.children[0].material.aoMap,null)
  assert.equal(a.holder.children[0].material.userData.sc2Dissolve,undefined)
  const wa=new Remains(a.holder,false), wb=new Remains(b.holder,false)
  t.after(()=>{
    wa.dispose();wb.dispose();a.dispose();b.dispose()
    for(const m of originals){releaseShrapnelSource(m,()=>{});m.dispose()}
    geo.dispose();ao.dispose()
  })
  wa.update(.7,.4);wb.update(.2,.9)
  for(let i=0;i<2;i++){
    const one=a.holder.children[i], two=b.holder.children[i]
    assert.equal(one.material.outputNode,two.material.outputNode)
    assert.notEqual(one.material,two.material)
    assert.equal(one.material.wreckParams.w,.4)
    assert.equal(two.material.wreckParams.w,.9)
    assert.equal(one.geometry,two.geometry)
    a.update(.4);b.update(.4)
    assert.deepEqual(one.position,two.position)
    assert.deepEqual(one.quaternion.toArray(),two.quaternion.toArray())
  }
  assert.ok(originals.every(m=>m.side===T.FrontSide && m.aoMap===ao && m.userData.sc2Dissolve))
  const pristine=a.holder.children[0].material,keys=Object.keys(pristine)
  wa.dispose()
  const recycled=new Remains(a.holder,false)
  assert.equal(a.holder.children[0].material,pristine)
  assert.deepEqual(Object.keys(pristine),keys)
  recycled.dispose()
})

test('only palettes with identical ordered bones and inverse binds within a single actor are shared',t=>{
  const factory=new Sc2ModelFactory()
  factory.setDeferPrewarm(true)
  const a=new T.Bone(), b=new T.Bone(), inverses=[new T.Matrix4(),new T.Matrix4()]
  const skin=new T.Skeleton([a,b],inverses)
  const scene=new T.Group().add(a,b)
  const material=new T.MeshStandardMaterial(),geo=new T.BoxGeometry()
  const bind=(name,skel,offset=0)=>{
    const mesh=new T.SkinnedMesh(geo,material)
    mesh.name=name
    mesh.bind(skel,new T.Matrix4().makeTranslation(offset,0,0))
    scene.add(mesh)
  }
  bind('first',skin)
  bind('second',skin,3)
  bind('differentBones',new T.Skeleton([b,a],inverses))
  bind('differentInverse',new T.Skeleton([a,b],[new T.Matrix4().makeTranslation(2,0,0),new T.Matrix4()]))
  const gltf={scene,animations:[]}
  factory.getResolvedGltf=()=>gltf
  factory.loadGltf=async()=>gltf
  const create=id=>factory.create('roach','sc2_roach',0,id,{kind:'sc2_roach',id,hp:145,build:1})
  const one=create(1),two=create(2)
  t.after(()=>{one.hardDispose();two.hardDispose();factory.dispose();geo.dispose();material.dispose()})
  const first=one.root.getObjectByName('first').skeleton,second=one.root.getObjectByName('second')
  const other=two.root.getObjectByName('first').skeleton
  assert.equal(first,second.skeleton)
  assert.equal(second.bindMatrix.elements[12],3)
  assert.notEqual(first,one.root.getObjectByName('differentBones').skeleton)
  assert.notEqual(first,one.root.getObjectByName('differentInverse').skeleton)
  assert.notEqual(first,other)
  assert.notEqual(first.bones[0],other.bones[0])
  assert.notEqual(first.boneMatrices,other.boneMatrices)
  first.bones[0].position.x=5
  one.root.updateMatrixWorld(true)
  first.update()
  assert.notEqual(first.boneMatrices[12],other.boneMatrices[12])
  assert.equal(other.bones[0].position.x,0)
  assert.equal(a.position.x,0)
  assert.equal(skin.bones.length,2)
  let disposals=0
  first.dispose=()=>disposals++
  one.hardDispose()
  assert.equal(disposals,1)
  assert.equal(other.bones[0].position.x,0)
})

test('a busy field warms a cold death variant offstage without synchronous acceptance or repeated compilation',async t=>{
  const tasks=new Map(), original=globalThis.requestIdleCallback,cancel=globalThis.cancelIdleCallback
  let cursor=0
  globalThis.requestIdleCallback=fn=>{tasks.set(++cursor,fn);return cursor}
  globalThis.cancelIdleCallback=id=>tasks.delete(id)
  const factory=new Sc2ModelFactory(),target=new T.RenderTarget(64,64)
  const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  const scene=new T.Scene(),camera=new T.OrthographicCamera()
  const fragment=mesh.clone()
  fragment.position.x=7
  const gltf={scene:new T.Group().add(mesh,fragment),animations:[]}
  factory.getResolvedGltf=()=>gltf
  t.after(()=>{
    factory.dispose()
    mesh.material.dispose();mesh.geometry.dispose();target.dispose()
    if(original)globalThis.requestIdleCallback=original
    else delete globalThis.requestIdleCallback
    if(cancel)globalThis.cancelIdleCallback=cancel
    else delete globalThis.cancelIdleCallback
  })
  let renderTarget=null
  const calls=[]
  const renderer={isWebGPURenderer:true,getRenderTarget:()=>renderTarget,setRenderTarget:rt=>{renderTarget=rt},
    async compileAsync(holder,view,stage){
      const node=holder.getObjectByProperty('isMesh',true)
      const pieces=holder.getObjectByName('sc2.authentic-shrapnel')
      calls.push({view,stage,target:renderTarget,node,culled:node.frustumCulled,shader:node.material.outputNode,
        pieces:pieces?.children.filter(n=>n.visible&&n.material.outputNode).length})
    }}
  factory.pumpGpuPrewarm(renderer,scene,camera,22,target)
  factory.enqueueDeathPrewarm('roach_death',0,'sc2_roach')
  factory.enqueueDeathPrewarm('roach_death',1,'sc2_roach')
  assert.equal(calls.length,0)
  const tick=async()=>{
    assert.equal(tasks.size,1)
    const [id,fn]=tasks.entries().next().value
    tasks.delete(id);fn()
    await new Promise(resolve=>setImmediate(resolve))
  }
  for(let i=0;i<5&&tasks.size;i++)await tick()
  assert.equal(calls.length,1)
  assert.equal(calls[0].target,target)
  assert.equal(calls[0].stage,scene)
  assert.equal(calls[0].view,camera)
  assert.equal(calls[0].culled,false)
  assert.ok(calls[0].pieces>0)
  assert.equal(renderer.getRenderTarget(),null)
  assert.equal(tasks.size,0)
  const rig=factory.acquireDeathRig('roach_death',gltf,1,'sc2_roach')
  assert.equal(rig.deathRoot.children[0],calls[0].node)
  assert.equal(rig.shrapnelRig,null)
  const actual=new Remains(rig.deathRoot,false)
  assert.equal(rig.deathRoot.children[0].material.outputNode,calls[0].shader)
  actual.dispose()
  factory.enqueueDeathPrewarm('hydralisk_death',0,'sc2_hydralisk')
  assert.equal(tasks.size,1)
  factory.dispose()
  assert.equal(tasks.size,0)
})

test('a revealed field refills one pinned mobile rig per real idle turn, yielding to first use',async t=>{
  const tasks=new Map(),reads=[],restore=[]
  let cursor=0,compiled=0,current=null
  const install=(key,value)=>{
    const old=globalThis[key]
    globalThis[key]=value
    restore.push(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
  }
  install('requestAnimationFrame',()=>assert.fail('refills must not schedule a forced frame'))
  install('requestIdleCallback',(fn,opts)=>{tasks.set(++cursor,{fn,opts});return cursor})
  install('cancelIdleCallback',id=>tasks.delete(id))
  const target=new T.RenderTarget(64,64),factory=new Sc2ModelFactory()
  const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  const gltf={scene:new T.Group().add(mesh),animations:[]}
  factory.getResolvedGltf=key=>{reads.push(key);return gltf}
  const renderer={isWebGPURenderer:true,getRenderTarget:()=>current,setRenderTarget:v=>{current=v},
    async compileAsync(){compiled++}}
  t.after(()=>{
    if(!factory.isDisposed)factory.dispose()
    for(const reset of restore)reset()
    target.dispose();mesh.geometry.dispose();mesh.material.dispose()
  })
  const next=()=>{
    assert.equal(tasks.size,1)
    return tasks.values().next().value
  }
  const tick=async(remaining,didTimeout=false)=>{
    const {fn}=next()
    tasks.clear()
    fn({didTimeout,timeRemaining:()=>remaining})
    await new Promise(resolve=>setImmediate(resolve))
  }
  factory.pumpGpuPrewarm(renderer,new T.Scene(),new T.OrthographicCamera(),22,target)
  factory.enqueueDeathPrewarm('pylon_death',0,'sc2_pylon')
  factory.enqueueDeathPrewarm('warm-a',0,'sc2_roach')
  await tick(6)
  assert.equal(compiled,1)
  assert.equal(tasks.size,0,'no speculative refills before reveal')
  factory.flushDeferredPrewarm([])
  assert.equal(next().opts,undefined)
  reads.length=0
  await tick(0)
  await tick(10,true)
  assert.deepEqual(reads,[])
  const stale=next().fn
  factory.enqueueDeathPrewarm('warm-b',0,'sc2_roach')
  assert.equal(next().opts.timeout,32)
  stale({timeRemaining:()=>9})
  assert.deepEqual(reads,[])
  await tick(6)
  assert.deepEqual(reads,['warm-b'])
  assert.equal(compiled,2)
  factory.setDeferPrewarm(true)
  assert.equal(tasks.size,0)
  factory.setDeferPrewarm(false)
  reads.length=0
  for(let i=0;i<4;i++){
    assert.equal(next().opts,undefined)
    await tick(6)
    assert.equal(reads.length,i+1)
  }
  assert.deepEqual(reads.sort(),['warm-a','warm-a','warm-b','warm-b'])
  assert.equal(tasks.size,0,'three per mobile model and no building refills')
  assert.equal(compiled,2)
  const blue=factory.acquireDeathRig('warm-a',gltf,0,'sc2_roach')
  const red=factory.acquireDeathRig('warm-a',gltf,1,'sc2_roach')
  assert.notEqual(red.deathRoot,blue.deathRoot)
  assert.notDeepEqual(red.deathRoot.children[0].material.sc2TeamColor,blue.deathRoot.children[0].material.sc2TeamColor)
  assert.equal(next().opts,undefined)
  factory.dispose()
  assert.equal(tasks.size,0)
})

test('cold mobile death rigs share immutable inputs and retain independent poses and bind transforms',t=>{
  const factory=new Sc2ModelFactory(),bone=new T.Bone()
  const mat=new T.MeshStandardMaterial(),geo=new T.BoxGeometry()
  const mesh=new T.SkinnedMesh(geo,mat)
  mesh.bind(new T.Skeleton([bone]),new T.Matrix4().makeTranslation(3,0,0))
  const gltf={scene:new T.Group().add(bone,mesh),animations:[]}
  const acquire=()=>factory.acquireDeathRig('cold',gltf,0,'sc2_roach').deathRoot
  const a=acquire(),b=acquire()
  t.after(()=>{
    for(const root of [a,b,gltf.scene])root.children[1].skeleton.dispose()
    factory.dispose();mat.dispose();geo.dispose()
  })
  const first=a.children[1],second=b.children[1]
  assert.equal(first.geometry,geo)
  assert.notEqual(first.skeleton.boneMatrices,second.skeleton.boneMatrices)
  assert.equal(first.skeleton.bones[0],a.children[0])
  assert.deepEqual(first.bindMatrix.elements,mesh.bindMatrix.elements)
  first.skeleton.bones[0].position.y=7
  assert.equal(second.skeleton.bones[0].position.y,0)
  assert.equal(bone.position.y,0)
  assert.equal(mesh.skeleton.bones.length,1)
})

test('ground decal culling encloses every vertex after fitting and keeps partial edge overlaps',t=>{
  const factory=new Sc2ModelFactory()
  factory.setDeferPrewarm(true)
  const tex=new T.Texture(),gltf={scene:new T.Group(),animations:[]}
  factory.getResolvedGltf=()=>gltf
  factory.loadGltf=async()=>gltf
  factory.getBuildingSplat=()=>({tex,w:120,d:80})
  const body=factory.create('pylon','sc2_pylon',0,1,{kind:'sc2_pylon',id:1,hp:100,build:1})
  t.after(()=>{body.dispose();factory.dispose();tex.dispose()})
  const splat=body.root.getObjectByName('sc2.splat.pylon')
  assert.ok(splat.frustumCulled)
  const geo=splat.geometry
  const verify=()=>{
    const pos=geo.attributes.position
    for(let i=0;i<pos.count;i++){
      const p=new T.Vector3().fromBufferAttribute(pos,i)
      assert.ok(geo.boundingSphere.distanceToPoint(p)<1e-6)
    }
  }
  verify()
  const flat=geo.boundingSphere.radius
  body.fitGround(0,0,0,0,(x,z)=>x+z)
  verify()
  assert.ok(geo.boundingSphere.radius>flat)
  body.fitGround(0,0,0,1,()=>0)
  verify()
  const camera=new T.OrthographicCamera(-10,10,10,-10,1,500)
  camera.position.set(0,0,100)
  camera.updateMatrixWorld()
  const frustum=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse))
  body.root.position.x=69
  body.root.updateMatrixWorld(true)
  assert.ok(frustum.intersectsObject(splat))
  body.root.position.x=500
  body.root.updateMatrixWorld(true)
  assert.equal(frustum.intersectsObject(splat),false)
})
