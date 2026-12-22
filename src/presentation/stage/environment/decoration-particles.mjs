import * as T from 'three'

// One camera-facing batch per active layer. Centres are in the same space as
// the terrain (or the isolated model on the GM turntable), with real depth.
const limit=384
const turn=Math.PI*2
const palette={
  vent:new T.Color(0xb4cbd1),mist:new T.Color(0xabdbbf),
  spore:new T.Color(0xd6ff91),pollen:new T.Color(0xffdb7c),ember:new T.Color(0xff934a)
}
const vertexShader=`
  attribute vec3 origin,tint;
  attribute vec4 shape;
  varying vec2 disc,quad;
  varying vec4 ink;
  varying float vapor;
  void main(){
    vec4 p=modelViewMatrix*vec4(origin,1.);
    p.xy+=position.xy*shape.x*length(modelMatrix[0].xyz);
    float s=sin(shape.z),c=cos(shape.z);
    quad=position.xy;
    disc=mat2(c,s,-s,c)*quad;
    ink=vec4(tint,shape.y);
    vapor=shape.w;
    gl_Position=projectionMatrix*p;
  }`
const fragmentShader=`
  varying vec2 disc,quad;
  varying vec4 ink;
  varying float vapor;
  void main(){
    vec2 d=disc;
    // Clip in the unrotated local frame, independent of the curl pattern.
    float r=length(quad);
    if(r>=1.)discard;
    float alpha;
    vec3 light=ink.rgb;
    if(vapor>.5){
      vec2 curl=sin(7.*d.yx+sin(d*5.));
      float density=length(d+.105*curl);
      alpha=(1.-smoothstep(.06,1.,density))*(1.-smoothstep(.74,1.,r));
      light*=.89+.11*curl.x;
    }else{
      float core=1.-smoothstep(.16,.55,length(d*vec2(1.25,.94)));
      alpha=.29*(1.-smoothstep(0.,1.,r))+.71*core;
      light*=1.+core*.63;
    }
    gl_FragColor=vec4(light,alpha*ink.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class DecorationParticles {
  constructor(root){
    const g=new T.InstancedBufferGeometry()
    g.setIndex([0,1,2,0,2,3])
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    for(const [name,n] of [['origin',3],['shape',4],['tint',3]]){
      g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*n),n).setUsage(T.DynamicDrawUsage))
    }
    this.mesh=new T.Mesh(g,new T.ShaderMaterial({
      vertexShader,fragmentShader,transparent:true,depthTest:true,depthWrite:false,
    }))
    this.mesh.name='environment.decorations.air'
    this.mesh.frustumCulled=false
    this.mesh.visible=false
    root.add(this.mesh)
    this.begin()
  }
  begin(){this.mesh.geometry.instanceCount=0}
  finish(){
    const g=this.mesh.geometry
    this.mesh.visible=g.instanceCount>0
    if(this.mesh.visible)for(const name of ['origin','shape','tint']){
      const a=g.attributes[name]
      a.clearUpdateRanges()
      a.addUpdateRange(0,g.instanceCount*a.itemSize)
      a.needsUpdate=true
    }
  }
  // A short jet entrains a wider, slower cloud. Free motes keep their own
  // launch position and drift after the cap or valve has sprung back.
  emit(socket,time,span,wind){
    const {kind,point,normal,born,seed,amount,drift}=socket
    const spores=kind==='spore',steam=kind==='vent',hot=kind==='ember'
    const g=this.mesh.geometry,{origin,shape,tint}=g.attributes
    const n=steam?6:spores?12:hot?5:7
    const size=span*amount
    for(let i=0;i<n&&g.instanceCount<limit;i++){
      const fog=steam||(spores&&i<3)
      const launch=born+i*(steam?.058:.018)
      const t=time-launch
      const angle=seed+i*2.39996
      const v=.5+.5*Math.sin(7.33*angle)
      const life=(fog?(steam?1.46:.88):hot?1.02:1.84)*(.77+.36*v)
      if(t<=0||t>=life)continue
      const u=t/life,drag=1-Math.exp(-3.1*t)
      const jet=size*drag*(steam?.14:hot?.108:.084)*(.78+.38*v)
      const spread=size*(fog?.061:.159)*drag*(.37+.63*v)
      const lift=size*t*(fog?.115:hot?.21-.14*t:.185-.059*t)*(.74+v*.44)
      const breeze=(t-drag/3.1)*size*.126
      const pulse=wind?.events.length?wind.particle(time,socket.xz,point.y-socket.base,launch,'dust'):null
      const j=g.instanceCount++
      origin.setXYZ(j,
        point.x+normal.x*jet+spread*Math.cos(angle+u*.58)+drift.x*breeze+(pulse?.x??0),
        point.y+normal.y*jet+lift+(pulse?.y??0),
        point.z+normal.z*jet+spread*Math.sin(angle+u*.58)+drift.z*breeze+(pulse?.z??0))
      const alpha=T.MathUtils.smoothstep(u,0,.11)*(1-T.MathUtils.smoothstep(u,.38,1))
      const radius=size*(fog?.032+.096*u:(.013+.012*v)*(1-.35*u))
      // A signed 32-bit seed can be billions of radians. Reduce in JS
      // before the Float32 upload, preserving the sub-radian spin and
      // keeping the GPU sin/cos in range even on Metal's fast path.
      const spin=(angle+t*(v-.5)*2)%turn
      shape.setXYZW(j,radius,alpha*(fog?.32:.94),spin,fog?1:0)
      const color=palette[fog&&spores?'mist':kind]
      tint.setXYZ(j,color.r,color.g,color.b)
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
