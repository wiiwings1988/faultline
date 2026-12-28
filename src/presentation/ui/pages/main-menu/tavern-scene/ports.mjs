import * as T from 'three'
import {riftWorld} from './rift-world.mjs'
import {mesh} from './workshop.mjs'

// The orthographic room and the much larger outside world have different
// projection scales. Each real window acts as an asymmetric perspective
// frustum. Its frame, handles, glass, guests etc. remain in the indoor pass.
export function linkPorts(kit,renderer,indoor){
  const world=riftWorld(kit)
  world.scene.matrixWorldAutoUpdate=false
  let last=-1
  const panes=[]
  const eye=new T.PerspectiveCamera(35,1,.14,225)
  const type=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType
  const normal=new T.Vector3(),center=new T.Vector3(),dir=new T.Vector3()
  const right=new T.Vector3(),forward=new T.Vector3()
  const corner=new T.Vector3(),res=new T.Vector2()
  const bounds=new T.Box2()
  function add(parent,w,h,y,z,round=false){
    const buffer=new T.WebGLRenderTarget(4,4,{type,depthBuffer:true})
    const mat=new T.MeshBasicMaterial({map:buffer.texture,fog:false,color:new T.Color(.65,1.08,1.68)})
    const aperture=mesh(parent,round?new T.CircleGeometry(w/2,88):new T.PlaneGeometry(w,h),mat,0,y,z)
    aperture.name='Skyport aperture'
    aperture.userData.dynamic=true
    // A thin blue rim reflection sits against the real window jamb, leaving
    // the flight path clear in the middle of the aperture.
    const glaze=new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 st;
        void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 st;
        void main(){
          vec2 a=abs(st*2.-1.);
          float e=${round?'length(a)':'max(a.x,a.y)'};
          float glint=pow(max(0.,1.-abs(st.x+.21*st.y-.22)*5.2),2.);
          float dim=smoothstep(.79,1.,e);
          gl_FragColor=vec4(.16,.43,.83,.054+.122*glint+.107*dim);
        }`
    })
    const glass=mesh(aperture,aperture.geometry,glaze,0,0,.009)
    glass.renderOrder=2
    panes.push({w,h,aperture,buffer,round})
  }
  function visible(o){
    for(let p=o;p;p=p.parent)if(!p.visible)return false
    return true
  }
  function paint({w,h,aperture,buffer,round},camera,t){
    if(!visible(aperture))return
    aperture.updateWorldMatrix(true,false)
    const mat=aperture.matrixWorld
    center.setFromMatrixPosition(mat)
    normal.setFromMatrixColumn(mat,2).normalize()
    right.setFromMatrixColumn(mat,0).normalize()
    if(dir.dot(normal)<.025)return
    bounds.makeEmpty()
    for(const x of [-w*.5,w*.5])for(const y of [-h*.5,h*.5]){
      corner.set(x,y,0).applyMatrix4(mat).project(camera)
      bounds.expandByPoint(corner)
    }
    if(bounds.min.x>=1||bounds.min.y>=1||bounds.max.x<=-1||bounds.max.y<=-1)return
    const width=(bounds.max.x-bounds.min.x)*res.x*.5
    const height=(bounds.max.y-bounds.min.y)*res.y*.5
    if(width<2||height<2)return
    if(t!==last){
      world.update(t)
      world.scene.updateMatrixWorld()
      last=t
    }
    const widthPx=Math.max(width,height*w/h)
    const bucket=widthPx<220?256:widthPx<460?512:768
    if(buffer.width!==bucket)buffer.setSize(bucket,Math.max(1,Math.round(bucket*h/w)))

    // Derive the observer from the indoor view axis, with lateral parallax
    // for panning and a bounded head position at each port. The eye stays
    // above the flight deck to show the tops of passing vessels.
    // The two neighbouring windows along the gallery share exactly one
    // eye position. Offsetting the frustum (rather than the eye) keeps the
    // strip concealed by the central pier consistent across both openings.
    const upper=center.y>5
    const side=Math.abs(normal.x)>.5
    const twins=upper&&!side&&!round
    const offset=twins?forward.x:corner.copy(forward).sub(center).dot(right)
    const dx=1.46*dir.dot(right)+.96*Math.tanh(offset*.134)
    const dy=.12+.80*(dir.y-.45)+.28*Math.tanh((forward.y-center.y)*.3)
    const bx=round ? -1.8 : side ? Math.sign(-normal.x)*2.8 : twins ? center.x : 0
    const by=round ? .71 : upper ? .33 : 0
    const dist=round ? 5.9 : twins ? 12.37 : 7.12
    const eyeShift=twins ? dx-bx : dx
    eye.position.set(bx+eyeShift,by+dy,dist)
    eye.rotation.set(0,0,0)
    eye.updateMatrixWorld()
    const n=eye.near/dist
    eye.projectionMatrix.makePerspective((-w/2-eyeShift)*n,(w/2-eyeShift)*n,(h/2-dy)*n,(-h/2-dy)*n,eye.near,eye.far)
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    renderer.setRenderTarget(buffer)
    renderer.render(world.scene,eye)
  }
  return {add, scene:world.scene, populate:world.populate,
    dispose(){for(const pane of panes)pane.buffer.dispose()},
    update(t,camera){
    world.scene.environment=indoor.environment
    world.scene.environmentIntensity=.28
    camera.getWorldDirection(dir).negate()
    forward.copy(camera.position).addScaledVector(dir,-(camera.userData.focusDistance??41))
    renderer.getDrawingBufferSize(res)
    const old=renderer.getRenderTarget(), shadow=renderer.shadowMap.needsUpdate
    try{
      renderer.shadowMap.needsUpdate=false
      for(const pane of panes)paint(pane,camera,t)
    }finally{
      renderer.setRenderTarget(old)
      renderer.shadowMap.needsUpdate=shadow
    }
  }}
}

