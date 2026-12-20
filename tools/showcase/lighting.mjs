import * as T from 'three'

// Broad reflected strip lights for the pressure glass and metal chamfers.
// All lighting belongs to the studio and is shared by both human suits.
function reflections(renderer){
  const box=new T.PlaneGeometry(),room=new T.Scene()
  room.background=new T.Color(0x475060)
  for(const [x,y,z,w,h,color,power] of [
    [-4,6,5,5,2,0xffead2,3.8],[5,3,2,2,5,0xc4deff,2.2],
    [0,7,-2,6,2,0xffffff,3.5],[-5,2,-4,2,6,0xffcc87,2.4],
    [3,4,-5,4,4,0xb5d9ff,3.6],[-2,.8,6,3,.4,0xc4d5dc,.8]
  ]){
    const card=new T.Mesh(box,new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(power)}))
    card.position.set(x,y,z);card.scale.set(w,h,1);card.lookAt(0,0,0)
    room.add(card)
  }
  const pmrem=new T.PMREMGenerator(renderer)
  const result=pmrem.fromScene(room,.045,.1,35)
  pmrem.dispose()
  box.dispose()
  for(const panel of room.children)panel.material.dispose()
  return result
}

function deck(){
  return new T.ShaderMaterial({
    uniforms:{radius:{value:1},stride:{value:0},many:{value:0}},
    vertexShader:`
      varying vec2 pos;
      void main(){
        vec4 ws=modelMatrix*vec4(position,1.);
        pos=ws.xz;
        gl_Position=projectionMatrix*viewMatrix*ws;
      }`,
    fragmentShader:`
      varying vec2 pos;
      uniform float radius, stride, many;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float line(float d,float w,float pixel){return 1.-smoothstep(w,w+pixel,abs(d));}
      void main(){
        vec2 p=pos/radius;
        float r=length(p),f=max(fwidth(r),.0005);
        float pool=exp(-dot(p,p)*.19);
        float dust=hash(floor(gl_FragCoord.xy))-.5;
        vec2 tile=p+vec2(.52,stride/radius+.47);
        vec2 edges=abs(fract(tile)-.5);
        float seam=min(edges.x,edges.y);
        float grain=(hash(floor(tile*305.))-.5)*.04+(hash(floor(tile*86.))-.5)*.022;
        vec3 color=mix(vec3(.004,.007,.012),vec3(.057,.069,.084),pool);
        color*=1.+dust*.14+grain;
        color*=1.-.38*line(seam,.001,min(.006,f));
        float a=atan(p.y,p.x);
        float segment=step(.22,abs(sin(2.*a+.15)));
        float ring=line(r-1.22,.0013,f)*segment+.5*line(r-1.27,.001,f);
        float ticks=line(r-1.24,.021,f)*smoothstep(.948,.999,cos(72.*a));
        float marks=line(r-1.22,.008,f)*step(.985,cos(4.*a));
        color+=vec3(.12,.14,.15)*(.34*ring+.4*ticks)*(1.-many);
        color+=vec3(.34,.156,.036)*marks*(1.-many);
        gl_FragColor=vec4(color,1.-smoothstep(2.6,6.,r));
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,toneMapped:false
  })
}

export class Lighting {
  constructor(scene,renderer,field,firebat){
    const target=this.reflection=reflections(renderer)
    scene.environment=target.texture
    scene.environmentIntensity=.62
    scene.add(new T.HemisphereLight(0xdbedff,0x88766a,.67))
    const sun=(color,power,x,y,z)=>{
      const light=new T.DirectionalLight(color,power)
      light.position.set(x,y,z)
      scene.add(light)
      return light
    }
    const key=sun(0xffe1c1,2.36,-6,9,6)
    sun(0xb1d7ff,2.95,3,5,-5)
    sun(0xffb464,1.3,-4,1,-4)
    sun(0xbad5ff,.75,6,3,4)
    key.castShadow=true
    key.position.multiplyScalar(2.5)
    const r=(field?10:2.7)*(firebat?1.45:1)
    Object.assign(key.shadow.camera,{left:-r,right:r,bottom:-r,top:r,near:.1,far:68})
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.mapSize.set(2048,2048)
    key.shadow.bias=-.00012
    key.shadow.normalBias=.009
    this.sun=key
    const geometry=new T.PlaneGeometry(180,180).rotateX(-Math.PI/2)
    const floor=this.floor=new T.Mesh(geometry,deck())
    const shade=this.shade=new T.Mesh(geometry,new T.ShadowMaterial({opacity:.68,depthWrite:false}))
    floor.material.uniforms.radius.value=field?r*.58:firebat?1.96:1.12
    this.singleExtent=r
    this.singleRadius=floor.material.uniforms.radius.value
    floor.material.uniforms.many.value=Number(field)
    shade.receiveShadow=true
    floor.renderOrder=-3
    shade.renderOrder=-2
    scene.add(floor,shade)
  }
  setPaired(active){
    if(!!this.paired===active)return
    this.paired=active
    const extent=active?5.3:this.singleExtent
    const camera=this.sun.shadow.camera
    Object.assign(camera,{left:-extent,right:extent,bottom:-extent,top:extent})
    camera.updateProjectionMatrix()
    this.floor.material.uniforms.radius.value=active?3.55:this.singleRadius
  }
  dispose(){
    this.sun.shadow.dispose()
    this.reflection.dispose()
    this.floor.geometry.dispose()
    this.floor.material.dispose()
    this.shade.material.dispose()
  }
}
