import * as T from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn, abs, cameraViewMatrix, clamp, cos, dot, exp, float, fract, length, max, min,
  mix, normalize, positionGeometry, positionLocal, reflect, sin, smoothstep,
  transformNormalByViewMatrix, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {terrainLab} from '../../../../domain/shared.ts'

// Keep the upper service lights and the return elbows exposed. At a pitch
// of .70 the surface projects ~16 local units towards the near rim, leaving
// the jet and its impact on the open side of the jib.
const level = -13.6
const outlet = {x:74, y:-5.5, z:21.8}
const c = Math.cos(terrainLab.road.angle), s = Math.sin(terrainLab.road.angle)

// Follow the octagonal opening of the existing E08-03. The wall panels
// and pipes cut the water with their own geometry in the field depth pass.
function poolGeometry() {
  const g = new T.PlaneGeometry(52,62,52,62).rotateX(-Math.PI/2)
  const p = g.attributes.position
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), z=p.getZ(i)
    p.setXYZ(i,94+x*Math.min(1,(48-Math.abs(z))/26),level,10+z)
  }
  return g
}

function poolMaterial({time, rain, flash, flow, impact, noise, wind}) {
  const mat = new MeshStandardNodeMaterial({color:0x15313a, roughness:.23, metalness:.12})
  const center = vec2(94,10)
  const radial = p => p.sub(impact).mul(vec2(.81,1))
  const wavePhase = d => d.mul(2.03).sub(time.mul(6.9))
  const envelope = d => exp(d.mul(-.15)).mul(flow)
  const swellA = q => q.x.mul(.55).add(q.y.mul(.26)).sub(time.mul(1.9))
  const swellB = q => q.y.mul(.87).add(time.mul(1.55))
  mat.positionNode = Fn(() => {
    const q = positionGeometry.xz
    const d = length(radial(q))
    const swell = sin(swellA(q)).mul(.091).add(sin(swellB(q)).mul(.067))
    const lift = swell.add(sin(wavePhase(d)).mul(envelope(d)).mul(.32))
    return positionLocal.add(vec3(0,lift,0))
  })()

  const p = varying(positionGeometry.xz)
  // Two overlapping phases advect the ripples around the drain. A phase
  // has zero weight as its coordinates wrap, even when the game is paused.
  const field = Fn(() => {
    const q = p.sub(center)
    const r = radial(p)
    const d = max(.01,length(r))
    const velocity = vec2(q.y,q.x.negate()).mul(1.75).div(length(q).add(4))
      .add(r.div(d).mul(exp(d.mul(-.13))).mul(flow).mul(3.6))
    const phase = fract(time.mul(.28))
    const second = fract(phase.add(.5))
    const advect = (age, offset) => {
      const v = q.sub(velocity.mul(age.sub(.5)).mul(3.57)).add(offset)
      const bank = noise(v.mul(vec2(.22,.36)))
      const chop = noise(v.mul(vec2(.49,1.15)).add(bank).sub(time.mul(.28)))
      const spray = noise(v.mul(1.84).sub(wind).add(chop))
      return vec3(bank,chop,spray)
    }
    const f = mix(advect(phase,0),advect(second,67),abs(phase.mul(2).sub(1)))
    const eddy = vec2(f.x,f.y).sub(.5).mul(vec2(.41,.53))
    const capillary = vec2(f.z,noise(p.mul(2.6).sub(time.mul(1.68)))).sub(.5)
      .mul(rain.mul(.16).add(.068))
    const phaseD = wavePhase(d)
    const gradient = cos(phaseD).mul(2.03).sub(sin(phaseD).mul(.15)).mul(envelope(d)).mul(.32)
    const swell = vec2(.55,.26).mul(cos(swellA(p)).mul(.091))
      .add(vec2(0,.87).mul(cos(swellB(p)).mul(.067)))
    const slope = eddy.add(capillary).sub(swell).sub(r.div(d).mul(vec2(.81,1)).mul(gradient))

    // Scum collects against the casing and the four exposed return pipes.
    const edge = v => min(min(float(26).sub(abs(v.x)),float(31).sub(abs(v.y))),
      float(48).sub(abs(v.x)).sub(abs(v.y)).mul(.707))
    let shore = edge(q)
    for (const [x,z,radius] of [[86,-12,2.02],[94.25,-13.6,2.62],[103.5,-13.08,2.43],[110.5,-10.9,1.38]]) {
      shore = min(shore,length(p.sub(vec2(x,z))).sub(radius))
    }
    const patches = f.y.mul(.4).add(f.z.mul(.36)).add(f.x.mul(.24))
    const froth = smoothstep(.38,.74,patches)
    const margin = smoothstep(.28,3.8,shore.add(f.x.mul(1.54)).sub(.83)).oneMinus()
    const plume = smoothstep(1,6.9,d.add(f.y.mul(2.42))).oneMinus().mul(flow)
    const foam = clamp(margin.mul(froth).mul(.74).add(plume.mul(froth.add(.32)))
      .add(smoothstep(.76,.91,patches).mul(.35)),0,1)
    return vec4(slope,foam,f.x)
  })().toVar()
  mat.normalNode = Fn(() => {
    const world = normalize(vec3(field.x.mul(c).sub(field.y.mul(s)),1,field.x.mul(s).add(field.y.mul(c))))
    return transformNormalByViewMatrix(world,cameraViewMatrix)
  })()
  mat.roughnessNode = field.z.mul(.45).add(.215)
  mat.emissiveNode = Fn(() => {
    // Intersect a reflected ray with the height of the opening and the
    // original amber wall lamps. The pavement mirror is at a different Y.
    const normal = normalize(vec3(field.x,1,field.y))
    const view = normalize(vec3(-s,-Math.tan(.7),-c))
    const ray = reflect(view,normal)
    const step = ray.xz.div(max(.08,ray.y))
    const rim = abs(p.add(step.mul(-level)).sub(center))
    const sky = smoothstep(18,27,rim.x).oneMinus().mul(smoothstep(24,32,rim.y).oneMinus())
      .mul(smoothstep(40,49,rim.x.add(rim.y)).oneMinus())
    const shimmer = sky.mul(field.w.mul(.56).add(.44)).mul(smoothstep(.23,.8,ray.y))
    const lamp = p.add(step.mul(-8.43-level))
    let amber = float(0)
    for (const [x,z] of [[69.94,10],[73.87,-15.13],[85.5,-19.06]]) {
      const delta = lamp.sub(vec2(x,z)).mul(vec2(.43,.51))
      amber = amber.add(exp(dot(delta,delta).negate()))
    }
    const haze = vec3(.038,.083,.1).add(flash.mul(.46))
    const wash = vec3(.16,.26,.265).mul(field.z).mul(flash.add(1))
    return vec3(.003,.012,.014).add(haze.mul(shimmer)).add(wash)
      .add(vec3(.72,.136,.026).mul(amber))
  })()
  return mat
}

// Damp metal below the top belt. Keep the joints, ribs and projecting
// wall lights in front of each run of discoloured sheet steel.
function seepage({noise,time,rain,flash}) {
  const faces=[]
  for (const [west,count,span,start] of [[true,3,44,-12],[false,2,34,77]]) {
    for (let i=0;i<count;i++) {
      const middle=start+(i+.5)*span/count
      const face = new T.PlaneGeometry(span/count-2.7,6.43)
      if (west) face.rotateY(Math.PI/2).translate(68.715,-9.63,middle)
      else face.translate(middle,-9.63,-20.285)
      faces.push(face)
    }
  }
  const mat = new MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  mat.colorNode = Fn(() => {
    const p=positionLocal
    const along=p.x.add(p.z)
    const streak=noise(vec2(along.mul(.91),p.y.mul(.14)))
    const drip=noise(vec2(along.mul(3.5),p.y.mul(.47).add(time.mul(1.06))))
    const thread=smoothstep(.56,.84,streak.mul(.52).add(drip.mul(.48)))
    const wet=rain.mul(.7).add(.3)
    const border=smoothstep(0,.12,min(uv().y,uv().y.oneMinus()))
    const mask=border.mul(streak.mul(.42).add(thread.mul(wet).mul(.49)))
    const spec=vec3(.19,.31,.34).mul(thread.mul(wet)).mul(flash.add(.6))
    return vec4(vec3(.004,.009,.012).add(spec),mask)
  })()
  const mesh = new T.Mesh(mergeGeometries(faces),mat)
  for (const face of faces) face.dispose()
  return mesh
}

function drainPipe() {
  const parts=[]
  function paint(g,color) {
    const tint=new T.Color(color)
    const data=new Float32Array(g.attributes.position.count*3)
    for (let i=0;i<data.length;i+=3) tint.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    parts.push(g)
  }
  function sleeve(x0,x1,r,color,open=false,y=outlet.y,z=outlet.z) {
    const g=new T.CylinderGeometry(r,r,x1-x0,open ? 20 : 12,1,open)
    paint(g.rotateZ(-Math.PI/2).translate((x0+x1)/2,y,z),color)
  }
  sleeve(68.3,69.68,2.03,0x394149)
  sleeve(69.67,73.93,1.46,0x8c482c,true)
  sleeve(70.6,71.12,1.68,0x665142,true)
  sleeve(73.4,74,1.66,0x8d9996,true)
  paint(new T.TorusGeometry(1.52,.145,6,20).rotateY(Math.PI/2)
    .translate(outlet.x,outlet.y,outlet.z),0xadbaba)
  sleeve(73.1,73.32,1.45,0x0a171b)
  for (let i=0;i<8;i++) {
    const a=i*Math.PI/4
    sleeve(69.63,69.95,.17,0x9ca199,false,outlet.y+1.76*Math.cos(a),outlet.z+1.76*Math.sin(a))
  }
  const geometry=mergeGeometries(parts)
  for (const part of parts) part.dispose()
  const mat=new MeshStandardNodeMaterial({vertexColors:true,roughness:.32,metalness:.61,side:T.DoubleSide})
  const mesh=new T.Mesh(geometry,mat)
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}

// Both the stream cross-section and the splash skirt follow the same
// ballistic landing point that drives the wavefront on the pool.
function discharge({time,flow,impact,noise,flash}) {
  const sides=24, rows=19, start=outlet.x-.78
  const g=new T.BufferGeometry(), coords=[], indices=[]
  const pos=new T.BufferAttribute(new Float32Array((rows+3)*sides*3),3)
  pos.setUsage(T.DynamicDrawUsage)
  for (let j=0;j<rows+3;j++) for (let i=0;i<sides;i++) {
    coords.push(Math.cos(2*Math.PI*i/sides),j<rows ? j/(rows-1) : 1+(j-rows)*.5)
    if (j===0 || j===rows) continue
    const a=j*sides+i, b=j*sides+(i+1)%sides
    indices.push(a-sides,b-sides,b,a-sides,b,a)
  }
  g.setAttribute('position',pos)
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  g.setIndex(indices)
  g.boundingSphere=new T.Sphere(new T.Vector3(79,-10,outlet.z),14)
  const mat=new MeshStandardNodeMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,roughness:.22,metalness:.14,
  })
  const turbulence = noise(uv().mul(vec2(2.4,6.3)).sub(vec2(0,time.mul(9.8))))
  const air = smoothstep(.38,.82,turbulence).mul(.63).add(smoothstep(.66,1.18,uv().y).mul(.39))
  mat.colorNode = vec4(mix(vec3(.032,.084,.086),vec3(.38,.56,.57),air),1)
  mat.emissiveNode = vec3(.09,.168,.18).mul(air).mul(flash.add(.62))
  mat.opacityNode = air.mul(.49).add(.36).mul(smoothstep(1.4,2,uv().y).oneMinus())
  const mesh = new T.Mesh(g,mat)
  function update(t) {
    const strength=flow.value
    const span=impact.value.x-start
    const fall=level-outlet.y
    for (let i=0;i<sides;i++) {
      const a=i*2*Math.PI/sides, x=Math.cos(a), z=Math.sin(a)
      for (let j=0;j<rows;j++) {
        const u=j/(rows-1)*1.065
        const slope=2*u*fall/span
        const norm=1/Math.sqrt(1+slope*slope)
        const r=(.36+.84*strength)*Math.sqrt(norm)*(1+.13*Math.sin(4*a+u*15-t*18))
        pos.setXYZ(j*sides+i,start+span*u-slope*norm*r*x,outlet.y+fall*u*u+norm*r*x,outlet.z+z*r)
      }
      const crest=1+.3*Math.cos(7*a-t*4.4)+.44*Math.sin(a*5+t*7.9)
      for (let j=0;j<3;j++) {
        const r=(.42+.51*strength)*(1.05+j*.94)*(.83+.22*crest)
        const h=j===0 ? -.38 : j===1 ? .23+.31*crest : crest*strength*2.12
        pos.setXYZ((rows+j)*sides+i,impact.value.x+x*r*1.25,level+h,outlet.z+z*r)
      }
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
  }
  return {mesh,update}
}

export function buildPumpWell(surface) {
  const root=new T.Group()
  root.name='night-shift.pump-well'
  const drift=surface.filmDrift
  const u={
    time:uniform(0),rain:uniform(0),flash:uniform(0),flow:uniform(0),
    impact:uniform(new T.Vector2(80,outlet.z)),
    wind:vec2(drift.x.mul(c).add(drift.y.mul(s)),drift.y.mul(c).sub(drift.x.mul(s))),
    noise:p=>surface.noiseMap.sample(p.div(256)).level(0).r,
  }
  const pool=new T.Mesh(poolGeometry(),poolMaterial(u))
  pool.receiveShadow=true
  const stain=seepage(u),pipe=drainPipe(),jet=discharge(u)
  root.add(pool,stain,pipe,jet.mesh)
  function update(time,rain,flash,details) {
    u.time.value=time
    u.rain.value=T.MathUtils.clamp(rain,0,1)
    u.flash.value=flash
    pipe.visible=jet.mesh.visible=details
    u.flow.value=details ? .27+.73*u.rain.value : 0
    u.impact.value.x=outlet.x+4.2+4.8*u.flow.value
    if (details) jet.update(time)
  }
  update(0,0,0,true)
  return {
    root,update,
    dispose() {
      root.removeFromParent()
      for (const mesh of root.children) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      root.clear()
    },
  }
}
