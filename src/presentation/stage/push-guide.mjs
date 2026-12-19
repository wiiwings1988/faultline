import * as T from 'three'
import {RENDER_ORDER} from '../render-order.mjs'
import {FIREBAT,fireProfile,groupPushYaw} from '../../units/firebat.ts'

// One common bearing, individual origins and heat. A basic attack has a shorter
// reach, but aiming Q must already show the footprint of the next push.
export function pushLanes(selection,cursor) {
  if (!cursor) return null
  const units=selection.filter(e=>e.team===0 && e.firebat && !['vent','push'].includes(e.firebat.mode))
  const yaw=groupPushYaw(units,cursor.x,cursor.y)
  if (yaw===null) return null
  const lanes=units.map(({x,y,firebat})=>{
    const {reach,halfWidth}=fireProfile({...firebat,mode:'push'})
    return {x,y,reach,halfWidth}
  })
  return {yaw,lanes}
}

const vertexShader=`
  attribute float laneId;
  flat out int tile;
  varying vec2 ground;
  void main(){
    tile=int(laneId);
    ground=position.xz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`

// Shade the union once. Inside an overlap only the deepest covering tile
// contributes. Outside every trapezoid there is no fill, even between units.
const fragmentShader=`
  uniform highp sampler2D lanes;
  uniform int count;
  uniform vec2 axis;
  uniform float seconds, originRatio, minOriginHalfWidth;
  flat in int tile;
  varying vec2 ground;
  float ink(float x,float width,float aa){
    return 1.-smoothstep(width-aa,width+aa,abs(x));
  }
  void main(){
    vec2 side=vec2(-axis.y,axis.x);
    float px=clamp(length(fwidth(ground))*.62,.38,2.5);
    float edge=-1e6,arrow=0.,tail=0.,haze=0.,shadow=0.;
    float sweep=fract(seconds*.92);
    float pulse=.62+.38*sin(sweep*3.14159);
    float nose=0.,rim=0.,along=0.,across=0.;
    int owner=-1;
    for(int i=0;i<count;i++){
      vec4 lane=texelFetch(lanes,ivec2(i,0),0);
      vec2 delta=ground-lane.xy;
      float x=dot(delta,axis), y=dot(delta,side), a=abs(y);
      float u=x/lane.z, w=mix(max(minOriginHalfWidth,lane.w*originRatio),lane.w,u);
      float inside=min(min(x,lane.z-x),w-a);
      if(inside < -px) continue;
      if(inside>edge){
        edge=inside; owner=i; nose=lane.z-x; rim=w-a; along=x; across=y;
      }
      // A short paired chevron in each lane, followed by a faint travelling wake.
      float shaft=x-51.-sweep*41.+a*.78;
      float mark=max(ink(shaft,2.,px),.78*ink(shaft+7.,1.35,px));
      arrow=max(arrow,mark*(1.-smoothstep(7.,9.,a))*pulse);
      shadow=max(shadow,ink(shaft+3.,7.,3.)*(1.-smoothstep(7.,11.,a))*pulse);
      tail=max(tail,ink(y,1.05,px)*smoothstep(23.,37.,x)*(1.-smoothstep(42.,57.,x)));
      float flame=sin(y*.74+sin(x*.11-seconds*6.+y*.3)+seconds*2.)*.5+.5;
      float flow=fract(x*.018-seconds*.85+flame*.18);
      haze=max(haze,smoothstep(.0,.4,u)*(1.-smoothstep(.6,1.,u))*
                    max(0.,1.-a/max(1.,w))*(.25+.75*flame)*flow);
    }
    if(owner!=tile || edge<=0.) discard;
    // Dark keyline for the coordinate floor, pale inset metal against basalt.
    float border=1.-smoothstep(3.25*px,4.85*px,edge);
    float ruler=ink(mod(along+8.,16.)-8.,1.05*px,.72*px);
    float tick=ruler*(1.-smoothstep(5.*px,7.*px,edge))*step(20.,along);
    float strip=ink(edge-2.05*px,1.03*px,.82*px);
    float segment=max(smoothstep(2.5,4.5,mod(along,16.)),step(nose,8.));
    float corner=(1.-smoothstep(6.,8.,rim))*(1.-smoothstep(11.,13.,nose));
    float end=(1.-smoothstep(3.*px,4.5*px,nose))*max(.25,1.-smoothstep(3.,5.,abs(across)));
    float accent=max(corner,end);
    float line=max(strip*segment,tick);
    vec3 color=mix(vec3(.035,.31,.58),vec3(.13,.78,.96),haze);
    color=mix(color,vec3(.026,.115,.175),border);
    color=mix(color,vec3(.48,.91,1.),line);
    color=mix(color,vec3(1.,.74,.32),accent*max(strip,ink(nose-2.*px,1.4*px,.65*px)));
    float signal=max(arrow,tail*.67);
    color=mix(color,vec3(.025,.19,.28),shadow*.76);
    color=mix(color,vec3(.91,1.,1.),signal);
    float alpha=max(.37+.4*haze,max(border*.96,max(line,max(shadow*.7,signal))));
    gl_FragColor=vec4(color,alpha*smoothstep(0.,.85*px,edge));
  }
`

// Tile each source independently so a dispersed selection never needs a
// map-sized overlay. The grid follows surface height; actors still occlude it.
const columns=12,rows=8,vertices=(columns+1)*(rows+1)
function sheet(capacity) {
  const geometry=new T.BufferGeometry()
  const indices=[],ids=new Float32Array(capacity*vertices)
  for(let n=0;n<capacity;n++){
    ids.fill(n,n*vertices,(n+1)*vertices)
    for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
      const a=n*vertices+j*(columns+1)+i,b=a+columns+1
      indices.push(a,b,a+1,a+1,b,b+1)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('laneId',new T.BufferAttribute(ids,1))
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(capacity*vertices*3),3).setUsage(T.DynamicDrawUsage))
  return geometry
}

export class PushGuide {
  uniforms={
    lanes:{value:null},count:{value:0},originRatio:{value:FIREBAT.originRatio},
    minOriginHalfWidth:{value:FIREBAT.minOriginHalfWidth},
    axis:{value:new T.Vector2()},seconds:{value:0}
  }
  constructor(scene) {
    const material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader,fragmentShader,
      transparent:true,depthWrite:false})
    this.mesh=new T.Mesh(new T.BufferGeometry(),material)
    this.mesh.name='firebat.push-preview'
    this.mesh.renderOrder=RENDER_ORDER.GROUND_GUIDE
    this.mesh.visible=this.mesh.frustumCulled=false
    scene.add(this.mesh)
  }
  reserve(count) {
    const tex=this.uniforms.lanes
    if(tex.value && tex.value.image.width>=count) return
    const capacity=T.MathUtils.ceilPowerOfTwo(count)
    tex.value?.dispose()
    tex.value=new T.DataTexture(new Float32Array(capacity*4),capacity,1,T.RGBAFormat,T.FloatType)
    this.mesh.geometry.dispose()
    this.mesh.geometry=sheet(capacity)
  }
  draw(selection,cursor,time,heightAt) {
    const aim=pushLanes(selection,cursor)
    this.mesh.visible=!!aim
    if(!aim) return
    const {yaw,lanes}=aim,c=Math.cos(yaw),s=Math.sin(yaw)
    this.reserve(lanes.length)
    const {uniforms,mesh}=this
    uniforms.axis.value.set(c,s)
    uniforms.count.value=lanes.length
    uniforms.seconds.value=time
    const texture=uniforms.lanes.value
    const positions=mesh.geometry.attributes.position
    let k=0
    lanes.forEach(({x,y,reach,halfWidth},index)=>{
      texture.image.data.set([x,y,reach,halfWidth],4*index)
      for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
        const f=i/columns*reach,l=(2*j/rows-1)*halfWidth
        const X=x+c*f-s*l,Z=y+s*f+c*l
        positions.setXYZ(k++,X,1.45+(heightAt?.(X,Z)??0),Z)
      }
    })
    positions.needsUpdate=texture.needsUpdate=true
    mesh.geometry.setDrawRange(0,lanes.length*columns*rows*6)
  }
  dispose() {
    this.uniforms.lanes.value?.dispose()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
