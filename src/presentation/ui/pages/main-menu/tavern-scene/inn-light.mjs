// Indoor illumination for the split-level build. The glass and the scene
// beyond it have separate render passes. Neither is a receiver in this pass.
import * as T from 'three'
import {taproomSources,polishedFloor,spectatorLight} from './taproom-light.mjs'

const tileW=512, tileH=224
const near=.018, far=15
export const shadowLayer=28

// Each rectangular pane is the near plane of an oblique orthographic camera.
// Shearing X and Y leaves depth perpendicular to the pane. This clips the
// solid hull behind the glass while keeping its jambs, furnishings and guests.
function daylight(pane,index) {
  const {width,height}=pane.geometry.parameters
  const center=new T.Vector3().setFromMatrixPosition(pane.matrixWorld)
  const q=pane.getWorldQuaternion(new T.Quaternion())
  const inward=new T.Vector3(0,0,1).applyQuaternion(q)
  const across=new T.Vector3(1,0,0).applyQuaternion(q)
  const upper=center.y>5
  const side=Math.abs(inward.x)>.5
  const drift=side ? -.4*Math.sign(inward.x) : upper ? -.22 : .925
  const fall=side ? .318 : upper ? .475 : .397
  const direction=inward.clone().addScaledVector(across,drift)
  direction.y=-fall
  const camera=new T.OrthographicCamera(-width/2,width/2,height/2,-height/2,near,far)
  camera.layers.set(shadowLayer)
  camera.position.copy(center)
  camera.lookAt(center.clone().add(inward))
  camera.projectionMatrix.multiply(new T.Matrix4().set(
    1,0,-drift,0, 0,1,-fall,0, 0,0,1,0, 0,0,0,1
  ))
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
  const project=new T.Matrix4().set(
    .5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1
  ).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
  const power=side ? .13 : upper ? .21 : 1.
  return {pane,camera,project,direction,across,index,center,width,height,fall,upper,power}
}

function windowDepth(scene,renderer,ports) {
  const h=tileH*ports.length
  const texture=new T.DepthTexture(tileW,h,T.UnsignedIntType)
  texture.compareFunction=T.LessEqualCompare
  texture.minFilter=texture.magFilter=T.LinearFilter
  const atlas=new T.WebGLRenderTarget(tileW,h,{depthTexture:texture})
  atlas.scissorTest=true
  const depth=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false})
  const register=()=>scene.traverse(o=>{
    if(o.isMesh&&o.castShadow&&!o.material.transparent)o.layers.enable(shadowLayer)
  })
  register()
  let next=0, initialized=false, last=-1
  function update(t,warming=false){
    // Only one strip is refreshed per moving frame. Fixed windows do not need
    // new shadows while the simulation clock is stopped.
    const refreshAll=!initialized&&!warming
    if(!warming&&!refreshAll&&t===last)return
    const before=renderer.getRenderTarget()
    const override=scene.overrideMaterial, background=scene.background
    const shadow=renderer.shadowMap.needsUpdate, auto=renderer.shadowMap.autoUpdate
    const clear=renderer.autoClear
    try{
      scene.overrideMaterial=depth
      scene.background=null
      renderer.shadowMap.autoUpdate=renderer.shadowMap.needsUpdate=false
      renderer.autoClear=false
      for(let i=0;i<(refreshAll?ports.length:1);i++){
        const port=ports[next]
        next=(next+1)%ports.length
        atlas.viewport.set(0,port.index*tileH,tileW,tileH)
        atlas.scissor.copy(atlas.viewport)
        renderer.setRenderTarget(atlas)
        renderer.clear(false,true,false)
        renderer.render(scene,port.camera)
      }
      initialized=true
      last=t
    }finally{
      renderer.setRenderTarget(before)
      renderer.autoClear=clear
      renderer.shadowMap.autoUpdate=auto
      renderer.shadowMap.needsUpdate=shadow
      scene.overrideMaterial=override
      scene.background=background
    }
  }
  return {texture,update,register,
    async prepare(t,yieldIfBusy){
      for(let i=0;i<ports.length;i++){
        update(t,true)
        await yieldIfBusy()
      }
    },
    reset(){initialized=false},
    dispose(){atlas.dispose();depth.dispose()}}
}

const shared=`
  uniform highp sampler2DShadow innDepth;
  uniform float innRows;
  uniform float innClock;
  varying vec3 innWorld;
  float innHash(vec2 p) {
    vec3 v=fract(p.xyx*vec3(.1031,.1099,.0973));
    v+=dot(v,v.yzx+27.41);
    return fract((v.x+v.y)*v.z);
  }
  float innNoise(vec2 p) {
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(innHash(i),innHash(i+vec2(1,0)),u.x),
               mix(innHash(i+vec2(0,1)),innHash(i+vec2(1,1)),u.x),u.y);
  }
  float innEdge(vec3 v) {
    vec2 d=min(v.xy,1.-v.xy);
    return smoothstep(.006,.062,d.x)*smoothstep(.009,.106,d.y)
      *smoothstep(.001,.042,v.z)*(1.-smoothstep(.68,1.,v.z));
  }
  vec3 innCoord(vec3 v,float row){
    return vec3(v.x,(v.y+row)/innRows,v.z);
  }
`

// Project on the actual receivers. Four rotated comparison taps plus the
// hardware depth filter give the window bars a wider penumbra at a distance.
function receivers(count){
  return shared+`
    uniform mat4 innProject[${count}];
    uniform vec4 innSun[${count}];
    vec3 innWindows(vec3 n,vec3 eye,vec3 albedo,float gloss){
      vec3 sum=vec3(0.);
      for(int j=0;j<${count};j++){
        vec3 v=(innProject[j]*vec4(innWorld,1.)).xyz;
        float edge=innEdge(v);
        if(edge<=0.)continue;
        vec3 l=innSun[j].xyz;
        float incident=max(0.,dot(n,l));
        if(incident<=0.)continue;
        vec3 at=innCoord(v,float(j));
        // The ray runs at a grazing angle across horizontal boards.
        at.z-=.0021+.0044*v.z;
        vec2 pitch=vec2(1./${tileW}.,1./(${tileH}.*innRows))*(.49+1.12*v.z);
        vec3 a=vec3(vec2(.84,.41)*pitch,0.);
        vec3 b=vec3(vec2(-.41,.84)*pitch,0.);
        float vis=.25*(texture(innDepth,at+a)+texture(innDepth,at-a)
                        +texture(innDepth,at+b)+texture(innDepth,at-b));
        float sheen=pow(max(0.,dot(n,normalize(eye+l))),mix(19.,63.,gloss));
        vec3 bounce=albedo*.86+vec3(.053,.075,.089);
        sum+=vec3(.394,.688,1.)*(bounce+sheen*(.24+.93*gloss))
          *incident*edge*vis*(4.45-2.51*v.z)*innSun[j].w;
      }
      return sum;
    }
  `
}

// Stable, non-repeating wear in world coordinates. The shallow troughs use
// the staggered physical joints instead of imposing a second grid on the deck.
const wear=`
  vec3 innN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
  vec3 innEye=transformDirectionByInverseViewMatrix(isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition),viewMatrix);
  float innGloss=.0;
  vec3 floorLight=vec3(0.);
  float innFloor=abs(innWorld.y)<.038?1.:(abs(innWorld.y-4.85)<.025&&innWorld.z<-12.?2.:0.);
  if(innFloor>0.&&innN.y>.55){
    vec2 p=innWorld.xz;
    float grain=innNoise(p*vec2(4.37,38.7));
    float scuff=innNoise(p*vec2(13.,10.));
    float low=innNoise(p*.49);
    float stain=.55*low+.26*innNoise(p*1.82)+.14*scuff+.05*grain;
    float wet=smoothstep(.31,.64,stain);
    float rim=smoothstep(.55,.91,innN.y);
    float joint=1.-rim;
    #ifdef INN_OAK
      float row=innFloor<1.5 ? (p.y+13.6)/.415 : (p.y-innGalleryFront)/.4;
      float dist=abs(fract(row+.5)-.5);
      joint=max(joint,1.-smoothstep(.016,.075+scuff*.044,dist));
    #endif
    float scratches=smoothstep(.795,.938,innNoise(p*vec2(3.15,76.)+scuff*.32));
    diffuseColor.rgb*=mix(.53,.79,grain)*mix(1.,.69,wet)*(1.-.59*joint);
    diffuseColor.rgb+=vec3(.086,.052,.032)*scratches*scuff*rim;
    diffuseColor.rgb+=vec3(.052,.041,.026)*smoothstep(.73,.96,grain)*rim;
    innGloss=wet*rim;
    if(innFloor<1.5)floorLight=innPolish(innEye,innGloss,scuff)*rim*(1.-joint*.65);
    roughnessFactor=mix(.49+.053*grain,.17+.092*grain,innGloss);
    metalnessFactor*=.71;
    // Separate the broken reflection across adjoining worn boards.
    innN=normalize(innN+vec3(grain-.5,0.,scuff-.5)*(.093+.069*innGloss));
    normal=normalize(mat3(viewMatrix)*innN);
  }else{
    float patina=innNoise(innWorld.xz*3.8+innWorld.y*vec2(1.21,4.64));
    roughnessFactor=clamp(roughnessFactor+.12*(patina-.46),.25,.77);
    diffuseColor.rgb*=.86+.23*patina;
    // A grazing highlight picks out the worn edges of tables and railings.
    float grazing=pow(1.-clamp(dot(innN,innEye),0.,1.),3.);
    float upEdge=smoothstep(.05,.62,innN.y);
    float bevel=pow(max(dot(innN,normalize(vec3(-.11,.93,.24))),0.),25.);
    floorLight+=vec3(1.,.58,.22)*(.021+.36*metalnessFactor)*bevel*(.35+.65*patina);
    floorLight+=vec3(1.,.547,.215)*(.19+.64*metalnessFactor)*grazing*upEdge;
  }
`

function materialPass(kit,venue,ports,uniforms){
  const stock=new Map(['wood','metal','leather','stone'].map(kind=>[kit[kind](0x695442).normalMap,kind]))
  const cache=new Map()
  const lighting=receivers(ports.length)
  const controls={...uniforms,
    innProject:{value:ports.map(p=>p.project)},
    innSun:{value:ports.map(p=>{
      const d=p.direction.clone().normalize().negate()
      return new T.Vector4(d.x,d.y,d.z,p.power)
    })},
    innGalleryFront:{value:-4+venue.galleryOffset}
  }
  function project(shader){
    Object.assign(shader.uniforms,controls)
    shader.vertexShader='varying vec3 innWorld;\n'+shader.vertexShader.replace(
      '#include <project_vertex>','#include <project_vertex>\ninnWorld=(modelMatrix*vec4(transformed,1.)).xyz;'
    )
  }
  // Clone only the kit's room finishes. Materials from the same cache can
  // be mounted in the spaceport and must retain their own lighting there.
  kit.stage.traverse(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o.userData.dynamic)return
    const base=o.material, kind=stock.get(base.normalMap)
    if(!kind||!base.isMeshStandardMaterial||base.transparent||base.emissiveMap)return
    if(!cache.has(base)){
      const mat=base.clone()
      if(kind==='wood')mat.defines={...mat.defines,INN_OAK:1}
      if(kind==='metal')mat.metalness=.57
      mat.normalScale.multiplyScalar(kind==='wood'?1.13:1.04)
      mat.customProgramCacheKey=()=> 'inn-window-'+ports.length+'-'+kind
      mat.onBeforeCompile=shader=>{
        project(shader)
        shader.fragmentShader=lighting+polishedFloor+'\nuniform float innGalleryFront;\n'+shader.fragmentShader
          .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+wear)
          .replace('#include <opaque_fragment>',`
            outgoingLight+=innWindows(innN,innEye,diffuseColor.rgb,innGloss)+floorLight;
            #include <opaque_fragment>
          `)
      }
      cache.set(base,mat)
    }
    o.material=cache.get(base)
  })
  // Guests arrive after the room is ready. Preserve their individual skin,
  // animation and team colour passes while sharing the same window atlas.
  return shader=>{
    project(shader)
    shader.fragmentShader=lighting+spectatorLight+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 innN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
      vec3 innEye=transformDirectionByInverseViewMatrix(isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition),viewMatrix);
      outgoingLight+=innWindows(innN,innEye,diffuseColor.rgb,.34)+innSpectator(innN,innEye,diffuseColor.rgb,.58);
      #include <opaque_fragment>
    `)
  }
}

// Slices span the open interval from a window's sill to its lintel along
// the actual incoming ray. Every sample is tested against both the light's
// depth and the main opaque scene, even when the camera circles the room.
function air(parent,port,uniforms) {
  const {center,width,height,across,direction,fall,project,index}=port
  const root=new T.Group()
  parent.add(root)
  root.name='Window haze'
  root.position.copy(center)
  parent.worldToLocal(root.position)
  const params={...uniforms,projection:{value:project},row:{value:index},aperturePower:{value:port.power}}
  const axis=direction.clone()
  axis.y=0
  const xyz=[],indices=[],count=28,high=height*.5+2.59
  for(let i=0;i<count;i++){
    const y=(i+.5)*high/count-2.59
    const first=Math.max(.03,(-height*.5-y)/fall),end=(height*.5-y)/fall
    for(const [x,d] of [[-1,first],[1,first],[-1,end],[1,end]]){
      const v=axis.clone().multiplyScalar(d).addScaledVector(across,x*width*.5)
      xyz.push(v.x,y,v.z)
    }
    const k=i*4
    indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const volume=new T.BufferGeometry()
  volume.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  volume.setIndex(indices)
  const base={transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,
    uniforms:params,side:T.DoubleSide,forceSinglePass:true}
  const haze=new T.ShaderMaterial({...base,
    vertexShader:`
      varying vec3 innWorld;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        innWorld=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:shared+`
      uniform mat4 projection;
      uniform float row;
      uniform float aperturePower;
      void main(){
        vec3 p=(projection*vec4(innWorld,1.)).xyz;
        float edge=innEdge(p);
        if(edge<=0.)discard;
        float lit=texture(innDepth,innCoord(p,row));
        float fog=innNoise(innWorld.xz*.61+vec2(innWorld.y*.6,innClock*.037));
        // The pane's depth projection already contains the real mullions.
        // Feather the light over the bay as it travels and let the dust
        // density drift through it. No repeated strip mask over the seats.
        float falloff=1.-smoothstep(.015,.73,p.z);
        float aperture=smoothstep(.01,.49,p.y)*(.45+.55*falloff);
        float density=mix(.38,1.,fog);
        float brightness=.018*density*edge*aperture*(.04+.96*lit)*aperturePower;
        float lengthScale=.71/max(abs(viewMatrix[1].z),.325);
        gl_FragColor=vec4(vec3(.337,.641,1.)*brightness*lengthScale,1.);
      }`
  })
  const veil=new T.Mesh(volume,haze)
  veil.renderOrder=1
  root.add(veil)
  const dust=new T.BufferGeometry()
  const specks=[]
  for(let i=0;i<230;i++){
    const u=(i*.61803398875)%1, v=(i*.41421356)%1, f=(i*.754877666)%1
    const p=across.clone().multiplyScalar(width*(u-.5))
    p.y=height*(v-.5)
    p.addScaledVector(direction,f*(2.47+p.y)/fall)
    specks.push(...p.toArray())
  }
  dust.setAttribute('position',new T.Float32BufferAttribute(specks,3))
  const motes=new T.ShaderMaterial({...base,
    vertexShader:`
      uniform float innClock;
      varying vec3 innWorld;
      varying float pulse;
      void main(){
        vec3 p=position;
        float a=dot(p,vec3(2.63,7.191,3.6));
        p+=.116*vec3(sin(a+.48*innClock),cos(a-.28*innClock),sin(a+.37*innClock));
        innWorld=(modelMatrix*vec4(p,1.)).xyz;
        pulse=.44+.42*sin(a+innClock);
        gl_PointSize=1.15+1.97*pulse;
        gl_Position=projectionMatrix*viewMatrix*vec4(innWorld,1.);
      }`,
    fragmentShader:shared+`
      uniform mat4 projection;
      uniform float row;
      uniform float aperturePower;
      varying float pulse;
      void main(){
        vec3 p=(projection*vec4(innWorld,1.)).xyz;
        if(innEdge(p)<=0.)discard;
        float light=texture(innDepth,innCoord(p,row))*innEdge(p);
        float falloff=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vec3(.78,.93,1.)*light*pulse*falloff*1.51*aperturePower,1.);
      }`
  })
  root.add(new T.Points(dust,motes))
}

function roomLight(scene){
  scene.environmentIntensity=.193
  for(const lamp of scene.children){
    if(lamp.isDirectionalLight){
      lamp.color.set(lamp.castShadow?0xffc582:0x829fc8)
      lamp.intensity=lamp.castShadow ? .74 : .41
    }
    if(lamp.isHemisphereLight){
      lamp.color.set(0xf2cbaa)
      lamp.groundColor.set(0x85503a)
      lamp.intensity=.36
    }
  }
}

export function dressInn(kit,venue,scene,renderer){
  scene.updateMatrixWorld(true)
  const ports=[]
  kit.stage.traverse(o=>{
    if(o.name==='Skyport aperture'&&o.geometry.type==='PlaneGeometry'){
      ports.push(daylight(o,ports.length))
    }
  })
  roomLight(scene)
  if(!ports.length)return {update(){}}
  const sources=taproomSources(venue,kit.stage)
  const depth=windowDepth(scene,renderer,ports)
  const uniforms={...sources.uniforms,innDepth:{value:depth.texture},innClock:{value:0},innRows:{value:ports.length}}
  const guestPass=materialPass(kit,venue,ports,uniforms)
  for(const port of ports)air(venue.floors[port.upper?1:0],port,uniforms)
  let last=-1
  return {guestPass,register:depth.register,dispose:depth.dispose,prepare:depth.prepare,reset:depth.reset,update(t,lifting=false){
    uniforms.innClock.value=t
    sources.update()
    if(!lifting||t-last>=1/12){
      depth.update(t)
      last=t
    }
  }}
}
