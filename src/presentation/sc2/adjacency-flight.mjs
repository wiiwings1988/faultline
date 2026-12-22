// 04A | Two views of one missile share the same cross-section. Complementary
// cuts keep the nozzle and exhaust at altitude while the nose enters armour.
import {
  DoubleSide, Group, MathUtils, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, Vector4,
} from 'three'
import {RENDER_ORDER} from '../render-order.mjs'

const {smoothstep,lerp}=MathUtils
const forward=new Vector3(0,0,1)
const vertical=new Vector3(0,1,0)
const eye=new Vector3(0,Math.sin(.70),Math.cos(.70))
const exitNormal=new Vector3(0,-.93,-.37).normalize()
const crossing=.42

// A square with a liquid, bright/dark horizon. No framebuffer lookup:
// a reflection must never reveal an actor on the far side of the fog.
const vertex=/* glsl */`
varying vec2 panel;
varying vec3 face;
varying vec3 rightAxis;
varying vec3 upAxis;
void main(){
  panel=uv*2.-1.;
  mat3 frame=mat3(modelMatrix);
  rightAxis=normalize(frame[0]);
  upAxis=normalize(frame[1]);
  face=normalize(frame[2]);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragment=/* glsl */`
uniform float progress;
uniform float phase;
uniform float terminal;
varying vec2 panel;
varying vec3 face;
varying vec3 rightAxis;
varying vec3 upAxis;
void main(){
  vec2 p=panel;
  vec2 a=abs(p);
  float box=max(max(a.x,a.y),(a.x+a.y-.80)*.90);
  float aa=clamp(fwidth(box),.012,.18);
  if(box>1.02)discard;
  float heat=smoothstep(.36,.53,progress)*(1.-smoothstep(.77,.97,progress));
  float t=phase+progress*3.6;
  vec2 bend=.31*p+.09*vec2(sin(3.*p.y+t),cos(4.*p.x-t));
  float fold=sin(17.*box-11.*progress)*heat;
  bend+=.095*fold*normalize(p+vec2(.001));
  vec3 n=normalize(face+rightAxis*bend.x+upAxis*bend.y);
  vec3 ray=reflect(-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),n);
  float y=.62*ray.y+.48*p.y-.29*p.x+.09*sin(ray.z*5.+t);
  float sky=smoothstep(-aa,aa,y);
  vec3 silver=mix(vec3(.008,.014,.032),mix(vec3(1.28,1.4,1.58),
                    vec3(.09,.15,.23),smoothstep(0.,.45,y)),sky);
  silver+=vec3(.28,.36,.48)*exp(-52.*(y+.39)*(y+.39));
  // Reflected motor stripe and the indentation left by a passing section.
  silver+=vec3(1.10,.38,.08)*heat*exp(-21.*pow(abs(y-.06),2.));
  float throat=.17+.24*heat+.022*fold;
  float rim=1.-smoothstep(0.,aa,abs(box-throat));
  silver=mix(silver,vec3(.004,.007,.014),1.-smoothstep(throat-aa,throat,box));
  silver+=vec3(1.1,1.35,1.55)*rim*heat;
  // A polished asymmetric lip, black outer chamfer and fine open corners.
  silver*=1.-.94*smoothstep(.76,.88,box);
  float edge=1.-smoothstep(.026,.026+.61*aa,abs(box-.899));
  silver+=edge*vec3(1.52,1.74,2.)*(.72+.28*sin(3.4*p.x-4.*p.y+t));
  float corner=smoothstep(.46,.68,min(a.x,a.y));
  silver+=corner*edge*vec3(.9,1.05,1.19);
  float opacity=(1.-smoothstep(.94,1.02,box))*(1.-smoothstep(.91,1.,progress));
  opacity*=mix(.98,.58,terminal)*(1.-.48*heat*(1.-smoothstep(.15,.45,box)));
  gl_FragColor=vec4(silver,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function surface(geometry,progress,phase,terminal){
  const material=new ShaderMaterial({
    uniforms:{progress,phase:{value:phase},terminal:{value:terminal?1:0}},
    vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,side:DoubleSide,toneMapped:false,
  })
  material.forceSinglePass=true
  const mesh=new Mesh(geometry,material)
  mesh.name=terminal?'04A exit facet':'04A sky facet'
  mesh.renderOrder=RENDER_ORDER.VFX_PROJECTILE
  mesh.raycast=()=>{}
  return mesh
}

// No renderer-wide clipping state. Modify only the temporary material,
// after skinning, so the same cut also removes the translucent wake.
function clipped(source,plane,owned){
  const material=source.clone()
  const base=source.onBeforeCompile, cache=source.customProgramCacheKey()
  material.customProgramCacheKey=()=>cache+'|04a-fold'
  material.onBeforeCompile=(shader,renderer)=>{
    base.call(material,shader,renderer)
    shader.uniforms.foldPlane=plane
    shader.vertexShader='uniform vec4 foldPlane; varying float foldDepth;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nfoldDepth=dot(modelMatrix*vec4(transformed,1.),foldPlane);')
    shader.fragmentShader='varying float foldDepth;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(foldDepth>0.)discard;')
      .replace('#include <opaque_fragment>',`
        outgoingLight += vec3(.80,1.27,1.80)*(1.-smoothstep(.0,1.05,abs(foldDepth)));
        #include <opaque_fragment>`)
  }
  owned.push(material)
  return material
}

function placePlane(uniform,normal,position){
  uniform.value.set(normal.x,normal.y,normal.z,-normal.dot(position))
}

const step=new Vector3(),look=new Matrix4(),zero=new Vector3()

export class AdjacencyFlight {
  root=new Group()
  #tip=new Group()
  #progress={value:0}
  #exitClip={value:new Vector4()}
  #incoming
  #path
  #entry
  #exit
  #direction
  #outDirection
  constructor(incoming,pod,plane,owned,exhaustGeometry){
    const side=pod.side
    this.#incoming=incoming
    this.#entry=surface(plane,this.#progress,side*.65,false)
    this.#exit=surface(plane,this.#progress,side*.65,true)
    owned.push(this.#entry.material,this.#exit.material)
    // Freeze the entry in space on launch. Only the destination is allowed
    // to follow subsequently visible positions of the designated target.
    const curve=this.#path=pod.curve.clone()
    const dir=this.#direction=curve.getTangent(crossing)
    const cutNormal=dir.clone().addScaledVector(eye,dir.dot(eye)<0?-.78:.78).normalize()
    this.#entry.position.copy(curve.getPoint(crossing)).addScaledVector(dir,14)
    this.#entry.quaternion.setFromUnitVectors(forward,cutNormal)
    this.#entry.rotateZ(side*.30)
    this.#exit.quaternion.setFromUnitVectors(forward,exitNormal)

    // Rotate the leading piece and its clipping normal by the same rigid
    // transform. Local coordinates on either side partition the same round.
    const turn=new Quaternion().setFromUnitVectors(cutNormal,exitNormal)
    this.#outDirection=dir.clone().applyQuaternion(turn)
    this.#tip.quaternion.setFromRotationMatrix(look.lookAt(dir,zero,vertical)).premultiply(turn)
    const entryClip={value:new Vector4()}
    placePlane(entryClip,cutNormal,this.#entry.position)
    incoming.updateMatrixWorld(true)
    incoming.traverse(mesh=>{
      if(!mesh.isMesh)return
      const original=mesh.material
      const cut=uniform=>Array.isArray(original)
        ?original.map(m=>clipped(m,uniform,owned)):clipped(original,uniform,owned)
      mesh.material=cut(entryClip)
      // Only the exhaust stays at the entry. A translucent warhead or
      // cold-load bolt still has a leading section on the other side.
      if(mesh.geometry===exhaustGeometry)return
      const tip=new Mesh(mesh.geometry,cut(this.#exitClip))
      tip.matrixAutoUpdate=false
      tip.matrix.copy(mesh.matrixWorld)
      tip.frustumCulled=false
      tip.renderOrder=mesh.renderOrder
      this.#tip.add(tip)
    })
    this.root.name='04A.Adjacency'
    this.#tip.name='04A.TransmittedSection'
    this.root.add(incoming,this.#entry,this.#exit,this.#tip)
  }

  update(u,end,trailPoint){
    this.#progress.value=u
    const input=this.#incoming
    const through=smoothstep(u,crossing,.91)
    const offset=lerp(-14,13,through)+smoothstep(u,.88,.99)*30
    const opening=smoothstep(u,.18,.39)*(1-smoothstep(u,.88,1))
    this.#entry.visible=opening>.001
    this.#entry.scale.setScalar(Math.max(.01,opening*26))
    this.#exit.visible=u>=.33
    this.#exit.position.copy(end)
    this.#exit.scale.setScalar(Math.max(.01,17*smoothstep(u,.33,.51)))
    input.visible=u<.99
    if(u<crossing){
      this.#path.getPoint(u,input.position)
      input.lookAt(this.#path.getTangent(u,step).add(input.position))
    }else{
      input.position.copy(this.#entry.position).addScaledVector(this.#direction,offset)
      input.lookAt(step.copy(input.position).add(this.#direction))
    }
    this.#tip.visible=u>=crossing&&u<.91
    this.#tip.position.copy(this.#exit.position).addScaledVector(this.#outDirection,offset)
    placePlane(this.#exitClip,exitNormal,this.#exit.position)
    this.#exitClip.value.negate()
    trailPoint.copy(input.position)
    return u<crossing
  }

  dispose(){
    // SkeletonUtils created private bones for this shot. Textures and
    // geometries are shared. Shot materials belong to the runtime list.
    this.#incoming.traverse(mesh=>{if(mesh.isSkinnedMesh)mesh.skeleton.dispose()})
    this.root.clear()
  }
}
