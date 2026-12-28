// Tabletop-scale feedback from the same detached snapshots as the menu.
// No separate timers, lights, simulation or object per shot.
import * as T from 'three'
import {fireProfile} from '../../../../../units/firebat.ts'
import {randomStream} from './workshop.mjs'

const up=new T.Vector3(0,1,0)
const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2)
const amber=0xff8c28, white=0xffe39f, soul=0x49ef93, mint=0x52ffdc
const lavender=0xaf73ff

// The geometry batches are normal members of the scene graph, so
// releaseGraphs disposes both their instance buffers and shader materials.
function batch(parent,geometry,limit,shape){
  const gain=new T.InstancedBufferAttribute(new Float32Array(limit),1)
  geometry.setAttribute('power',gain.setUsage(T.DynamicDrawUsage))
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    defines:{[shape]:1},
    vertexShader:`
      attribute float power;
      varying vec3 lightColor;
      varying vec2 coord;
      void main(){
        lightColor=instanceColor*power;
        coord=uv;
        // The overview spans ~19 m vertically and the close-up ~6 m.
        // Widen hot points, never the flight path or stream length.
        float distant=1.-smoothstep(.12,.33,abs(projectionMatrix[1].y));
        #if defined(AURA) || defined(FLASH)
          vec4 origin=modelViewMatrix*instanceMatrix[3];
          vec2 size=vec2(instanceMatrix[0].x,instanceMatrix[1].y)*length(modelViewMatrix[0].xyz);
          #ifdef FLASH
            size*=1.+1.12*distant;
            lightColor*=1.+.35*distant;
          #endif
          origin.xy+=position.xy*size;
          gl_Position=projectionMatrix*origin;
        #else
          vec3 p=position;
          #ifdef STREAK
            p.xz*=1.+.66*distant;
          #endif
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
        #endif
      }`,
    fragmentShader:`
      varying vec3 lightColor;
      varying vec2 coord;
      void main(){
        float mask=1.;
        vec3 color=lightColor;
        #ifdef AURA
          vec2 d=coord*2.-1.;
          mask=pow(max(0.,1.-dot(d,d)),3.);
        #endif
        #ifdef FLASH
          vec2 d=coord*2.-1.;
          float r2=dot(d,d);
          vec2 ray=abs(mat2(.866,.5,-.5,.866)*d);
          float streak=exp(-32.*min(ray.x,ray.y))*(1.-smoothstep(.06,.98,r2));
          float core=exp(-38.*r2);
          mask=.34*exp(-5.6*r2)+core+.7*streak;
          color+=vec3(0.,.38,.13)*lightColor.r*core;
        #endif
        gl_FragColor=vec4(color,mask);
      }`
  })
  const group=new T.InstancedMesh(geometry,material,limit)
  group.name='Mini battle / '+shape
  group.count=0
  group.frustumCulled=false
  group.userData.dynamic=true
  group.renderOrder=6
  const transform=new T.Object3D(),color=new T.Color()
  group.setColorAt(0,color)
  group.instanceColor.setUsage(T.DynamicDrawUsage)
  group.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(group)
  return {
    begin(){group.count=0},
    put(at,rotation,w,h,d,tint,power){
      if(power<=0||group.count>=limit)return
      const i=group.count++
      transform.position.copy(at)
      transform.quaternion.copy(rotation)
      transform.scale.set(w,h,d)
      transform.updateMatrix()
      group.setMatrixAt(i,transform.matrix)
      group.setColorAt(i,color.setHex(tint))
      gain.setX(i,power)
    },
    submit(){
      group.visible=group.count!==0
      if(!group.visible)return
      group.instanceMatrix.needsUpdate=group.instanceColor.needsUpdate=gain.needsUpdate=true
    }
  }
}

// A continuous ribbon per nozzle avoids a white additive hotspot when
// adjacent jets overlap. The gradient, tip breakup and narrow hot centre
// travel along the stream rather than scaling with the camera distance.
function jets(parent){
  const geometry=new T.PlaneGeometry(1,2,32,1)
  const material=new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true,
    uniforms:{clock:{value:0}},
    vertexShader:`
      uniform float clock;
      varying vec2 flow;
      varying float phase, intensity;
      void main(){
        phase=instanceColor.r;
        intensity=instanceColor.g;
        float u=uv.x;
        vec4 origin=modelViewMatrix*instanceMatrix[3];
        vec3 axis=mat3(modelViewMatrix)*instanceMatrix[0].xyz;
        vec2 side=vec2(-axis.y,axis.x)/max(.0001,length(axis.xy));
        float width=length(mat3(modelViewMatrix)*instanceMatrix[1].xyz);
        width*=1.+.48*(1.-smoothstep(.12,.33,abs(projectionMatrix[1].y)));
        float curl=phase+u*13.-clock*16.;
        float wave=.32*sin(curl)+.18*sin(2.62*curl+phase);
        float radius=.28+sin(2.66*u)*(.72+.19*cos(1.75*curl));
        vec4 p=origin+vec4(u*axis,0.);
        p.xy+=side*width*(wave*u+position.y*radius);
        flow=vec2(u,position.y);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float clock;
      varying vec2 flow;
      varying float phase, intensity;
      void main(){
        float u=flow.x,v=flow.y;
        float ripple=sin(23.*u+phase-clock*23.+v*4.);
        float strand=sin(37.*u+v*12.-clock*29.);
        float d=abs(v+.09*ripple+.08*strand);
        float tail=u+.055*ripple+.024*strand;
        float core=1.-smoothstep(.06,.54,d+.41*u);
        vec3 gold=mix(vec3(.76,.041,.002),vec3(1.51,.32,.012),1.-smoothstep(.22,.9,d));
        vec3 heat=mix(gold,vec3(2.64,1.36,.26),core);
        vec3 blue=mix(vec3(.31,.019,.52),vec3(.025,.15,1.13),smoothstep(.69,.91,tail));
        float a=1.-smoothstep(.57,.99,d+.1*strand);
        a*=1.-smoothstep(.71,1.01,tail);
        gl_FragColor=vec4(mix(heat,blue,smoothstep(.55,.80,tail)),a*.94*intensity);
      }`
  })
  const mesh=new T.InstancedMesh(geometry,material,12)
  mesh.name='Mini battle / paired fire jets'
  mesh.count=0
  mesh.frustumCulled=false
  mesh.userData.dynamic=true
  mesh.renderOrder=5
  const matrix=new T.Matrix4(),axis=new T.Vector3(),lateral=new T.Vector3(),params=new T.Color()
  mesh.setColorAt(0,params)
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(mesh)
  return {
    begin(){mesh.count=0},
    put(a,b,normal,width,phase,power,time){
      if(mesh.count===mesh.instanceMatrix.count)return
      const i=mesh.count++
      matrix.makeBasis(axis.subVectors(b,a),lateral.copy(normal).multiplyScalar(width),up)
      mesh.setMatrixAt(i,matrix.setPosition(a))
      mesh.setColorAt(i,params.setRGB(phase,power,0))
      material.uniforms.clock.value=time
    },
    submit(){
      mesh.visible=mesh.count>0
      if(mesh.visible)mesh.instanceColor.needsUpdate=mesh.instanceMatrix.needsUpdate=true
    }
  }
}

export function createMiniFx(parent,toPoint){
  const halos=batch(parent,new T.PlaneGeometry(),224,'AURA')
  const flashes=batch(parent,new T.PlaneGeometry(),108,'FLASH')
  const trails=batch(parent,new T.OctahedronGeometry(1),288,'STREAK')
  const rings=batch(parent,new T.RingGeometry(.89,1,28),28,'RING')
  const cores=batch(parent,new T.IcosahedronGeometry(1,1),110,'CORE')
  const flames=jets(parent)
  const batches=[halos,flashes,trails,rings,cores,flames]
  const axis=new T.Vector3(),mid=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3()
  const rotation=new T.Quaternion(),identity=new T.Quaternion()
  const random=randomStream(11473)
  const shots=Array.from({length:36},()=>({start:new T.Vector3(),end:new T.Vector3(),life:0}))
  const embers=Array.from({length:176},()=>({p:new T.Vector3(),v:new T.Vector3(),life:0}))
  const actors=new Map(),streams=[],links=[]
  let shotIndex=0,emberIndex=0,tick=-1,time=0,stale=0

  function glow(at,diameter,color,power){
    halos.put(at,identity,diameter,diameter,1,color,power)
  }
  function stroke(start,end,radius,color,power){
    axis.subVectors(end,start)
    const length=axis.length()
    if(length<.0001)return
    rotation.setFromUnitVectors(up,axis.multiplyScalar(1/length))
    mid.lerpVectors(start,end,.5)
    trails.put(mid,rotation,radius,length*.5,radius,color,power)
  }
  function burst(f){
    const death=f.type==='blast'
    const spell=f.hitElement==='death'||(death&&f.team===1&&f.cause!=='fire')
    const pos=toPoint(f.x,f.y,death?.087:.108)
    for(let i=0;i<(death?11:3);i++){
      const part=embers[emberIndex++%embers.length]
      const angle=random()*Math.PI*2,speed=(death?.55:.25)*(.5+random())
      part.p.copy(pos)
      part.v.set(Math.cos(angle)*speed,speed*(.48+random()),Math.sin(angle)*speed)
      part.life=part.duration=(death?.39:.14)*(.7+random()*.63)
      part.flash=i===0
      part.death=death
      part.color=spell?(i%3?lavender:soul):i%3?white:amber
    }
  }
  function launch(f){
    if(!Number.isFinite(f.tx)||!Number.isFinite(f.ty))return
    const magic=f.team===1&&['wc_arrow','wc_blight','plasma'].includes(f.style)
    if(!magic&&f.style!=='gauss'&&f.weaponEffect!=='GuassRifle')return
    const s=shots[shotIndex++%shots.length]
    s.magic=magic
    s.start.copy(toPoint(f.x,f.y,magic?.172:.117))
    s.end.copy(toPoint(f.tx,f.ty,.098))
    const length=s.start.distanceTo(s.end)
    s.start.lerp(s.end,Math.min(.36,.074/Math.max(.001,length)))
    s.life=s.duration=magic?(f.travelSeconds||.32):.151
  }

  function accept(frame){
    if(frame.tick===tick)return
    tick=frame.tick
    stale=0
    streams.length=links.length=0
    actors.clear()
    for(const e of frame.entities)if(e.hp>0)actors.set(e.id,e)
    for(const e of actors.values()){
      const fire=e.firebat
      if(fire&&(fire.mode==='push'||fire.mode==='basic')){
        const {reach,halfWidth}=fireProfile(fire)
        const yaw=fire.yaw??e.angle,dx=Math.cos(yaw),dy=Math.sin(yaw)
        const p=toPoint(e.x,e.y,.136)
        const end=toPoint(e.x+dx*reach,e.y+dy*reach,.088)
        const normal=new T.Vector3(p.z-end.z,0,end.x-p.x).normalize()
        const width=toPoint(e.x-dy*halfWidth,e.y+dx*halfWidth,.136).distanceTo(p)
        streams.push({p,end,normal,width,heat:fire.heat,phase:e.id*.957,push:fire.mode==='push'})
      }
      const patient=actors.get(e.healingTarget)
      if(patient)links.push({source:toPoint(e.x,e.y,.144),target:toPoint(patient.x,patient.y,.101)})
    }
    // The fullscreen renderer shifts positions in its own pass. Retain only
    // the local vectors above, never the mutable snapshot or its arrays.
    actors.clear()
    for(const f of frame.fx){
      if(f.type==='shot')launch(f)
      if(f.type==='hit'||f.type==='blast')burst(f)
    }
  }

  // Each nozzle has an incandescent jet, a rolling orange core and blue
  // exhaust. The centre line is always bounded by the simulated fire cone.
  function plume(s,power){
    const {p,end,normal,heat,phase,push}=s
    const width=.022+Math.min(.16,s.width)*.08
    for(const side of push?[-1,1]:[1]){
      const offset=side*.054
      a.lerpVectors(p,end,.15).addScaledVector(normal,offset)
      b.copy(end).addScaledVector(normal,offset*1.23)
      b.y+=.034+.011*Math.sin(time*17+phase)
      flames.put(a,b,normal,width,phase+side*2.22,power,time)
      glow(a,.155,amber,.64*power)
      glow(mid.lerpVectors(a,b,.35),.24,0xff6409,(.21+.077*heat)*power)
    }
  }
  function heal(link,power){
    const {source,target}=link
    stroke(source,target,.009,mint,.87*power)
    const u=(time*1.3+source.z)%1
    a.lerpVectors(source,target,u)
    glow(a,.155,mint,power)
    a.copy(target)
    a.y-=.088
    rings.put(a,flat,.124,.124,1,soul,power*.76)
    glow(target,.38,soul,.27*power)
    a.copy(target)
    a.y+=.06+u*.13
    a.x+=.06
    const intensity=Math.sin(u*Math.PI)*power*1.6
    cores.put(a,identity,.036,.008,.008,soul,intensity)
    cores.put(a,identity,.008,.047,.008,soul,intensity)
  }
  function arc(v,s,u){
    v.lerpVectors(s.start,s.end,u)
    if(s.magic)v.y+=.19*u*(1-u)
  }
  function update(dt){
    time+=dt
    stale+=dt
    for(const group of batches)group.begin()
    const power=1-T.MathUtils.smoothstep(stale,.17,.4)
    if(power>0){
      for(const stream of streams)plume(stream,power)
      for(const link of links)heal(link,power)
    }
    for(const s of shots){
      if(s.life<=0)continue
      const age=s.duration-s.life
      const u=Math.min(1,(age+Math.min(.037,dt))/s.duration)
      arc(a,s,Math.max(0,u-(s.magic?.42:.58)))
      arc(b,s,u)
      const tint=s.magic?soul:amber
      stroke(a,b,s.magic?.018:.014,tint,s.magic?1.7:2.16)
      stroke(a,b,.007,s.magic?mint:white,1.44)
      const radius=s.magic?.034:.014
      cores.put(b,identity,radius,radius,radius,s.magic?mint:white,2)
      glow(b,s.magic?.162:.135,tint,s.magic?1.03:1.36)
      if(s.magic)glow(s.start,.098,tint,Math.max(0,1-age*15)*.89)
      else flashes.put(s.start,identity,.245,.245,1,amber,2.14*(1-T.MathUtils.smoothstep(age,.012,.096)))
      s.life-=dt
    }
    for(const e of embers){
      if(e.life<=0)continue
      const fraction=e.life/e.duration
      if(e.flash){
        if(e.color===amber){
          const diameter=e.death?.32:.191
          flashes.put(e.p,identity,diameter,diameter,1,amber,(e.death?1.87:1.26)*fraction*fraction)
        }else glow(e.p,e.death?.24:.096,e.color,(e.death?.84:.44)*fraction*fraction)
        if(e.death){
          const radius=.04+.19*(1-fraction)
          a.copy(e.p);a.y-=.07
          rings.put(a,flat,radius,radius,1,e.color,fraction*fraction)
        }
      }else{
        a.copy(e.p).addScaledVector(e.v,-.072)
        stroke(a,e.p,e.death?.011:.008,e.color,fraction*1.87)
        e.v.y-=dt*2.7
        e.p.addScaledVector(e.v,dt)
      }
      e.life-=dt
    }
    for(const group of batches)group.submit()
  }
  return {accept,update}
}
