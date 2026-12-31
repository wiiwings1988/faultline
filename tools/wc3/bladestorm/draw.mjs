// PLACEHOLDER_WC3. Four batches for the four renderers in the supplied
// BladeStorm graph. No baked frames, synthetic crescents or guessed tints.
export function makeDrawer(T, stage, vm) {
  const batches=vm.textures.map((page,i)=>{
    const texture=new T.Texture(page.image)
    texture.colorSpace=T.SRGBColorSpace
    texture.flipY=false
    texture.minFilter=T.LinearFilter
    texture.generateMipmaps=false
    texture.needsUpdate=true
    const blend=page.blend==='Additive'?T.AdditiveBlending:T.NormalBlending
    const material=new T.MeshBasicMaterial({
      map:texture,transparent:true,depthWrite:false,depthTest:true,vertexColors:true,
      blending:blend,side:T.DoubleSide,toneMapped:false,fog:false,
    })
    material.forceSinglePass=true
    const geo=new T.BufferGeometry()
    const capacity=128
    function attr(name,size){
      const a=new T.BufferAttribute(new Float32Array(capacity*4*size),size)
      a.setUsage(T.DynamicDrawUsage)
      geo.setAttribute(name,a)
      return a
    }
    const p=attr('position',3),uv=attr('uv',2),color=attr('color',4)
    const faces=[]
    for(let j=0;j<capacity*4;j+=4)faces.push(j,j+1,j+2,j,j+2,j+3)
    geo.setIndex(faces)
    geo.setDrawRange(0,0)
    const mesh=new T.Mesh(geo,material)
    mesh.name='BladeStorm · '+page.path.split('/').at(-1)
    mesh.raycast=()=>{}
    mesh.visible=false
    mesh.frustumCulled=false
    mesh.renderOrder=page.blend==='Additive'?20:16
    stage.scene.add(mesh)
    return {mesh,page,geo,p,uv,color,i,n:0,capacity}
  })
  const axis=new T.Vector3(),normal=new T.Vector3(),side=new T.Vector3(),centre=new T.Vector3()
  const right=new T.Vector3(),up=new T.Vector3(),origin=new T.Vector3(),current=new T.Vector3()
  const empty=new Float32Array(0)
  let sprites=empty,active=false,frameNo=0,scale=1,started=0,lastGate=false
  const counts=()=>batches.map(b=>b.n)
  function paint(){
    for(const batch of batches)batch.n=0
    const m=stage.camera.camera.matrixWorld
    const f=sprites
    for(let i=0;i<f.length;i+=20){
      const {page,p,uv,color,capacity}=batches[f[i]]
      const n=batches[f[i]].n++
      if(n>=capacity)throw Error('Bladestorm sprite buffer exceeded')
      // The same right-handed axis conversion as the project's rig loader.
      centre.set(f[i+3],f[i+4],f[i+2]).multiplyScalar(scale).add(origin)
      if(page.mode==='PlaneAligned'){
        normal.set(f[i+11],f[i+12],f[i+10]).normalize()
        axis.set(f[i+8],f[i+9],f[i+7])
        axis.addScaledVector(normal,-axis.dot(normal)).normalize()
        side.crossVectors(axis,normal).normalize()
      }else{
        side.setFromMatrixColumn(m,0).normalize()
        axis.setFromMatrixColumn(m,1).normalize()
      }
      const c=Math.cos(f[i+13]),s=Math.sin(f[i+13])
      right.copy(side).multiplyScalar(c).addScaledVector(axis,s).multiplyScalar(f[i+5]*scale)
      up.copy(axis).multiplyScalar(c).addScaledVector(side,-s).multiplyScalar(f[i+6]*scale)
      const cell=Math.floor(f[i+18])%(page.nx*page.ny)
      const col=cell%page.nx,row=Math.floor(cell/page.nx)
      const padU=.5/page.image.naturalWidth,padV=.5/page.image.naturalHeight
      for(let j=0;j<4;j++){
        const x=j===1||j===2?1:-1,y=j<2?-1:1
        const k=n*4+j
        p.setXYZ(k,centre.x+x*right.x+y*up.x,centre.y+x*right.y+y*up.y,centre.z+x*right.z+y*up.z)
        const u=page.flip?-x:x
        uv.setXY(k,(col+(u>0?1:0))/page.nx-u*padU,(row+(y<0?1:0))/page.ny+y*padV)
        color.setXYZW(k,f[i+14],f[i+15],f[i+16],f[i+17])
      }
    }
    for(const {mesh,geo,p,uv,color,n} of batches){
      mesh.visible=n>0
      geo.setDrawRange(0,n*6)
      if(!n)continue
      for(const attr of [p,uv,color]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,n*4*attr.itemSize)
        attr.needsUpdate=true
      }
    }
  }
  const {clip,gates}=vm.manifest
  const sample=(keys,t)=>{
    let value=0
    for(const [ms,v] of keys){if(ms>t)break;value=v}
    return value
  }
  const stop=()=>{
    sprites=empty;active=false;frameNo=0;lastGate=false
    for(const b of batches){b.n=0;b.mesh.visible=false}
  }
  return {
    stop,counts,
    hide(){for(const b of batches)b.mesh.visible=false},
    get particles(){return sprites},
    get steps(){return frameNo},
    update(actor,time,born){
      if(!actor?.base || !actor.body?.rig || !actor.body.rig.visible){stop();return}
      if(!active){
        if(born==null || time<born)return
        started=born;frameNo=0
        vm.reset(117)
        active=true
        actor.base.getWorldPosition(origin)
        // 50 WC3 units per Popcorn metre, .375 per model unit. Include
        // model scale exactly once. Never stretch the art to a hit radius.
        scale=50*.375*actor.body.rig.scale.x*actor.body.root.scale.x
      }
      actor.base.getWorldPosition(current)
      current.sub(origin).multiplyScalar(1/scale)
      const spinning=born!=null && actor.body.active?.name?.toLowerCase()==='attack walk stand spin 1'
      const wanted=Math.floor((time-started)*60+1e-5)
      if(wanted<frameNo){stop();return}
      while(frameNo<wanted){
        const ms=clip[0]+(frameNo*1000/60)%(clip[1]-clip[0])
        const on=lastGate && sample(gates.KPPV,ms)>0 && sample(gates.KPPE,ms)>0
        sprites=vm.step(on,current.z,current.x,current.y,actor.body.root.rotation.y)
        frameNo++
      }
      lastGate=spinning
      paint()
      if(born==null && !sprites.length)stop()
    },
    dispose(){for(const b of batches){b.mesh.removeFromParent();b.geo.dispose();b.mesh.material.map.dispose();b.mesh.material.dispose()}}
  }
}
