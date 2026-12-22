// World units, Y up, forward +Z. Plate Y is its base. Fixtures are baked
// into one indexed shell and an optional light mesh per moving assembly.
import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RepeatWrapping, Vector3
} from 'three'
import { attachBattleWeatherCoat } from '../weather-coat.mjs'

export const sides = [-1, 1]
export const TAU = Math.PI * 2
export const paints = {
  void: 0x111823, rubber: 0x202936, iron: 0x354154, steel: 0x596878,
  edge: 0x95a1a8, ivory: 0xc6c2b7, pale: 0xf3ecdb, brass: 0xb48146,
  glass: 0x163451, yellow: 0xe39e3e, lamp: 0xffbe45, spark: 0xfff1b4,
  hot: 0xff6c21, ice: 0x8cecff
}
const emitters = new Set(['lamp', 'spark', 'hot', 'ice', 'light', 'white'])
const colorProfiles = [
  {team: 0x265fb8, dark: 0x16488e, trim: 0x358ffe, light: 0x42cfff, white: 0xc3f7ff},
  {team: 0xb93222, dark: 0x8b221f, trim: 0xff6736, light: 0xff7652, white: 0xffd4a6}
]

// A single tiled wear mask. Mipmaps keep scraped edges quiet when zoomed out.
function rolledSteel() {
  const n = 128, pixels = new Uint8Array(n*n*4)
  let seed = 7721
  const next = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  function mark(x, y, v) {
    const offset = ((y & 127) * n + (x & 127))*4
    pixels.fill(v, offset, offset+3)
    pixels[offset+3] = 255
  }
  for (let y = 0; y < n; y++) {
    const streak = 8*next()
    for (let x = 0; x < n; x++) mark(x, y, 176+streak+71*next())
  }
  for (let i = 0; i < 175; i++) {
    const x = next()*n, y = next()*n, slope = next()*1.7-.85, len = 2 + next()**4*21
    for (let k = 0; k < len; k++) {
      mark(x+k, y+k*slope, 72+next()*95)
      mark(x+k, y+k*slope+1, 255)
    }
  }
  const texture = new DataTexture(pixels, n, n)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

export class Finishes {
  constructor() {
    this.shell = attachBattleWeatherCoat(new MeshStandardMaterial({
      vertexColors: true, metalness: .24, roughness: .61, envMapIntensity: .68, map: rolledSteel()
    }), {structure: true, snowWeight: .45, wetWeight: 1.0, groundDust: 0.0})
    this.lights = new MeshBasicMaterial({vertexColors: true, toneMapped: false})
  }
  dispose() {
    this.shell.map.dispose()
    this.shell.dispose()
    this.lights.dispose()
  }
}

class Facets {
  positions = []
  colors = []
  uv = []
  indices = []

  // Faces are convex and wound counterclockwise from outside the shape.
  face(color, vertices, shade = 1, lower = 1) {
    const offset = this.positions.length/3
    const [a,b,c] = vertices
    const normal = new Vector3().subVectors(b,a).cross(new Vector3().subVectors(c,a))
    const nx = Math.abs(normal.x), ny = Math.abs(normal.y), nz = Math.abs(normal.z)
    const top = ny > nx && ny > nz
    for (let i = 0; i < vertices.length; i++) {
      const {x,y,z} = vertices[i], light = shade * (i < 2 ? lower : 1)
      this.positions.push(x,y,z)
      this.colors.push(color.r*light, color.g*light, color.b*light)
      this.uv.push((!top && nx > nz ? z : x)/41, (top ? z : y)/41)
      if (i > 1) this.indices.push(offset, offset+i-1, offset+i)
    }
  }

  attach(parent, material, shadows) {
    if (!this.indices.length) return
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions,3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors,3))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv,2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const mesh = new Mesh(geometry, material)
    mesh.name = parent.name + (shadows ? '.alloy' : '.lights')
    mesh.castShadow = mesh.receiveShadow = shadows
    parent.add(mesh)
  }
}

function octagon(x,y,z,w,d,cut) {
  const a = w/2, b = d/2, k = Math.min(cut,a*.95,b*.95)
  const points = k > 0
    ? [[-a+k,b],[a-k,b],[a,b-k],[a,-b+k],[a-k,-b],[-a+k,-b],[-a,-b+k],[-a,b-k]]
    : [[-a,b],[a,b],[a,-b],[-a,-b]]
  return points.map(([u,v]) => new Vector3(x+u,y,z+v))
}

function basis(a,b) {
  const axis = new Vector3().subVectors(b,a).normalize()
  const across = new Vector3(0,1,0)
  if (Math.abs(axis.y) > .95) across.set(0,0,1)
  across.cross(axis).normalize()
  return [across, new Vector3().crossVectors(axis,across)]
}

export class Foundry {
  #shell = new Facets()
  #lights = new Facets()
  constructor(team) {
    this.colors = {...paints,...colorProfiles[team === 1 ? 1 : 0]}
  }

  face(paint, points, shade = 1, bottom = 1) {
    const hex = typeof paint === 'number' ? paint : this.colors[paint]
    if (hex === undefined) throw new Error('Unknown paint '+paint)
    const color = new Color(hex)
    if (emitters.has(paint)) this.#lights.face(color,points)
    else this.#shell.face(color,points,shade,bottom)
  }

  #loft(paint, lower, upper, shade = 1, occlusion = .54) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i+1)%lower.length
      this.face(paint,[lower[i],lower[j],upper[j],upper[i]],shade,occlusion)
    }
  }

  plate(paint,x,y,z,width,height,depth,cut=0,bevel=0,lean=0) {
    const b = Math.min(bevel,height*.85,width*.35,depth*.35)
    const lower = octagon(x,y,z,width,depth,cut)
    const top = octagon(x,y+height,z+lean,width-b*2,depth-b*2,cut*.78)
    this.face(paint,lower.slice().reverse(),.45)
    if (b) {
      const ridge = octagon(x,y+height-b,z+lean*(1-b/height),width,depth,cut)
      this.#loft(paint,lower,ridge)
      this.#loft(paint,ridge,top,1.39,.93)
    } else this.#loft(paint,lower,top)
    this.face(paint,top)
  }

  // Polygonal struts and tapered ducts share a local orthogonal basis.
  #prism(paint,start,end,shape,taper) {
    const a = new Vector3(...start), b = new Vector3(...end)
    const [u,v] = basis(a,b)
    const section = (p,s) => shape.map(([x,y]) =>
      p.clone().addScaledVector(u,x*s).addScaledVector(v,y*s))
    const low = section(a,1), high = section(b,taper)
    this.face(paint,low.slice().reverse(),.75)
    this.#loft(paint,low,high,1,.85)
    this.face(paint,high)
  }

  pipe(paint,start,end,radius,segments=8,taper=1) {
    const shape = Array.from({length:segments}, (_,i) => {
      const a = (i+.5)*TAU/segments
      return [radius*Math.cos(a),radius*Math.sin(a)]
    })
    this.#prism(paint,start,end,shape,taper)
  }

  drum(paint,x,y,z,radius,h,top=radius,segments=12) {
    this.pipe(paint,[x,y,z],[x,y+h,z],radius,segments,top/radius)
  }

  rail(paint,start,end,width,height=width) {
    const a = width/2, b = height/2
    this.#prism(paint,start,end,[[-a,-b],[a,-b],[a,b],[-a,b]],1)
  }

  grate(x,y,z,width,depth,count) {
    this.plate('void',x,y,z,width,.65,depth,.7)
    const pitch = depth/count
    for (let i=0;i<count;i++) {
      this.plate('steel',x,y+.62,z-depth/2+pitch*(i+.5),width*.88,.64,pitch*.46)
    }
  }

  chevron(x,y,z,size) {
    for (const s of sides) {
      this.rail('ivory',[x,y,z+size*.4],[x+s*size,y,z-size*.4],size*.28,.6)
    }
  }

  mast(x,y,z,height) {
    this.drum('iron',x,y,z,2.5,height*.26,1.6,8)
    this.drum('edge',x,y+height*.22,z,1,height*.78,.53,6)
    this.drum('void',x,y+height*.88,z,1.3,height*.1,1.25,6)
    this.drum('lamp',x,y+height*.96,z,1.1,1.55,.95,6)
  }

  build(name,finishes) {
    const part = new Group()
    part.name = name
    this.#shell.attach(part,finishes.shell,true)
    this.#lights.attach(part,finishes.lights,false)
    return part
  }
}
