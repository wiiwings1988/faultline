// Campaign portrait probes. The painted backgrounds only supply the colour
// of the distant landscape. Highlights and lighting outside the frame are HDR.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'

async function createProbes({source, plates}) {
  const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}))
  const T = await import(url)
  URL.revokeObjectURL(url)
  if (T.REVISION !== '170') throw Error('CubeUV layout requires Three r170')
  const {PI, sin, cos, atan2, exp, abs, max, min, hypot} = Math
  const {smoothstep: step} = T.MathUtils
  const bell = x => exp(-x*x)
  const rad = PI/180
  const direction = (a, h) => new T.Vector3(sin(a)*cos(h), sin(h), -cos(a)*cos(h))

  function illuminate(out,colour,k) {
    out.r+=colour.r*k
    out.g+=colour.g*k
    out.b+=colour.b*k
  }

  async function landscape(plate) {
    const img = new Image()
    img.src = plate
    await img.decode()
    // Filter to the scale of the reflected cloud banks. No UI or character
    // appears in the source. Keep the front hemisphere independent.
    const w=48, h=32, canvas=document.createElement('canvas')
    canvas.width=w; canvas.height=h
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(img,0,0,w,h)
    const data=ctx.getImageData(0,0,w,h).data
    const cells=Array.from({length:w*h},(_,i)=>
      new T.Color().fromArray(data,i*4).multiplyScalar(1/255).convertSRGBToLinear())
    return (out, yaw, altitude, gain) => {
      const u=(yaw+1.28)/2.56, v=(.93-altitude)/1.71
      if (u<=0||u>=1||v<=0||v>=1) return
      const x=u*(w-1), y=v*(h-1), i=Math.floor(x)+Math.floor(y)*w
      const fade=step(min(u,1-u),0,.14)*step(min(v,1-v),0,.18)
      const top=cells[i].clone().lerp(cells[i+1],x%1)
      const bottom=cells[i+w].clone().lerp(cells[i+w+1],x%1)
      illuminate(out,top.lerp(bottom,y%1),gain*fade)
    }
  }

  // A local orthonormal frame lets arcs cross the longitude seam or pass
  // directly over the portrait. Angles are in degrees from -Z toward +X.
  function feature(azimuth, elevation, colour, strength, shape) {
    const a=azimuth*rad, h=elevation*rad
    const axis=direction(a,h), right=new T.Vector3(cos(a),0,sin(a))
    const up=right.clone().cross(axis)
    const tint=new T.Color(colour).multiplyScalar(strength)
    return (out,d) => {
      const f=d.dot(axis)
      if (f<.15) return
      const x=d.dot(right)/f, y=d.dot(up)/f
      const k=shape(x,y)
      if (k>.0002) illuminate(out,tint,k)
    }
  }
  function slit(azimuth,elevation,colour,strength,length,width,roll=0,bow=0) {
    const c=cos(rad*roll), s=sin(rad*roll)
    return feature(azimuth,elevation,colour,strength,(x,y)=>{
      const u=(c*x+s*y)/length
      if (abs(u)>=1) return 0
      const v=(-s*x+c*y+bow*u*u)/width
      return (1-u**4)*bell(v/(1-.37*u*u))
    })
  }

  function panorama(id, backdrop) {
    const human=id==='marine', brood=id==='hydra'
    // Horizon reflection, high sky, and bounced light on the shadow side.
    const palette = human ? [0xc4d4d7,0x4a85ba,0x384257,0xff9557]
      : brood ? [0xd67889,0x664472,0x481e39,0xff7455]
      : [0xd1edff,0x4679cc,0x36507c,0xffdead]
    const [horizon,sky,ground,edge] = palette.map(v=>new T.Color(v))
    const beams=human ? [
      // Low western sun, its molten cloud break, and interrupted bridge lights.
      feature(-48,14,0xffd78b,22,(x,y)=>bell(hypot(x,y)/.068)),
      slit(-53,14,0xff8b38,4.7,.87,.084,5,.035),
      slit(-69,24,0xffb35e,2.8,.54,.041,-12,-.09),
      feature(-27,-6,0xffb466,4.5,(x,y)=>bell(y/.019)*(1-step(abs(x),.69,.75))*
        step(abs(sin(x*21)),.25,.6)),
      // A cool slot in the cloud ceiling and work lights on the camera side.
      slit(88,39,0x8acaff,4.7,.85,.075,31,.12),
      slit(150,56,0xcdeaff,4.4,.93,.093,-12,.08),
      slit(-147,32,0xffe3c4,3.8,.62,.073,-15),
      slit(-159,21,0xffc18d,2.4,.31,.032,-15),
      slit(120,8,0x90caff,3.2,.5,.042,75),
    ] : brood ? [
      // The black centre stays dark inside a hot, uneven corona.
      feature(-55,31,0xff733a,8,(x,y)=>{
        const r=hypot(x,y)-.34
        return (.74-.26*sin(atan2(y,x)*3))*(bell(r/.045)+.18*bell(r/.13))
      }),
      slit(39,12,0xff5631,3.3,.81,.075,11,.094),
      slit(73,5,0xff9c4c,3.5,.46,.029,-6,-.045),
      // Tapered violet-white reflections across the ridges and wet mouth.
      slit(-137,49,0xffe9e1,7.8,.84,.084,-19,.23),
      slit(-132,37,0xd3b7ff,4.8,.66,.032,-21,.15),
      slit(84,59,0xb6cfff,7.5,1.05,.076,21,.22),
      slit(132,11,0xb789ff,5.8,.64,.062,63,.12),
      slit(-175,-16,0xfb6271,2.8,.6,.039,8,.081),
      feature(-154,17,0xfff4fc,10,(x,y)=>bell(hypot(x,y)/.042)+.6*bell(hypot(x-.1,y+.05)/.026)),
    ] : [
      // Two tilted, grazing orbits of the moon gate and a bright inner rim.
      feature(-48,29,0xffd68b,8.6,(x,y)=>{
        const r=hypot(x,y)
        let light=bell((r-.306)/.035)
        for (const sign of [-1,1]) {
          const ring=hypot((x+.27*sign*y)/.55,(y-.27*sign*x)/.137)
          light+=.63*bell((ring-1)/.12)
        }
        return light
      }),
      slit(-58,7,0xffb966,3.3,1.16,.066,-2),
      slit(48,20,0x67e6ff,4.7,.88,.074,11,.061),
      slit(135,59,0xe4f8ff,5.4,.84,.081,16,.12),
      slit(-138,29,0xfff0ce,4.6,.82,.092,-12,.09),
      slit(152,5,0xa1eaff,3.3,.79,.025,1),
      slit(-170,-12,0xe5ac56,2.5,.57,.029,4,-.04),
    ]

    const eclipse=direction(-55*rad,31*rad)
    const w=512, h=256, data=new Uint16Array(w*h*4)
    for (let j=0;j<h;j++) {
      // Three's equirectUv is atan(z,x)/(2*pi)+.5, asin(y)/pi+.5.
      const altitude=((j+.5)/h-.5)*PI
      for (let i=0;i<w;i++) {
        const a=((i+.5)/w-.5)*2*PI
        const d=direction(a+PI/2,altitude)
        const yaw=atan2(d.x,-d.z)
        const cloud=.5+.2*sin(8*d.x+4*d.y)+.22*cos(13*d.z-7*d.y)+.08*sin(32*d.y+7*d.x)
        const light=horizon.clone().lerp(sky,step(d.y,0,.88))
        light.multiplyScalar((human?.76:brood?.61:.92)*(.73+.37*cloud))
        const city=max(0,sin(yaw*19+.18*sin(yaw*39)))**12
        const ridge=.022*sin(yaw*7)+.03*cos(yaw*12)+city*(brood?.17:.11)
        const front=step(d.z,-.2,.95)
        const y=d.y-ridge*(1-.73*front)
        light.lerp(ground,1-step(y,-.14,.018))
        // A bright edge over a dark base gives gold a readable horizon even
        // on the side facing the camera. Never mirror the source sun forward.
        illuminate(light,edge,(brood?.54:.83)*bell((y-.021)/.035))
        if (!human&&!brood) illuminate(light,edge,city*.76*bell(y/.23))
        backdrop(light,yaw,altitude,human?1.25:brood?.9:.6)
        if (brood) light.multiplyScalar(1-.92*step(d.dot(eclipse),.953,.968))
        for (const beam of beams) beam(light,d)
        const k=(j*w+i)*4
        for (const [c,value] of [light.r,light.g,light.b,1].entries()) data[k+c]=T.DataUtils.toHalfFloat(value)
      }
    }
    const map=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
    map.mapping=T.EquirectangularReflectionMapping
    map.colorSpace=T.LinearSRGBColorSpace
    map.wrapS=T.RepeatWrapping
    map.minFilter=map.magFilter=T.LinearFilter
    map.flipY=false
    map.needsUpdate=true
    return map
  }

  const renderer=new T.WebGLRenderer()
  const gl=renderer.getContext()
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('无法生成 HDR 反射贴图')
  const gen=new T.PMREMGenerator(renderer)
  const result={}
  for (const [id,plate] of Object.entries(plates)) {
    const map=panorama(id,await landscape(plate))
    const env=gen.fromEquirectangular(map)
    const {width,height}=env
    if (width!==384 || height!==512 || env.texture.type!==T.HalfFloatType) throw Error('CubeUV 格式变化')
    renderer.setRenderTarget(env)
    const pixels=new Float32Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.FLOAT,pixels)
    if (gl.getError()!==gl.NO_ERROR || !pixels.some(value=>value>1)) throw Error('未读到 HDR 数据')
    renderer.setRenderTarget(null)
    env.dispose()
    map.dispose()
    // Keep the exponent, sign and seven significant fraction bits. Dropping
    // only the low three bits after filtering improves gzip on smooth skies.
    // For normalized binary16 radiance the maximum relative error is 1/256.
    const half=Uint16Array.from(pixels,value=>(T.DataUtils.toHalfFloat(value)+4)&0xfff8)
    const reader=new FileReader()
    result[id]=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(new Blob([half]))
    })
  }
  gen.dispose()
  renderer.dispose()
  return result
}

const assets=new URL('../../../assets/ui/',import.meta.url)
const output=new URL('campaign-optics/',assets)
const source=await readFile(new URL('../../../node_modules/three/build/three.module.js',import.meta.url),'utf8')
const plates={}
for (const [id,name] of Object.entries({marine:'human',hydra:'brood',templar:'choir'})) {
  const plate=await readFile(new URL('campaign/02/'+name+'.webp',assets))
  plates[id]='data:image/webp;base64,'+plate.toString('base64')
}
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  const page=await browser.newPage({offline:true})
  const probes=await page.evaluate(createProbes,{source,plates})
  await mkdir(output,{recursive:true})
  for (const [id,b64] of Object.entries(probes)) {
    const probe=gzipSync(Buffer.from(b64,'base64'),{level:9})
    await writeFile(new URL(id+'.bin',output),probe)
    console.log(id, probe.length, 'bytes')
  }
} finally {
  await browser.close()
}
