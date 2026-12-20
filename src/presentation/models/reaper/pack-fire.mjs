import {Mesh,ShaderMaterial,Vector3} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// The field and flight suits express the same upper vent in different
// joint frames. Keep the source on the pack as the body rolls over.
const fieldVent=new Vector3(-.105441,-.005728,-.3154)
const wingVent=new Vector3(0,130,215)
const vertexShader=`
  varying vec3 entry, ray;
  void main(){
    vec4 eye=modelViewMatrix*vec4(position,1.);
    vec3 direction=isOrthographic?vec3(0.,0.,-1.):eye.xyz;
    ray=inverse(mat3(modelViewMatrix))*direction;
    entry=position;
    gl_Position=projectionMatrix*eye;
  }`
const fragmentShader=`
  uniform highp sampler3D noiseMap;
  uniform float age, phase;
  varying vec3 entry, ray;
  void main(){
    vec3 d=normalize(ray);
    vec3 span=(.5-sign(d)*entry)/max(abs(d),vec3(.00001));
    float stride=min(span.x,min(span.y,span.z))/16.;
    vec3 p=entry+d*stride*.5;
    float power=smoothstep(0.,.065,age)*(1.-smoothstep(.63,1.35,age));
    vec4 sum=vec4(0.);
    for(int i=0;i<16;i++){
      float h=p.y+.5;
      vec3 uv=p*1.48+vec3(phase,-age*1.55,phase*.46);
      vec3 curl=textureLod(noiseMap,uv,0.).xyz-.5;
      float grain=textureLod(noiseMap,uv*2.3+curl,0.).r;
      vec2 axis=p.xz+curl.xz*(.14+.55*h);
      float r=length(axis);
      float flame=(.84-h)*power-r*2.+(grain-.5)*.56+curl.y*.36;
      float heat=smoothstep(.02,.42,flame)*power;
      float smoke=smoothstep(.24,.63,grain+curl.x)*(1.-smoothstep(.05,.23+.21*h,r));
      float edge=1.-smoothstep(.37,.50,max(abs(p.x),abs(p.z)));
      float density=(heat*8.+smoke*2.)*edge*(1.-smoothstep(.74,1.,h));
      float a=(1.-exp(-stride*density))*(1.-smoothstep(1.1,1.68,age));
      vec3 ember=mix(vec3(1.55,.069,.004),vec3(3.,1.36,.12),smoothstep(.24,.68,flame));
      vec3 color=mix(vec3(.045+.085*h),ember,smoothstep(.01,.5,heat));
      sum+=vec4(color,1.)*(1.-sum.a)*a;
      p+=d*stride;
    }
    if(sum.a<.008)discard;
    gl_FragColor=vec4(sum.rgb/sum.a,sum.a);
    #include <colorspace_fragment>
  }`

export class PackFire {
  constructor(view,id){
    this.view=view
    const volume=view.settings.volume
    const material=new ShaderMaterial({
      uniforms:{noiseMap:{value:volume.field},age:{value:0},phase:{value:(id*.618034)%1}},
      vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false
    })
    const mesh=this.mesh=new Mesh(volume.box,material)
    mesh.name='Reaper damaged pack'
    mesh.renderOrder=RENDER_ORDER.VFX_FLAME
    mesh.raycast=()=>{}
    mesh.visible=false
    this.vent=view.flight?.root.getObjectByName('R001_Thorax')??
      view.rig.getObjectByName('Live_Bone_Chest_Top')
    view.local.add(mesh)
  }
  update(age){
    const {mesh,view,vent}=this
    mesh.visible=age<1.68
    if(!mesh.visible)return
    if(view.flight){
      vent.localToWorld(mesh.position.copy(wingVent))
      view.local.worldToLocal(mesh.position)
    }else mesh.position.copy(fieldVent).applyMatrix4(vent.matrixWorld)
    const h=1.02+.08*Math.sin(age*28)
    mesh.position.y+=h*.5-.13
    mesh.scale.set(.81,h,.81)
    mesh.material.uniforms.age.value=age
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.material.dispose()
  }
}
