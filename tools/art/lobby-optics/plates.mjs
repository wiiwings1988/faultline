// Camera-independent source for the Terran workshop in the 01 PBR sample.
// Playwright evaluates the function on an empty offline page, with no game UI.
export async function bakePlates(threeSource) {
  const moduleURL = URL.createObjectURL(new Blob([threeSource], {type:'text/javascript'}))
  const T = await import(moduleURL)
  URL.revokeObjectURL(moduleURL)
  if (T.REVISION !== '170') throw Error('The CubeUV layout must match Three r170')

  function bayProbe(renderer){
    const stage=new T.Scene()
    stage.background=new T.Color(0x111722)
    const origin=new T.Vector3()
    function panel(x,y,z,w,h,rgb,power){
      const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
        color:new T.Color(rgb).multiplyScalar(power),side:T.DoubleSide,toneMapped:false
      }))
      mesh.position.set(x,y,z);mesh.lookAt(origin);stage.add(mesh)
    }
    // Ceiling full of steel beams, a recessed light well and the two lamp combs.
    panel(0,20,0,50,54,0x8590a0,.83)
    panel(0,-16,0,40,42,0x784526,.48)
    panel(0,1,22,48,28,0x58697b,.37)
    for(const s of [-1,1]){
      panel(18*s,0,0,44,34,0x535969,.68)
      for(let j=0;j<5;j++){
        panel(16*s,1,10-5*j,1.15,23,0x16181e,.58)
        panel(9*s,13,10-4*j,7.2,1.38,0xeaf3ff,j<3?6:3)
      }
      for(let j=0;j<3;j++){
        panel(16*s,-2+2*j,-6,4,.74,0xff8a31,2.8)
        panel(s*13,-3+j*2.9,13,1.1,1.9,0xffab56,4)
      }
      panel(s*15,5,-11,2.35,15,s<0?0xffc08c:0x89caff,6)
      panel(s*11,-6,4,1.1,5.4,0xff721b,1.4)
      panel(s*5,-11,8,7,.43,0xffa13f,.55)
    }
    panel(-6.4,7.8,10,6.8,1.57,0xddecff,5.2)
    panel(-6.4,7.75,9.95,7.5,.27,0x11151d,.32)
    panel(9,1.7,10,1.7,9,0xbedcff,5.5)
    for(let j=0;j<4;j++)panel(3.1-j*2.1,2.9,13,1.85,.68,0xffedd6,5.2)
    panel(0,2,-19,21,17,0xff9c55,2.1)
    panel(0,7,-17,16,3.2,0xffd5ab,6)
    const gen=new T.PMREMGenerator(renderer),env=gen.fromScene(stage,.008,.2,60)
    stage.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
    gen.dispose()
    return env
  }

  // A tile of microscopic knicks, machining marks and clearcoat height variation.
  // The three mipmapped channels follow the original UVs throughout the animation.
  function microSurface(){
    const n=1024,c=document.createElement('canvas');c.width=c.height=n
    const g=c.getContext('2d'),im=g.createImageData(n,n)
    let seed=912812
    const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
    for(let y=0;y<n;y++){
      const turn=(rand()-.5)*23
      for(let x=0;x<n;x++){
        const off=(x+y*n)*4
        im.data[off]=128+(rand()-.5)*153
        im.data[off+1]=126+(rand()-.5)*147+turn
        im.data[off+2]=128+(rand()-.5)*66+turn
        im.data[off+3]=255
      }
    }
    g.putImageData(im,0,0)
    for(let j=0;j<650;j++){
      const x=rand()*n,y=rand()*n,a=rand()*Math.PI,w=2+rand()**4*73
      for(let i=0;i<(j%7?1:5);i++){
        const k=rand()*8, dx=Math.cos(a),dy=Math.sin(a),u=x-dy*k,v=y+dx*k
        const len=w*(.5+.5*rand())
        g.beginPath();g.moveTo(u,v);g.lineTo(u+dx*len,v+dy*len)
        g.lineWidth=.36+rand()*.87;g.strokeStyle='rgba(255,43,255,'+(.4+rand()*.56)+')';g.stroke()
      }
    }
    const tex=new T.CanvasTexture(c);tex.flipY=false
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4
    return tex
  }

  const renderer = new T.WebGLRenderer({antialias:true, powerPreference:'high-performance'})
  const gl = renderer.getContext()
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('无法生成 HDR 反射贴图')
  const env = bayProbe(renderer)
  const {width, height} = env
  if (width !== 768 || height !== 1024 || env.texture.type !== T.HalfFloatType) {
    throw Error('Three PMREM 输出规格已变化')
  }
  // Float readback is portable on RGBA16F render targets. Every component is
  // already binary16, so conversion back to half here preserves the original.
  renderer.setRenderTarget(env)
  const floats = new Float32Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, floats)
  if (gl.getError() !== gl.NO_ERROR || !floats.some(value => value > 1)) {
    throw Error('未读到线性 HDR 灯板数据')
  }
  const half = Uint16Array.from(floats, T.DataUtils.toHalfFloat)
  renderer.setRenderTarget(null)
  env.dispose()
  renderer.dispose()

  const grain = microSurface()
  const png = grain.image.toDataURL('image/png').split(',')[1]
  grain.dispose()
  const reader = new FileReader()
  const hdr = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([half]))
  })
  return {png, hdr}
}
