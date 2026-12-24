import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {GHOST, ghostDirection} from '../../units/ghost.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

// One draw call for the selected squad. Leave the close blind zone unpainted.
const slices=32, bands=18, stride=(slices+1)*(bands+1)
const vertexShader=`
  attribute vec4 status;
  varying vec4 state;
  varying vec2 polar;
  void main(){
    polar=uv;
    state=status;
    vec3 transformed=position;
    #include <project_vertex>
  }
`
const fragmentShader=`
  uniform float innerRadius,outerRadius,soloSight,halfArc,density;
  varying vec4 state;
  varying vec2 polar;
  void main(){
    float radius=mix(innerRadius,outerRadius,polar.y);
    float angle=(polar.x*2.-1.)*halfArc;
    float across=radius*angle;
    float aa=max(.38,.5*(fwidth(radius)+radius*fwidth(angle)));
    float rim=(outerRadius-radius)/aa;
    float blind=(radius-innerRadius)/aa;
    float flank=(halfArc-abs(angle))*radius/aa;
    float edge=min(rim,min(blind,flank));
    float border=1.-smoothstep(1.,2.2,edge);
    float signal=1.-smoothstep(.28,.38,abs(fract(across/14.)-.5));
    float ticks=step(.78,fract(polar.x*16.+.89))*(1.-smoothstep(4.,7.,rim));
    float sight=abs(angle-state.z)*radius/aa;
    float line=(1.-smoothstep(.4,1.28,sight))*smoothstep(0.,.16,polar.y);
    float mark=abs(radius-innerRadius-30.+.75*abs(across))/aa;
    float chevron=(1.-smoothstep(.8,2.45,mark))*(1.-smoothstep(9.,12.,abs(across)));
    vec3 color=state.x<.5?vec3(.21,.86,1.):vec3(.38,.99,.75);
    float alpha=(state.x<.5?.17:.085)*density;
    float ink=max(border,ticks);
    // The last band is still in range, but spotting there needs other
    // vision. Keep a single solid outer limit and leave the blind zone clear.
    float beyondSight=smoothstep(soloSight-aa,soloSight+aa,radius);
    float stripe=.5+.5*cos((across+radius)*.48);
    alpha+=beyondSight*smoothstep(.48,.9,stripe)*.14*density;
    ink=max(ink,1.-smoothstep(1.8,3.4,rim));
    if(blind<3. && flank>2.){
      color=vec3(1.,.65,.18);
      ink*=signal;
    }
    if(state.x==1. || state.x==3.){
      float filled=1.-smoothstep(state.y-.003,state.y+.003,polar.x);
      if(rim<6.) ink=max(ink*.4,filled);
      color=mix(vec3(.48,.53,.6),color,filled);
      if(state.x==3.) color=vec3(.94,.69,.34);
    }
    if(state.w>0.){
      float fill=1.-smoothstep(state.w-.005,state.w+.005,polar.y);
      color=mix(color,vec3(1.,.85,.37),fill*line);
      ink=max(ink,line*(.36+fill*.64));
    }
    ink=max(ink,chevron);
    alpha=max(alpha,ink*(state.x<.5?.96:.84)*max(.64,sqrt(density)));
    gl_FragColor=vec4(color,alpha);
  }
`

function build(capacity){
  const geometry=new T.BufferGeometry()
  const indices=[],uv=[]
  for(let n=0;n<capacity;n++){
    for(let j=0;j<=bands;j++)for(let i=0;i<=slices;i++){
      uv.push(i/slices,j/bands)
      if(j===bands||i===slices)continue
      const a=n*stride+j*(slices+1)+i,b=a+slices+1
      indices.push(a,a+1,b,b,a+1,b+1)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  for(const [key,size] of [['position',3],['status',4]]){
    geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(size*capacity*stride),size).setUsage(T.DynamicDrawUsage))
  }
  return geometry
}

export class GhostGuide {
  constructor(scene){
    this.scene=scene
  }
  reserve(count){
    if(!this.mesh){
      const material=applyTacticalGroundDepthBias(new T.ShaderMaterial({
        uniforms:{innerRadius:{value:GHOST.minRange},outerRadius:{value:GHOST.range},
          soloSight:{value:D.sc2_ghost.sight},halfArc:{value:GHOST.halfAngle},density:{value:1}},
        vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
      }),6.8)
      const mesh=this.mesh=new T.Mesh(build(T.MathUtils.ceilPowerOfTwo(count)),material)
      mesh.name='ghost.watch-sectors'
      mesh.frustumCulled=false
      mesh.renderOrder=RENDER_ORDER.GROUND_GUIDE
      this.scene.add(mesh)
    }else if(this.mesh.geometry.attributes.position.count<count*stride){
      this.mesh.geometry.dispose()
      this.mesh.geometry=build(T.MathUtils.ceilPowerOfTwo(count))
    }
  }
  draw(selection,cursor,heightAt){
    if(this.mesh)this.mesh.visible=false
    const standing=cursor?selection.filter(e=>e.team===0 && e.ghostKit && !e.ghost):[]
    const yaw=cursor?ghostDirection(standing,cursor.x,cursor.y):undefined
    const sectors=selection.filter(e=>e.team===0 && (e.ghost || (yaw!==undefined && e.ghostKit)))
    if(!sectors.length)return
    this.reserve(sectors.length)
    const {mesh}=this
    mesh.visible=true
    mesh.material.uniforms.density.value=1/Math.sqrt(sectors.length)
    const {position,status}=mesh.geometry.attributes
    let k=0
    for(const e of sectors){
      const g=e.ghost,dir=g?.direction??yaw
      const mode=!g?0:g.phase==='deploy'?1:g.phase==='prone'?2:3
      const progress=mode===3?1-g.progress:g?.progress??0
      const aim=g?Math.atan2(Math.sin(g.aim-dir),Math.cos(g.aim-dir)):0
      for(let i=0;i<=slices;i++){
        const angle=dir+(i/slices*2-1)*GHOST.halfAngle
        const dx=Math.cos(angle),dy=Math.sin(angle)
        for(let j=0;j<=bands;j++){
          const r=GHOST.minRange+(GHOST.range-GHOST.minRange)*j/bands
          const x=e.x+dx*r,y=e.y+dy*r
          const at=k+j*(slices+1)+i
          position.setXYZ(at,x,(heightAt?.(x,y)??0)+1.45,y)
          status.setXYZW(at,mode,progress,aim,g?.focus??0)
        }
      }
      k+=stride
    }
    position.needsUpdate=status.needsUpdate=true
    mesh.geometry.setDrawRange(0,sectors.length*bands*slices*6)
  }
  dispose(){
    if(!this.mesh)return
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh=null
  }
}
