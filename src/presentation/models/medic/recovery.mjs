import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// A treatment is attached to the patient, independent of which hand is
// supplying it. The open surface tapers at both ends and leaves the head
// clear. All emitters below are generated locally, without a texture atlas.
const envelope = `
  uniform float clock;
  const float tau=6.28318530718;
  float contour(float h){
    return .71+.33*sin(3.14159*h)-.22*smoothstep(.76,1.,h);
  }
`
const veilVertex = envelope + `
  varying vec2 vFlow;
  void main(){
    float h=uv.y;
    float angle=uv.x*tau;
    float swell=.025*cos(3.*angle-4.*clock+6.*h);
    vec3 p=vec3(position.x,0.,position.z)*(contour(h)+swell);
    p.y=.012+1.12*h;
    vFlow=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`

// Two soft, broken sweeps rise around the body. Fade at the ankle and
// above the shoulders so the edges never form a rigid shield or floor ring.
const veilFragment = envelope + `
  varying vec2 vFlow;
  void main(){
    float h=vFlow.y;
    float a=vFlow.x*tau;
    float phase=1.67*h+vFlow.x-.82*clock+.027*sin(2.*a+9.*h-3.*clock);
    float ribbon=abs(fract(phase+.5)-.5);
    float crest=1.-smoothstep(.004,.039,ribbon);
    float feather=1.-smoothstep(0.,.235,ribbon);
    float shafts=.5+.5*sin(13.*a+2.5*sin(4.*a-1.9*clock)+2.8*h-1.1*clock);
    float window=smoothstep(.0,.17,h)*(1.-smoothstep(.69,1.,h));
    float broken=.58+.42*cos(2.*a-3.1*clock+5.*h);
    float alpha=window*(.044+.085*shafts*shafts+(.24*feather+.41*crest)*broken);
    if(!gl_FrontFacing)alpha*=.57;
    vec3 mint=mix(vec3(.004,.48,.19),vec3(.045,.96,.49),feather);
    vec3 color=mix(mint,vec3(.55,1.,.86),crest*broken);
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }
`

// The signs face the camera but their centres travel around a 3D volume.
// The opaque suit naturally occludes the far-side symbols.
const glintVertex = envelope + `
  attribute vec4 flight;
  varying vec2 vDisc;
  varying float vPower,vSign;
  void main(){
    vDisc=2.*position.xy;
    vSign=flight.w;
    float h=fract(flight.x+clock*(.54+.22*flight.z));
    float angle=tau*flight.y-.92*clock+.19*sin(tau*h+flight.x*4.);
    float r=contour(h)*(.90+.21*flight.z+.08*vSign);
    vec3 centre=vec3(r*sin(angle),.045+1.105*h,r*cos(angle));
    vPower=smoothstep(0.,.16,h)*(1.-smoothstep(.69,1.,h));
    float size=mix(.028+.053*flight.z,.235+.055*flight.z,vSign);
    vec4 p=modelViewMatrix*vec4(centre,1.);
    p.xy+=position.xy*size*(.67+.33*vPower)*length(modelViewMatrix[1].xyz);
    gl_Position=projectionMatrix*p;
  }
`
const glintFragment = `
  varying vec2 vDisc;
  varying float vPower,vSign;
  void main(){
    vec2 q=abs(vDisc);
    float d=dot(q,q);
    float halo=max(0.,1.-d);
    float edge=max(min(q.x,q.y)-.152,max(q.x,q.y)-.53);
    float aa=max(.018,.65*fwidth(edge));
    float crossShape=1.-smoothstep(-aa,aa,edge);
    float core=mix(exp(-d*8.),crossShape,vSign);
    float alpha=vPower*(.53*halo*halo+.90*core);
    vec3 color=mix(vec3(.008,.72,.30),vec3(.78,1.,.94),core);
    gl_FragColor=vec4(color,min(.98,alpha));
    #include <colorspace_fragment>
  }
`

function glintGeometry(){
  const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1))
  const data=[]
  for(let i=0;i<32;i++)data.push((i*.618+.1)%1,(i*.38197)%1,(i*.75488+.5)%1,0)
  // Stagger the four crosses so only one or two are prominent at a time.
  for(let i=0;i<4;i++)data.push(i*.25+.08,(i*.75+.06)%1,.56,1)
  g.setAttribute('flight',new T.InstancedBufferAttribute(new Float32Array(data),4))
  g.instanceCount=data.length/4
  return g
}

export class RecoveryAura {
  root=new T.Group()
  clock={value:0}

  constructor(){
    this.root.name='MedicRecovery'
    const add=(geometry,vertexShader,fragmentShader,order)=>{
      const material=new T.ShaderMaterial({
        vertexShader,fragmentShader,uniforms:{clock:this.clock},
        transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
        side:T.DoubleSide,forceSinglePass:true
      })
      const mesh=new T.Mesh(geometry,material)
      mesh.frustumCulled=false
      mesh.raycast=()=>{}
      mesh.renderOrder=order
      this.root.add(mesh)
    }
    add(new T.CylinderGeometry(1,1,1,48,12,true),veilVertex,veilFragment,RENDER_ORDER.VFX_PROJECTILE)
    add(glintGeometry(),glintVertex,glintFragment,RENDER_ORDER.VFX_GLOW)
  }

  update(time,height,radius){
    this.clock.value=time
    const width=T.MathUtils.clamp(radius*1.12,height*.49,height*.68)
    this.root.scale.set(width,height,width)
  }

  dispose(){
    this.root.removeFromParent()
    for(const mesh of this.root.children){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
