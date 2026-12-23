import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, attribute, varying, positionLocal, uv,
  modelViewMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4,
  mix, smoothstep, abs, sin as tslSin, cos as tslCos, pow as tslPow, max, length,
} from 'three/tsl'

// All coordinates are local to one deployment pad, with a nominal height of 25.
// Evaluate directly from the transition phase; interruption leaves no live emitters.
const { PI, sin, cos, pow, sqrt } = Math
const TAU = 2 * PI
const fade = (a, b, x) => T.MathUtils.smoothstep(x, a, b)
const pulse = (p, a, b, c, d) => fade(a, b, p) * (1 - fade(c, d, p))
function hash(i) {
  const n = sin(i * 37.229 + .762) * 43758.5453
  return n - Math.floor(n)
}
function mesh(root, geometry, material) {
  const m = new T.Mesh(geometry, material)
  root.add(m)
  return m
}
function luminous(color, opacity = 1) {
  return new T.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, toneMapped: false,
    blending: T.AdditiveBlending, side: T.DoubleSide, forceSinglePass: true,
  })
}

// One small, soft density field for both pairs of exhaust valves.
function condensate() {
  const size = 128, data = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let f = 0
    for (let k = 32; k >= 2; k /= 2) {
      const a = Math.floor(x / k), b = Math.floor(y / k)
      const u = fade(0, 1, x / k - a), v = fade(0, 1, y / k - b)
      const id = a + b * 71 + k * 159
      f += sqrt(k) * ((hash(id) * (1-u) + hash(id+1) * u) * (1-v) +
        (hash(id+71) * (1-u) + hash(id+72) * u) * v)
    }
    const r = Math.hypot(x - 64, y - 64) / 64
    data[y*size+x] = 255 * fade(.15, .82, f / 16) * (1 - fade(.04, 1, r))
  }
  const steamMask = new T.DataTexture(data, size, size, T.RedFormat)
  steamMask.minFilter = steamMask.magFilter = T.LinearFilter
  steamMask.needsUpdate = true
  return steamMask
}

// Batched view-facing sprites, positioned and depth-tested in the slot's 3D space.
function particles(root, count, steam = false) {
  const quad = new T.PlaneGeometry(1, 1)
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute('position', quad.attributes.position)
  const attr = (name, n) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(n * count), n)
    a.setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name, a)
    return a
  }
  const p = attr('centerPt', 3), s = attr('scaleRot', 3), c = attr('tint', 4)
  const cloudTex = steam ? texture(condensate()) : null
  const aCenter = attribute('centerPt', 'vec3')
  const aScaleRot = attribute('scaleRot', 'vec3')
  const aTint = attribute('tint', 'vec4')
  const vTint = varying(aTint, 'vEntTint')
  const vQ = varying(positionLocal.xy.mul(2.0), 'vEntQ')

  const mat = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    blending: steam ? T.NormalBlending : T.AdditiveBlending,
  })
  mat.vertexNode = Fn(() => {
    const sn = tslSin(aScaleRot.z), cs = tslCos(aScaleRot.z)
    const scaled = positionLocal.xy.mul(aScaleRot.xy)
    const rot = vec2(cs.mul(scaled.x).sub(sn.mul(scaled.y)), sn.mul(scaled.x).add(cs.mul(scaled.y)))
    const viewScale = length(modelViewMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz)
    const mv = modelViewMatrix.mul(vec4(aCenter, 1.0))
    return cameraProjectionMatrix.mul(vec4(mv.xy.add(rot.mul(viewScale)), mv.z, mv.w))
  })()
  if (steam) {
    mat.colorNode = vTint.rgb.mul(float(1.0).add(vQ.y.mul(0.29)))
    mat.opacityNode = vTint.a.mul(cloudTex.sample(vQ.mul(0.5).add(0.5)).r)
  } else {
    const a = max(0.0, float(1.0).sub(length(vQ)))
    mat.colorNode = mix(vTint.rgb, vec3(1.0), tslPow(a, 5.0))
    mat.opacityNode = vTint.a.mul(a).mul(a)
  }
  const m = mesh(root, geo, mat)
  m.frustumCulled = false
  m.renderOrder = steam ? 10 : 12
  let n = 0
  return {
    add(x, y, z, w, h, angle, rgb, alpha) {
      if (alpha < .001 || y < 0 || n >= count) return
      p.setXYZ(n, x, y, z)
      s.setXYZ(n, w, h, angle)
      c.setXYZW(n++, rgb[0], rgb[1], rgb[2], alpha)
    },
    flush() {
      geo.instanceCount = n
      m.visible = n > 0
      p.needsUpdate = s.needsUpdate = c.needsUpdate = true
      n = 0
    },
  }
}

function hydraulics(root, seed) {
  const clouds = particles(root, 64, true), sparks = particles(root, 52)
  const metal = new T.MeshStandardMaterial({ color: 0x605b54, metalness: .68, roughness: .38 })
  const socket = new T.MeshStandardMaterial({ color: 0x15191d, roughness: .76 })
  const brass = new T.MeshStandardMaterial({ color: 0xca8733, metalness: .51 })
  const pilot = luminous(0xff9c33)
  const valves = [-1, 1].map(sign => {
    const mount = new T.Group()
    root.add(mount)
    mount.position.set(8.1 * sign, 0, 3.1)
    mount.rotation.z = -sign * .55
    for (const [r, h, y, mat] of [[1.09, .54, -.09, socket], [.84, .7, .41, metal],
      [.88, .13, .53, brass], [.93, .24, .83, metal], [.66, .035, .96, socket],
      [.86, .08, .66, pilot]]) {
      mesh(mount, new T.CylinderGeometry(r, r, h, 12), mat).position.y = y
    }
    return mount
  })
  const white = [.73, .86, 1], steel = [.46, .59, .72], hot = [1, .38, .043]
  return (p,t) => {
    const open = pulse(p,.01,.12,.79,.95)
    pilot.opacity = .54 + .28 * cos(t*37)
    for (const mount of valves) mount.position.y = -1.62 * (1-open)
    for (let n=0; n<64; n++) {
      const j=n+seed, d=n%2 ? -1 : 1
      const brake=n>=42
      const age = p - (brake ? .665 : .081) - hash(j)* (brake ? .082 : .265)
      const u = age / (brake ? .24 : .41)
      if (u<=0 || u>=1) continue
      const reach=(brake ? 3.2 : 6.2) * (1 - (1-u)**2)
      const x = d*(8.58 + reach*.64 + u*sin(j*3.27+t*3)*1.18)
      const y = .8 + reach*(.69+.32*hash(j+3)) + u*u*2.2
      const r = 1.15+u*(4.3+hash(j*3)*3)
      clouds.add(x,y,3.1+u*sin(j)*2.9,r,r*1.42,d*(-.56+.38*u)+cos(j)*u,
        n%4 ? white : steel, pulse(u,0,.11,.23,1) * .43)
    }
    for (let n=0; n<48; n++) {
      const j=n+seed, d=n%2 ? -1 : 1
      const u = (p-.69-.066*hash(j))/.24
      if (u<=0 || u>=1) continue
      const vx = d * (1.5+hash(j+53)*4.8), vy=4+hash(j+23)*9
      sparks.add(d*7.45+vx*u, .55+vy*u-10*u*u, 4+sin(j)*3.2*u, 1.08, .2,
        Math.atan2(vy-20*u,vx),hot,1-fade(.4,1,u))
    }
    clouds.flush(); sparks.flush()
  }
}

// The shell is divided along eight meridians. Each membrane and all of its
// veins share a single hinge at the base and open away from the creature.
function carapace() {
  const cut = PI / 8
  function surface(u, v, raise=0) {
    const bell = pow(Math.max(.001,sin(PI*u)),.56)
    const r = (1-u)*3.25 + 7.64*bell + .46*(1-v*v)*bell + raise
    const angle = v*cut*1.012 + .05*sin(TAU*u)
    return new T.Vector3(r*sin(angle),25.8*u,r*cos(angle)-3.25)
  }
  const membrane = new T.BufferGeometry()
  const verts=[],colors=[],indices=[]
  const dark=new T.Color(0x491229), red=new T.Color(0xc44232), color=new T.Color()
  for(let i=0;i<=36;i++) for(let k=0;k<=16;k++){
    const u=i/36,v=k/8-1
    verts.push(...surface(u,v).toArray())
    const ridge=pow(.5+.5*cos(44*u-4*v*v),3)
    color.copy(dark).lerp(red,.13+.38*ridge+.21*Math.abs(v)+.11*hash(i*17+k))
    colors.push(color.r,color.g,color.b)
    if(i && k){
      const a=i*17+k
      indices.push(a-18,a-17,a,a-18,a,a-1)
    }
  }
  membrane.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  membrane.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  membrane.setIndex(indices);membrane.computeVertexNormals()

  // Merged tapered tubes form the main load-bearing rib and finer capillaries.
  const bones=new T.BufferGeometry(), points=[], faces=[], shades=[]
  function vein(curve,steps,radius,hex) {
    const n=6, start=points.length/3
    color.setHex(hex)
    for(let i=0;i<=steps;i++){
      const u=i/steps, p=curve(u)
      const axis=curve(Math.min(1,u+.003)).sub(curve(Math.max(0,u-.003))).normalize()
      const cross=new T.Vector3(0,0,1).cross(axis).normalize()
      const normal=axis.clone().cross(cross)
      const width=radius*(.065+.935*pow(Math.max(0,sin(PI*u)),.52))
      for(let k=0;k<n;k++){
        const a=k/n*TAU
        points.push(...p.clone().addScaledVector(cross,cos(a)*width).addScaledVector(normal,sin(a)*width).toArray())
        shades.push(color.r,color.g,color.b)
        if(i){
          const a=start+i*n+k,b=start+i*n+(k+1)%n
          faces.push(a-n,b-n,a,a,b-n,b)
        }
      }
    }
  }
  vein(u=>surface(u,0,.10),36,.39,0x682035)
  vein(u=>surface(u,-.98,.04),36,.19,0xb45b3d)
  for(let k=0;k<6;k++)for(const d of [-1,1]){
    vein(u=>surface(.052+.136*k+u*.102+d*.012*sin(u*PI),d*.95*u,.067),
      10,.136, k%2 ? 0x992d2d : 0xd86539)
  }
  bones.setAttribute('position',new T.Float32BufferAttribute(points,3))
  bones.setAttribute('color',new T.Float32BufferAttribute(shades,3))
  bones.setIndex(faces);bones.computeVertexNormals()
  return {membrane,bones}
}
function hatch(root,seed){
  const {membrane,bones}=carapace()
  const skin=new T.MeshStandardMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,
    roughness:.33,metalness:.075,depthWrite:false,emissive:0x5d080c,forceSinglePass:true})
  const rib=new T.MeshStandardMaterial({vertexColors:true,roughness:.37,emissive:0x35131a})
  const petals=Array.from({length:8},(_,n)=>{
    const pivot=new T.Group(), blade=new T.Group()
    pivot.rotation.y=(n+.5)*TAU/8
    root.add(pivot);pivot.add(blade)
    mesh(blade,membrane,skin).renderOrder=3
    mesh(blade,bones,rib)
    return blade
  })
  const cells=particles(root,80)
  const gold=[1,.53,.052], pollen=[.61,.91,.08], crimson=[1,.085,.022]
  return (p,t)=>{
    const mature=fade(.005,.286,p), swell=sin(PI*mature)
    skin.opacity=.81-.34*fade(.33,.78,p)
    skin.emissiveIntensity=.46+.65*fade(.2,.32,p)+.2*sin(23*t)
    for(let n=0;n<8;n++){
      const b=petals[n],lag=Math.min(n,7-n)*.047+.016*hash(n+seed)
      const open=fade(.27+lag,.605+lag,p)
      const sink=fade(.465+lag,.831+lag,p)
      b.visible=mature>.003&&sink<.999
      if(!b.visible)continue
      b.position.set(0,-5.1*sink,3.25+1.62*open)
      b.rotation.x=.69*open+.042*sin(9*open)*open
      b.rotation.y=(n<4?1:-1)*.18*open
      const breadth=(.31+.69*mature+.18*swell)*(1-.91*sink)
      b.scale.set(breadth,(.012+.988*mature)*(1-.47*open)*(1-.94*sink),breadth)
    }
    for(let n=0;n<80;n++){
      const j=n+seed,a=n*2.39996
      const u=(p-.265-.198*hash(j))/.51
      if(u<=0||u>=1)continue
      const r=3.1+5.7*hash(j+8)+u*4.6
      const y=3.6+17*hash(j+28)+u*10.7-8*u*u
      const size=.17+.5*hash(j+69),alpha=pulse(u,0,.13,.43,1)
      const x=r*cos(a+.56*u),z=r*sin(a+.56*u)
      cells.add(x,y,z,size,size*1.25,a,n%5===0?pollen:n%3===0?gold:crimson,alpha*.89)
    }
    cells.flush()
  }
}

// Arc segments are horizontal metal-inlay patterns in world space. Gaps between
// the measures remain visible even when the two counter-rotating rings coincide.
function glyphRing(parent,r,color,steps,wide) {
  const geo=new T.BufferGeometry(),pos=[],idx=[]
  const pitch=TAU/steps
  function strip(inner,outer,start,end,n){
    const base=pos.length/3
    for(let k=0;k<=n;k++){
      const ang=start+(end-start)*k/n
      for(const d of [inner,outer])pos.push(d*sin(ang),0,d*cos(ang))
      const j=base+2*k
      if(k)idx.push(j-2,j-1,j,j,j-1,j+1)
    }
  }
  for(let i=0;i<steps;i++){
    const a=i*pitch
    strip(r-wide*.25,r+wide*.25,a+.06*pitch,a+.88*pitch,9)
    strip(r-wide*2,r-wide*1.75,a+.18*pitch,a+.81*pitch,7)
    strip(r-wide*2.8,r+wide*1.25,a-.018*pitch,a+.018*pitch,1)
    if(i%2===0)strip(r+wide*.74,r+wide*1.37,a+.22*pitch,a+.54*pitch,5)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setIndex(idx)
  const m=mesh(parent,geo,luminous(color))
  m.renderOrder=7
  return m
}

function warp(root,seed){
  const phaseU=uniform(0),timeU=uniform(0)
  const field=new MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    forceSinglePass:true,toneMapped:false,
  })
  field.uniforms={phase:phaseU,time:timeU}
  const v=uv()
  const theta=v.x.mul(6.2831853)
  const column=tslPow(max(0.0,tslCos(theta.mul(19.0).add(timeU.mul(0.62)))),32.0)
  const streak=tslPow(max(0.0,tslCos(theta.mul(43.0).sub(timeU.mul(0.95)))),11.0)
  const bands=float(0.6).add(tslSin(v.y.mul(21.0).add(theta.mul(4.0)).sub(timeU.mul(16.0))).mul(0.4))
  const side=tslPow(abs(tslSin(theta)),3.0)
  const density=float(0.057).add(side.mul(0.38)).add(column.mul(0.24)).add(streak.mul(bands).mul(0.22))
  const plane=float(1.0).sub(smoothstep(0.0,0.042,abs(v.y.sub(smoothstep(0.18,0.72,phaseU).mul(0.70)))))
  const a=density.mul(float(1.0).sub(smoothstep(0.55,1.0,v.y))).add(plane.mul(0.22))
    .mul(smoothstep(0.015,0.17,phaseU)).mul(float(1.0).sub(smoothstep(0.43,0.85,phaseU)))
  field.colorNode=mix(vec3(0.012,0.22,1.0),vec3(0.17,0.89,1.0),side.add(column.mul(0.22)))
  field.opacityNode=a
  const beam=mesh(root,new T.CylinderGeometry(6.3,8.9,36,80,1,true),field)
  beam.position.y=18;beam.renderOrder=6
  const pad=glyphRing(root,9.7,0x33c6ff,12,.55)
  const pulseRing=glyphRing(root,8.1,0xfcd097,8,.38)
  const scan=glyphRing(root,8.82,0x72f6ff,7,.32)
  const halo=glyphRing(root,9.46,0xffd270,6,.24)
  const mote=particles(root,128)
  const cyan=[.08,.64,1],gold=[1,.64,.19]
  const arcs=new T.BufferGeometry(), buffer=new T.BufferAttribute(new Float32Array(6*12*6*3),3)
  buffer.setUsage(T.DynamicDrawUsage)
  arcs.setAttribute('position',buffer)
  const electric=mesh(root,arcs,luminous(0x77eaff))
  electric.frustumCulled=false;electric.renderOrder=9
  return (p,t)=>{
    const rise=fade(.18,.72,p), envelope=pulse(p,0,.16,.7,.98)
    field.uniforms.phase.value=p
    field.uniforms.time.value=t
    beam.scale.set( .46+.54*envelope,1,.46+.54*envelope )
    const radius=.07+.93*fade(0,.19,p)
    pad.position.y=.18;pulseRing.position.y=.26
    pad.scale.setScalar(radius);pulseRing.scale.setScalar(radius)
    pad.rotation.y=1.61*p; pulseRing.rotation.y=-2.6*p
    scan.position.y=.34+25*rise;halo.position.y=scan.position.y+.47
    scan.rotation.y=-2.25*p;halo.rotation.y=3.04*p
    const r=radius*(1-.21*rise)*(1+.36*fade(.66,.91,p))
    scan.scale.setScalar(r);halo.scale.setScalar(r)
    pad.material.opacity=.92*envelope; pulseRing.material.opacity=envelope
    scan.material.opacity=.91*pulse(p,.09,.18,.53,.82)
    halo.material.opacity=.79*pulse(p,.16,.26,.61,.88)
    const beat=Math.floor(p*32)
    let v=0
    for(let i=0;i<6;i++){
      const id=seed+i*35+beat
      if(hash(id)<.26)continue
      const d=i%2?1:-1
      let x0,y0,z0
      const base=scan.position.y+hash(id+4)*5.3-3
      for(let k=0;k<=12;k++){
        const u=k/12, wiggle=sin(u*PI)
        const x=d*(8.7-.8*rise+wiggle*(hash(id+107*k)*2.22-.72))
        const z=(i-2.5)*1.41+wiggle*sin(k*47+id)
        const y=Math.max(.16,base+u*(6.2+5*hash(id+8))-3.6)
        if(k){
          const w=.045+.032*hash(id+k)
          buffer.setXYZ(v++,x0-w,y0,z0);buffer.setXYZ(v++,x0+w,y0,z0);buffer.setXYZ(v++,x-w,y,z)
          buffer.setXYZ(v++,x-w,y,z);buffer.setXYZ(v++,x0+w,y0,z0);buffer.setXYZ(v++,x+w,y,z)
        }
        x0=x;y0=y;z0=z
      }
    }
    buffer.needsUpdate=true
    arcs.setDrawRange(0,v)
    electric.material.opacity=.92*pulse(p,.09,.21,.59,.84)
    for(let n=0;n<88;n++){
      const j=n+seed, u=(p-.055-hash(j)*.39)/.53
      if(u<=0||u>=1)continue
      const a=n*2.39996+u*.73, radius=6.3+hash(j+19)*4.3
      const y=.2+u*(10+hash(j+22)*23), x=radius*cos(a),z=radius*sin(a)
      const opacity=pulse(u,0,.12,.54,1)
      const color=n%3 ? cyan : gold
      mote.add(x,y,z,.34,n%3?1.83:.59,0,color,opacity)
      if(n%3===0)mote.add(x,y,z,1.21,.19,0,color,opacity)
    }
    mote.flush()
  }
}

export function createEntrance(parent,side){
  const seed=side ? 281 : 79
  const effects=['terran','zerg','protoss'].map((race,i)=>{
    const group=new T.Group()
    group.name='arrival-'+race
    group.visible=false
    parent.add(group)
    return {race,group,paint:[hydraulics,hatch,warp][i](group,seed)}
  })
  return {
    update(race,p,t,height=25){
      for(const effect of effects){
        effect.group.visible=effect.race===race && p>0 && p<1
        if(!effect.group.visible)continue
        effect.group.scale.setScalar(height/25)
        effect.paint(p,t)
      }
    },
  }
}
