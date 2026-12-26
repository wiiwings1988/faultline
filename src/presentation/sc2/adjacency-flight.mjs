// 04A upgraded round. The standard pod trajectory drives the tip of one
// rigid dart, from the active launcher cell to the visible armour surface.
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh,
} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, varying, positionLocal, normalView, vertexColor,
  float, vec3, abs, pow, max, min, dot, normalize, If, Discard, select,
} from 'three/tsl'

// Local +Z points forward. The light ogive follows the four-cell rack;
// a brass band and dark stabilisers distinguish nose from tail at 1x.
// Share geometry across shots, including before any legacy VFX pack loads.
export function adjacencyDart(){
  const positions=[],colors=[],indices=[]
  const steel=0x576271, graphite=0x202935, enamel=0xd5d9d3, brass=0xdf8936
  function face(points,paint){
    const base=positions.length/3,c=new Color(paint)
    for(const p of points){positions.push(...p);colors.push(c.r,c.g,c.b)}
    for(let i=2;i<points.length;i++)indices.push(base,base+i-1,base+i)
  }
  function section(rows){
    let last
    for(const [z,r,paint] of rows){
      const row=Array.from({length:10},(_,i)=>{
        const a=i*Math.PI/5
        return [r*Math.cos(a),r*Math.sin(a),z]
      })
      if(last)for(let i=0;i<10;i++){
        const j=(i+1)%10
        face([last[i],last[j],row[j],row[i]],paint)
      }
      last=row
    }
  }
  section([[-11,1.4],[-10,1.95,steel],[-9,1.74,graphite],[-8.4,2.21,steel],
    [-5.9,2.21,graphite],[-5.9,2.38,steel],[-1.8,2.38,enamel],
    [-.45,2.38,graphite],[2.8,2.38,brass],[3.3,2.28,graphite],
    [6.4,2.28,enamel],[8.5,1.8,enamel],[10.6,.75,steel],[11,0,steel]])
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.35
    const fin=t=>[[1.8,-10],[3.65,-10.6],[3.65,-8.2],[2.05,-4.7]].map(([r,z])=>
      [r*Math.cos(a)-t*Math.sin(a),r*Math.sin(a)+t*Math.cos(a),z])
    const front=fin(.28),back=fin(-.28)
    face(front,steel)
    face(back.slice().reverse(),steel)
    for(let k=0;k<4;k++){
      const j=(k+1)%4
      face([front[k],front[j],back[j],back[k]],k===1?brass:graphite)
    }
  }
  // The short non-additive jet travels with the nozzle in the same draw.
  section([[-21,0],[-15,.86,0xb04f21],[-11,1.38,0xffad40]])
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('color',new Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  // Move the tip to z=0. The nozzle and jet end are now at -22 and -32.
  g.translate(0,0,-11)
  g.computeVertexNormals()
  return g
}

// Reuse the TSL graph across a salvo. Each draw reads the length exposed
// by its own launcher, even when the two cells fire on different ticks.
function buildDartColor() {
  const exposedU = uniform(0).onObjectUpdate(({material}) => material.uniforms.exposed.value)
  const behindTip = varying(positionLocal.z.negate(), 'vDartBehind')
  const n = normalize(normalView)
  const key = max(0.0, dot(n, normalize(vec3(-0.35, 0.83, 0.47))))
  const edge = pow(max(0.0, float(1.0).sub(abs(n.z))), 3.0)
  const tint = varying(vertexColor().rgb.mul(float(0.46).add(key.mul(0.42))).add(vec3(0.052).mul(edge)), 'vDartTint')

  return Fn(() => {
    If(behindTip.greaterThan(exposedU), () => { Discard() })
    const c = select(behindTip.greaterThan(22.0), vec3(0.80, 0.26, 0.035), tint)
    return min(c, vec3(0.82))
  })()
}

const dartColor = buildDartColor()

function buildDartMaterial() {
  const mat = new MeshBasicNodeMaterial({
    side: DoubleSide,
    toneMapped: false,
  })
  mat.uniforms = {exposed: {value: 0}}
  mat.colorNode = dartColor
  return mat
}

export class AdjacencyFlight extends Mesh {
  constructor(dart){
    super(dart,buildDartMaterial())
    this.name='04A.Dart'
    this.raycast=()=>{}
  }

  eject(u,distance){
    // Mask only the portion still inside the cell. At point-blank range
    // clear the mask before the descending tip can return near the rack.
    this.material.uniforms.exposed.value=Math.max(distance,32*MathUtils.smoothstep(u,.4,.7))
  }
}
