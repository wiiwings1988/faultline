import {BoxGeometry, InstancedBufferGeometry, Matrix4, Mesh, ShaderMaterial} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// The recoil rig reads the same peaks. These are the flashes of one burst,
// not additional attacks. All local distances are in muzzle-space metres.
export const RIFLE_PULSES = Object.freeze([.045, .165, .290, .430])
const lead = .014, trail = .36
const lanes = 11 // 2 puffs, 3 sparks, a corona, 4 ports and the hot core

// One instanced draw. Each box bounds a soft ellipsoid so the flash still
// has volume when the barrel is nearly parallel to the viewing direction.
const vertexShader = `
uniform mat4 releasePose[PULSES];
uniform float peaks[PULSES], age, seed;
varying vec3 entry, ray;
varying float depthStep, layer, strength, phase;

float hash(float x) {
  return fract(sin(x*13.73 + 2.1)*368.52);
}

void main() {
  int pulse = gl_InstanceID / LANES;
  int lane = gl_InstanceID % LANES;
  float t = age-peaks[pulse];
  bool attached = lane>=5;
  float key = seed+float(pulse)*3.78;
  float n = hash(key+float(lane)*1.27);
  float lifetime = lane<2 ? TAIL : (attached ? .079 : .083+.051*n);
  if (t < (attached ? -LEAD : 0.) || t >= lifetime) {
    gl_Position = vec4(2.,2.,2.,1.);
    return;
  }
  mat4 pose = attached ? modelViewMatrix : viewMatrix*releasePose[pulse];
  float angle = key*4.71+float(lane)*1.571+.47*n;
  vec3 side = vec3(cos(angle),sin(angle),0.);
  vec3 axis = vec3(0.,0.,1.);
  float u = t/lifetime;
  phase = key + n*11. + u*1.8;
  vec3 center, radius;

  if (lane<2) {
    layer = 0.;
    float advance = 1.-exp(-5.*u);
    center = vec3(.0,.24*u,.09+advance*(.14+n*.26)) + side*(.02+.105*u);
    radius = vec3(.84,.96,1.24)*(.071+(.14+.09*n)*u);
    strength = smoothstep(.025,.18,u)*(1.-smoothstep(.23,1.,u))*.22;
  } else if (lane<5) {
    layer = 1.;
    axis = normalize(axis+side*(.24+.71*n));
    center = axis*(.11+t*(3.5+3.1*n));
    center.y -= 3.9*t*t;
    radius = vec3(.017,.017,.11-.045*u);
    strength = (1.-u*u)*.95;
  } else {
    float kick = smoothstep(-LEAD,0.,t)*(1.-smoothstep(.009,.079,t));
    float size = (.89+.18*hash(key))*(.43+.57*kick);
    strength = kick;
    if (lane==5) {
      layer = 2.;
      center = axis*.16;
      radius = vec3(.28,.28,.41)*size;
    } else if (lane<10) {
      layer = 3.;
      axis = normalize(axis+side*(.55+.71*n));
      float reach = (.115+.085*n)*size;
      center = vec3(.0,.0,.045)+axis*reach;
      radius = vec3(.047*size,.055*size,reach);
    } else {
      layer = 4.;
      center = axis*(.328*size);
      radius = vec3(.122,.122,.33)*size;
    }
  }

  vec3 right = normalize(cross(vec3(0.,1.,0.),axis));
  mat3 basis = mat3(pose)*mat3(right,cross(axis,right),axis);
  entry = position*2.;
  vec3 offset = basis*(entry*radius);
  gl_Position = projectionMatrix*(pose*vec4(center,1.)+vec4(offset,0.));
  // Uniform rig scale and an orthographic battle camera.
  ray = normalize((vec3(0.,0.,-1.)*basis)/radius);
  depthStep = .5*(projectionMatrix*vec4(basis*(ray*radius),0.)).z;
}`

const fragmentShader = `
varying vec3 entry, ray;
varying float depthStep, layer, strength, phase;
void main() {
  float mid = -dot(entry,ray);
  vec3 p = entry+mid*ray;
  float d2 = dot(p,p);
  if (d2>=1.) discard;
  float r = sqrt(d2);
  float grain = dot(sin(p.yzx*6.4+phase),cos(p.zxy*4.1-phase))*.33;
  vec3 color;
  float alpha;
  if (layer<.5) {
    float curl = grain+.32*sin(15.*p.x+7.*p.z-2.*phase);
    alpha = (1.-smoothstep(.05,1.,r))*(.78+.50*curl);
    color = mix(vec3(.29,.25,.22),vec3(.48,.49,.50),.5+.5*grain);
  } else if (layer<1.5) {
    color = mix(vec3(1.,.29,.026),vec3(1.,.87,.44),.5+.5*p.z);
    alpha = 1.-smoothstep(.23,1.,r);
  } else if (layer<2.5) {
    color = vec3(1.,.31,.023);
    alpha = .44*(1.-r)*(1.-r);
  } else {
    float heat = clamp(1.-r-.18*p.z+.115*grain,0.,1.);
    color = mix(vec3(1.,.22,.009),vec3(1.,.66,.094),smoothstep(.08,.55,heat));
    color = mix(color,vec3(1.,.97,.79),smoothstep(.45,.96,heat));
    alpha = smoothstep(.01,.52,heat)*(1.-smoothstep(.78,1.,r));
    if (layer<3.5) alpha *= .79;
  }
  alpha *= strength;
  if (alpha<.005) discard;
  gl_FragDepth = clamp(gl_FragCoord.z+(mid-sqrt(1.-d2))*depthStep,0.,1.);
  gl_FragColor = vec4(color,alpha);
  #include <colorspace_fragment>
}`

export class RifleFlashes {
  constructor() {
    this.geometry = new InstancedBufferGeometry().copy(new BoxGeometry())
    this.geometry.instanceCount = RIFLE_PULSES.length*lanes
  }

  create(parent) {
    const releasePose = RIFLE_PULSES.map(()=>new Matrix4())
    const uniforms = {
      releasePose:{value:releasePose}, peaks:{value:RIFLE_PULSES},
      age:{value:0}, seed:{value:0}
    }
    const material = new ShaderMaterial({
      defines:{PULSES:RIFLE_PULSES.length, LANES:lanes, LEAD:lead, TAIL:trail},
      vertexShader, fragmentShader, uniforms,
      transparent:true, depthWrite:false, toneMapped:false
    })
    const mesh = new Mesh(this.geometry,material)
    mesh.name = 'RifleFlash'
    mesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
    mesh.visible = false
    mesh.raycast = ()=>{}
    parent.add(mesh)
    let captured = 0, previous = Infinity, disposed = false
    return {
      update(age,id) {
        if (disposed) return
        mesh.visible = age>=RIFLE_PULSES[0]-lead && age<RIFLE_PULSES.at(-1)+trail
        if (!mesh.visible || age<previous) captured = 0
        previous = age
        if (!mesh.visible) return
        // Freeze only detached particles. A later turn or a cycling barrel
        // must not drag the previous spark and smoke cloud around with it.
        if (captured<releasePose.length && age>=RIFLE_PULSES[captured]) {
          parent.updateWorldMatrix(true,false)
          do {
            releasePose[captured++].copy(parent.matrixWorld)
          } while (captured<releasePose.length && age>=RIFLE_PULSES[captured])
        }
        uniforms.age.value = age
        uniforms.seed.value = (id%4093)*.137
      },
      dispose() {
        if (disposed) return
        disposed = true
        mesh.removeFromParent()
        material.dispose()
      }
    }
  }

  dispose() {
    this.geometry?.dispose()
    this.geometry = null
  }
}
