import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import {randomStream} from './workshop.mjs'
import {tableRift} from './table-rift.mjs'

export function lightRoom(renderer,scene,{extent=16,practicals}={}){
  // A broad reflected strip on the metal separates brass, wood and steel even
  // in shaded parts of the bar. Visible lights are local and use inverse square falloff.
  const pmrem=new T.PMREMGenerator(renderer)
  const environment=new RoomEnvironment()
  const probe=pmrem.fromScene(environment,.032)
  scene.environment=probe.texture
  scene.environmentIntensity=.32
  environment.dispose()
  pmrem.dispose()
  const key=new T.DirectionalLight(0xffdbaf,1.66)
  key.position.set(-6,17,7).multiplyScalar(extent/16)
  key.castShadow=true
  key.shadow.mapSize.setScalar(extent>16?Math.min(renderer.capabilities.maxTextureSize,2048):2048)
  Object.assign(key.shadow.camera,{left:-extent,right:extent,bottom:1-extent,top:extent-1,near:.5,far:extent*2.625})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias=.014
  key.shadow.bias=-.00019
  key.shadow.radius=2.1
  scene.add(key,key.target,new T.HemisphereLight(0xffebd7,0x956879,.68))
  const rim=new T.DirectionalLight(0x7cb6ff,1.46)
  rim.position.set(-11,4,-6)
  scene.add(rim)
  for(const [x,y,z,color,intensity,distance] of practicals??[
    [-5.45,3.68,-5.91,0xffb763,11,7],
    [-9.78,3.45,-1.18,0x649dff,26,9],
    [-9.88,2.07,3.38,0xff8c32,7,5],
    [10.18,2.07,3.92,0xff9e44,9,5],
    [.58,2.49,-5.81,0xf78434,5,4],
    [4.35,3.58,-2.23,0xffac51,16,7],
    [1.75,4.52,6.7,0xffb46e,22,8]
  ]){
    const lamp=new T.PointLight(color,intensity,distance,2)
    lamp.position.set(x,y,z)
    scene.add(lamp)
  }
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  // Only fixed set pieces cast, the independent projections are light sources.
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.02
  return probe
}
export function motes(stage) {
  const rand=randomStream(3197)
  const coords=Float32Array.from({length:360*3},(_,i)=>i%3===1?rand()*4.8:(rand()-.5)*(i%3===0?21:12))
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.BufferAttribute(coords,3))
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:{value:0}},
    vertexShader:`
    uniform float time;
    varying float nearLight;
    void main() {
      vec3 p=position;
      float k=dot(p,vec3(12.7,15.3,4.1));
      p.y += .27*sin(.29*time+k);
      p.xz += .31*vec2(cos(.26*time+k),sin(.21*time+k));
      nearLight=pow(.5+.5*sin(time*.61+k),3.) * (.11+.38*smoothstep(2.,6.5,abs(p.z)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=2.+2.*sin(k*.59);
    }`,
    fragmentShader:`varying float nearLight;
    void main(){
      float alpha=1.-smoothstep(.01,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(1.,.73,.39,alpha*nearLight);
    }`
  })
  stage.add(new T.Points(geom,mat))
  return t=>{mat.uniforms.time.value=t}
}

// The glow is downsampled separately. The final pass uses the actual scene
// depth to darken contact edges, then applies filmic tonemapping only once.
const vertex=`varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`
const blur=`
uniform sampler2D source;
uniform vec2 stepUV;
uniform float extract;
varying vec2 vUv;
vec3 lightAt(float i){
  vec3 c=texture2D(source,vUv+stepUV*i).rgb;
  float l=dot(c,vec3(.3,.59,.11));
  return min(c,vec3(6.))*mix(1.,smoothstep(.44,1.19,l),extract);
}
void main(){
  vec3 b=lightAt(0.)*.227027;
  b+=(lightAt(-1.384615)+lightAt(1.384615))*.316216;
  b+=(lightAt(-3.23077)+lightAt(3.23077))*.070270;
  gl_FragColor=vec4(b,1.);
}`
// The room camera is orthographic. Its vertical image axis and the world
// up axis suffice to trace reflected rays from the two horizontal decks.
// Keep depth hits only, including window light and passing silhouettes.
const reflections=`
uniform mat4 viewToWorld;
uniform vec2 lensSlope;
float stoneGrain(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1087,.1031,.0991));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float floorVariation(vec2 p){
  vec2 cell=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(stoneGrain(cell),stoneGrain(cell+vec2(1.,0.)),u.x),
             mix(stoneGrain(cell+vec2(0.,1.)),stoneGrain(cell+1.),u.x),u.y);
}
vec3 sheen(vec3 base, float z){
  if(perspectiveView)return base;
  vec3 world=(viewToWorld*vec4((vUv-.5)*pixelScale/px,-z,1.)).xyz;
  float floorY=world.z<-13.58?4.85:0.;
  float height=abs(world.y-floorY);
  if(height>.032)return base;
  float wear=floorVariation(world.xz*.85)*.63+floorVariation(world.xz*vec2(1.57,8.1))*.37;
  float pool=smoothstep(.22,.72,wear);
  float angle=max(lensSlope.x,0.);
  float fade=(1.-smoothstep(.012,.032,height))*angle;
  if(fade*pool<.03)return base;
  float prior=0.;
  vec2 hit=vec2(0.);
  float distanceToHit=0.;
  float waviness=floorVariation(world.xz*vec2(9.,33.))-.5;
  for(int j=1;j<=15;j++){
    float a=float(j)/15.;
    float d=.1+7.95*a*a;
    vec2 q=vUv+vec2(waviness*.012*d,d*lensSlope.x)*px/pixelScale;
    if(q.y>.995)break;
    float gap=linearZ(q)-(z+d*lensSlope.y);
    if(gap<.0){
      if(gap>-.72&&prior>0.){
        hit=q;
        distanceToHit=d;
      }
      break;
    }
    prior=gap;
  }
  if(distanceToHit<=0.)return base;
  float softness=1.3+distanceToHit*(.35+.84*(1.-pool));
  vec2 o=px*softness;
  vec3 reflected=(texture2D(source,hit).rgb*2.+texture2D(source,hit+o).rgb+
    texture2D(source,hit-o).rgb+texture2D(source,hit+vec2(-o.x,o.y)).rgb+
    texture2D(source,hit+vec2(o.x,-o.y)).rgb)/6.;
  float spec=fade*pool*.34*(1.-smoothstep(3.3,7.95,distanceToHit))*
    (1.-smoothstep(.82,.995,hit.y));
  // Brushed steel on the main aisle scatters distant reflections. Keep
  // nearby shoe contact without isolated glints from a face or pauldron.
  float aisle=1.-smoothstep(1.28,1.48,abs(world.x));
  spec*=1.-.27*aisle*smoothstep(.8,2.4,distanceToHit);
  return mix(base,clamp(reflected,vec3(0.),vec3(1.8)),spec);
}
`
const composite=`
uniform sampler2D source, depthView, soft, broad;
uniform vec2 clipAB, px;
uniform float pixelScale;
uniform float welcomeShade;
uniform bool perspectiveView;
varying vec2 vUv;
float linearZ(vec2 uv) {
  float z=texture2D(depthView,uv).x;
  if(perspectiveView)return clipAB.x*clipAB.y/mix(clipAB.y,clipAB.x,z);
  return mix(clipAB.x,clipAB.y,z);
}
${reflections}
${tableRift}
// Filter narrow stair edges and high-contrast glints along their tangent.
// The labels use a separate DOM layer. Keep their text at native resolution.
vec3 softenEdge(vec3 center){
  vec2 d=px*.58;
  vec3 a=texture2D(source,vUv-d).rgb;
  vec3 b=texture2D(source,vUv+vec2(d.x,-d.y)).rgb;
  vec3 c=texture2D(source,vUv+vec2(-d.x,d.y)).rgb;
  vec3 e=texture2D(source,vUv+d).rgb;
  vec3 luma=vec3(.25,.64,.11);
  vec4 v=vec4(dot(a,luma),dot(b,luma),dot(c,luma),dot(e,luma));
  vec2 normal=vec2(v.y+v.w-v.x-v.z,v.z+v.w-v.x-v.y);
  float amount=smoothstep(.12,.67,length(normal)/(.094+dot(v,vec4(.5))));
  if(amount<.02)return center;
  vec2 stepUV=px*normalize(vec2(-normal.y,normal.x))*.78;
  vec3 blur=.5*(texture2D(source,vUv+stepUV).rgb+texture2D(source,vUv-stepUV).rgb);
  return mix(center,blur,.48*amount);
}
float occ(float diff,float radius){
  return smoothstep(.012,.026+radius*.6,diff)*(1.-smoothstep(.22,.82,diff));
}
vec3 roomPixel(float seed){
  float z=linearZ(vUv);
  float unit=perspectiveView?pixelScale*z:pixelScale;
  float angle=seed*3.14159;
  vec2 axis=vec2(cos(angle),sin(angle));
  float occlusion=0.;
  for(int j=0;j<7;j++){
    float r=.025+.235*pow((float(j)+.5)/7.,1.8);
    vec2 d=axis*px*max(1.,r/unit);
    float a=z-linearZ(vUv+d);
    float b=z-linearZ(vUv-d);
    // Identical ramps on a tilted floor cancel. Retain discontinuities only.
    float curvature=smoothstep(.01,r*.41+.014,a+b);
    occlusion+=curvature*(occ(a,r)+occ(b,r));
    axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
  }
  vec3 c=texture2D(source,vUv).rgb;
  #ifdef TAVERN_NIGHT
  c=sheen(softenEdge(c),z);
  float occSoft=min(.63,occlusion*.111);
  c*=1.-occSoft;
  vec3 halo=.19*texture2D(soft,vUv).rgb+.254*texture2D(broad,vUv).rgb;
  float value=dot(c,vec3(.2126,.7152,.0722));
  // Cool neutral penumbra with the warm pools left intact. Luminance
  // compression is applied to the highlights rather than the whole room.
  float shade=1.-smoothstep(.015,.251,value);
  vec3 tint=mix(vec3(1.,.988,.96),vec3(.84,.93,1.06),shade);
  c=mix(c,vec3(value),perspectiveView ? .075 : .065)*tint;
  c*=mix(.68,1.,smoothstep(.004,.118,value));
  c+=halo;
  c/=1.+.102*max(c-.84,0.);
  vec2 delta=vUv-.5;
  c*=1.-smoothstep(.09,.52,dot(delta,delta))*.61;
  #else
  c*=1.-min(.52,occlusion*.084);
  c+=.23*texture2D(soft,vUv).rgb+.29*texture2D(broad,vUv).rgb;
  vec2 delta=vUv-.5;
  c*=1.-smoothstep(.12,.55,dot(delta,delta))*.49;
  c=mix(c,vec3(dot(c,vec3(.22,.70,.08))),-.065);
  #endif
  return c;
}
void main(){
  float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  vec3 c;
  if(rift.z>0. && rift.z<.82){
    // Measure distance in the plane of the glass, including foreshortening.
    vec2 axes=vec2(px.y/px.x,1./max(.01,viewToWorld[2].y));
    vec2 offset=(vUv-rift.xy)*axes;
    vec4 stream=rift.z<.68 ? crossRift(offset,axes) : vec4(0.);
    c=stream.rgb;
    if(stream.a<1.)c+=(1.-stream.a)*roomPixel(seed);
    float rim=abs(length(offset)-rift.w);
    if(rift.z>.51 && rim<.09)c+=glassPulse(offset,rim);
  }else c=roomPixel(seed);
  gl_FragColor=vec4(max(c,vec3(0.)),1.);
  #include <tonemapping_fragment>
  if(welcomeShade>0.){
    vec3 room=texture2D(source,vUv).rgb;
    for(int i=0;i<8;i++){
      float a=float(i)*.785398;
      room+=texture2D(source,vUv+vec2(cos(a),sin(a))*px*3.8).rgb;
    }
    float light=.055+.11*exp(-dot(vUv-.5,vUv-.5)*8.);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.003,.002,.004)+min(room/9.,vec3(.45))*light,welcomeShade);
  }
  #include <colorspace_fragment>
  #ifdef TAVERN_NIGHT
  gl_FragColor.rgb+=vec3((seed-.5)*.009);
  #else
  gl_FragColor.rgb+=vec3((seed-.5)/255.);
  #endif
}`
export function makeOptics(renderer,camera){
  const quadScene=new T.Scene()
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const type=hdr?T.HalfFloatType:T.UnsignedByteType
  const target=new T.WebGLRenderTarget(2,2,{type,depthTexture:new T.DepthTexture(2,2),samples:renderer.capabilities.maxSamples>=4 ? 2 : 0})
  const levels=Array.from({length:3},()=>new T.WebGLRenderTarget(2,2,{type,depthBuffer:false}))
  const [scratch,small,large]=levels
  const sample=new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:vertex,fragmentShader:blur,uniforms:{source:{value:null},extract:{value:0},stepUV:{value:new T.Vector2()}}})
  const finish=new T.ShaderMaterial({depthTest:false,depthWrite:false,vertexShader:vertex,fragmentShader:composite,
    defines:{TAVERN_NIGHT:1},uniforms:{
    viewToWorld:{value:new T.Matrix4()},lensSlope:{value:new T.Vector2()},welcomeShade:{value:0},
    rift:{value:new T.Vector4(0,0,0,0)},
    source:{value:target.texture},depthView:{value:target.depthTexture},soft:{value:small.texture},broad:{value:large.texture},
    perspectiveView:{value:false},clipAB:{value:new T.Vector2(camera.near,camera.far)},px:{value:new T.Vector2()},pixelScale:{value:1}
  }})
  const square=new T.Mesh(new T.PlaneGeometry(2,2),sample)
  square.frustumCulled=false
  quadScene.add(square)
  function pass(src,dst,x,y,extract=0){
    sample.uniforms.source.value=src.texture
    sample.uniforms.extract.value=extract
    sample.uniforms.stepUV.value.set(x/dst.width,y/dst.height)
    renderer.setRenderTarget(dst)
    renderer.render(quadScene,ortho)
  }
  return {
    dispose(){
      square.geometry.dispose()
      sample.dispose()
      finish.dispose()
      target.dispose()
      for(const part of levels)part.dispose()
    },
    resize(w,h){
      target.setSize(w,h)
      for(const part of levels)part.setSize(Math.max(1,Math.floor(w/3)),Math.max(1,Math.floor(h/3)))
      finish.uniforms.px.value.set(1/w,1/h)
    },
    async prepare(scene,exterior,yieldIfBusy,keeper){
      // Compile against the real HDR target. Include invisible spare rigs
      // and the normally empty batches for projectiles and healing.
      const uploads=new Set()
      const collect=o=>{
        if(!o.material)return
        for(const key of ['map','normalMap','metalnessMap','roughnessMap','emissiveMap','aoMap','alphaMap']){
          const t=o.material[key]
          if(t?.image?.width&&!t.isRenderTargetTexture)uploads.add(t)
        }
      }
      scene.traverse(collect)
      exterior.environment=scene.environment
      exterior.traverse(collect)
      const programs=[]
      renderer.setRenderTarget(target)
      try{
        programs.push(renderer.compileAsync(scene,camera))
        programs.push(renderer.compileAsync(exterior,camera))
        square.material=sample
        programs.push(renderer.compileAsync(quadScene,ortho))
      }
      finally{renderer.setRenderTarget(null)}
      square.material=finish
      programs.push(renderer.compileAsync(quadScene,ortho))
      // A first visit opens the host immediately after the lift. His
      // close-up uses the default framebuffer, not the room's HDR target.
      if(keeper){
        keeper.scene.traverse(collect)
        programs.push(renderer.compileAsync(keeper.scene,keeper.camera))
      }
      const ready=Promise.all(programs)
      for(const texture of uploads){
        renderer.initTexture(texture)
        await yieldIfBusy()
      }
      await ready
      // First-use reflection is synchronous even with parallel linking.
      // Pay it in small batches before the room becomes visible.
      for(const program of renderer.info.programs){
        await yieldIfBusy()
        program.getUniforms()
      }
    },
    drawRift(rift,view){
      finish.uniforms.rift.value.copy(rift)
      finish.uniforms.viewToWorld.value.copy(view.matrixWorld)
      finish.uniforms.welcomeShade.value=0
      square.material=finish
      renderer.setRenderTarget(null)
      renderer.render(quadScene,ortho)
    },
    draw(scene,view=camera,shade=0,rift){
      if(rift)finish.uniforms.rift.value.copy(rift)
      else finish.uniforms.rift.value.set(0,0,0,0)
      finish.uniforms.welcomeShade.value=shade
      renderer.setRenderTarget(target)
      renderer.render(scene,view)
      finish.uniforms.viewToWorld.value.copy(view.matrixWorld)
      const sy=view.matrixWorld.elements[9],cy=view.matrixWorld.elements[5]
      finish.uniforms.lensSlope.value.set(2.*sy*cy,cy*cy-sy*sy)
      finish.uniforms.clipAB.value.set(view.near,view.far)
      finish.uniforms.perspectiveView.value=!!view.isPerspectiveCamera
      square.material=sample
      pass(target,scratch,.83,0,1)
      pass(scratch,small,0,.83)
      pass(small,scratch,2.55,0)
      pass(scratch,large,0,2.55)
      finish.uniforms.pixelScale.value=2/(view.projectionMatrix.elements[5]*target.height)
      square.material=finish
      renderer.setRenderTarget(null)
      renderer.render(quadScene,ortho)
    }
  }
}
