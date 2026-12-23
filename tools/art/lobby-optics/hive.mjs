// Offline reflection probe at carapace height. Coordinates follow the lobby
// camera (+Z) and the egg positions in command-room/incubator.mjs.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'

async function bakeHive(threeSource) {
  const moduleURL = URL.createObjectURL(new Blob([threeSource], {type: 'text/javascript'}))
  const T = await import(moduleURL)
  URL.revokeObjectURL(moduleURL)
  if (T.REVISION !== '170') throw Error('The CubeUV layout must match Three r170')

  const scene = new T.Scene()
  const V = (x,y,z) => new T.Vector3(x,y,z)
  const {sin, cos, PI} = Math
  scene.background = new T.Color(0x3b1627).multiplyScalar(.73)
  function add(geo, tint, energy, shaded=false) {
    const material = new T.MeshBasicMaterial({
      color: new T.Color(tint).multiplyScalar(energy),
      side: T.DoubleSide, toneMapped: false, vertexColors: shaded,
    })
    const mesh = new T.Mesh(geo, material)
    scene.add(mesh)
    return mesh
  }

  // A tapered opening between ribs. The centre is broad enough to survive
  // the first roughness levels, but the edges fade into a thin membrane.
  function opening(points, width, tint, energy, radius=13) {
    const curve = new T.CatmullRomCurve3(points.map(p=>V(...p)))
    const position=[], rgb=[], indices=[]
    const across=[-1.7,-1,-.68,-.27,.13,.56,1,1.7]
    const gain=[.004,.046,.43,.95,1,.74,.065,.004]
    const stride=across.length
    for (let i=0; i<=56; i++) {
      const t=i/56, normal=curve.getPoint(t).normalize()
      const side=curve.getTangent(t).cross(normal).normalize()
      const taper=sin(PI*t)**.57 * (1+.1*sin(11*t)+.05*sin(22*t))
      const power=(.66+.34*sin(PI*t))*(.91+.09*cos(15*t))
      for (let j=0;j<stride;j++) {
        const v=normal.clone().addScaledVector(side, width*taper*across[j]).normalize()
        position.push(...v.multiplyScalar(radius).toArray())
        const c=gain[j]*power
        rgb.push(c,c,c)
        const k=i*stride+j
        if (i&&j) indices.push(k-stride-1,k-stride,k, k-stride-1,k,k-1)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(position,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    geo.setIndex(indices)
    add(geo,tint,energy,true)
  }

  // Dark inner floor, dim, layered reflections from the lower folds.
  const floor=add(new T.SphereGeometry(1,48,24),0x632132,.41)
  floor.scale.set(32,8,32)
  floor.position.y=-17
  for (const sign of [-1,1]) {
    opening([[3*sign,-9,6],[11*sign,-7,4],[12*sign,-5,-4],[6*sign,-7,-13]],.103,0xbe405a,.52,8)
    opening([[3*sign,-8,4],[10*sign,-7,1],[9*sign,-7,-9]],.025,0xff8657,.79,8)
    opening([[7*sign,-6,10],[14*sign,2,7],[15*sign,7,-1],[8*sign,10,-15]],.18,0x845892,.48,22)
  }
  // Cold shafts in the crown and left anterior arch. The violet secondary
  // opening returns a thinner edge on the far side as the creature turns.
  opening([[-12,8,-11],[-11,14,-3],[-5,16,2],[3,14,3],[10,10,1],[13,5,-5]],.081,0xe3efff,7.5)
  opening([[-7,10,-10],[-2,15,-5],[5,16,-3],[11,9,-6]],.035,0xa6c9ff,4.3)
  opening([[-14,-1,5],[-13,6,7],[-9,10,10],[-3,9,13],[3,5,14]],.083,0xf3f6ff,8.2)
  opening([[-13,0,8],[-10,4,11],[-6,6,14],[-2,5,15]],.031,0x93caff,5.1)
  opening([[5,7,12],[11,4,9],[13,-2,5],[11,-5,1]],.047,0xc5bfff,3.7)
  opening([[-6,1,-12],[-2,6,-12],[4,6,-15],[11,4,-11]],.061,0xffac87,1.8)

  // Amber light passes through the membrane, interrupted by a few veins.
  // These are elongated volumes with a narrow attachment at the crown.
  function pod(x,y,z,scale,roll) {
    const geo=new T.SphereGeometry(1,64,40)
    const pos=geo.attributes.position, rgb=[]
    for (let i=0;i<pos.count;i++) {
      const u=pos.getX(i), h=pos.getY(i), v=pos.getZ(i)
      const belly=1-.2*h
      pos.setXYZ(i,2.75*u*belly+.22*h*h,5.1*h,2.25*v*belly+.29*h)
      const a=Math.atan2(v,u)
      const vein=(.5+.5*sin(7*a+3*h+.45*cos(6*h)))**17
      const light=(1-.73*vein)*(.18+.82*(1-h*h))*(.91+.09*sin(4*a+2*h))
      rgb.push(3.65*light,1.27*light**1.4,.24*light**2)
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    const egg=add(geo,0xffffff,1,true)
    egg.position.set(x,y-12,z)
    egg.rotation.z=roll
    egg.scale.setScalar(scale)
  }
  pod(-13.3,10.1,-8.3,1.04,.15)
  pod(13.4,12.7,-9.2,1.13,-.14)
  pod(14.1,4.4,-5.1,.54,.18)
  pod(-14.38,19.94,-11.5,.61,-.21)
  pod(-22.47,13.16,-14.21,.88,.25)
  pod(22.66,16.28,-15.3,.76,-.37)

  // Small beads of reflected light scatter along the edge of each aperture.
  for (const [x,y,z,r] of [[-9,4,6,.47],[-8,3,6,.24],[-4,3,10,.34],
    [1,4,11,.42],[2,3,11,.2],[9,1,8,.31],[8,0,8,.18],[-5,9,-1,.29],[6,9,1,.43]]) {
    add(new T.SphereGeometry(r,16,10),0xe7fcff,11).position.set(x,y,z)
  }
  const renderer=new T.WebGLRenderer({powerPreference:'high-performance'})
  const gl=renderer.getContext()
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('无法生成 HDR 反射贴图')
  const gen=new T.PMREMGenerator(renderer)
  const env=gen.fromScene(scene,.008,.2,60)
  const {width,height}=env
  if (width!==768 || height!==1024 || env.texture.type!==T.HalfFloatType) {
    throw Error('Three PMREM 输出规格已变化')
  }
  renderer.setRenderTarget(env)
  const pixels=new Float32Array(width*height*4)
  gl.readPixels(0,0,width,height,gl.RGBA,gl.FLOAT,pixels)
  if (gl.getError()!==gl.NO_ERROR || !pixels.some(value=>value>1)) {
    throw Error('未读到线性 HDR 数据')
  }
  const half=Uint16Array.from(pixels,T.DataUtils.toHalfFloat)
  renderer.setRenderTarget(null)
  env.dispose()
  gen.dispose()
  scene.traverse(node=>{node.geometry?.dispose();node.material?.dispose()})
  renderer.dispose()
  const reader=new FileReader()
  return new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(new Blob([half]))
  })
}

const output=new URL('../../../assets/ui/lobby-optics/',import.meta.url)
const threeSource=await readFile(new URL('../../../node_modules/three/build/three.module.js',import.meta.url),'utf8')
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  const page=await browser.newPage({offline:true})
  const hdr=await page.evaluate(bakeHive,threeSource)
  const probe=gzipSync(Buffer.from(hdr,'base64'),{level:9})
  await mkdir(output,{recursive:true})
  await writeFile(new URL('hive-cubeuv.bin',output),probe)
  console.log('Hive CubeUV',probe.length,'bytes')
} finally {
  await browser.close()
}
