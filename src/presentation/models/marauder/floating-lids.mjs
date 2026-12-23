// 04A • Four corner stops travel along the launcher rails. The unbroken
// silver plate is suspended clear of the stops, including at minimum lift.
// Coordinates are local to the box mouth (+Y is the launch direction).
import {
  BufferGeometry, Color, Float32BufferAttribute, MathUtils, Mesh,
  MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, Vector2,
} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const {smoothstep}=MathUtils
const stowed=.064,travel=.065,pulse=.31
let hardware,users=0

// One indexed mesh per side, shared between all wearers. The moving surface
// is tagged so the same hover and aperture can be applied in the depth pass.
function cassette(){
  const vertices=[],paint=[],layer=[],indices=[]
  function panel(points,color,mirror){
    const first=vertices.length/3,base=new Color(color)
    for(const point of points){
      vertices.push(...point)
      paint.push(base.r,base.g,base.b)
      layer.push(mirror)
    }
    for(let i=2;i<points.length;i++)indices.push(first,first+i-1,first+i)
  }
  // Each row supplies axial displacement, width, depth, chamfer and
  // optional radial shift. The positive quadrant axis bisects a corner.
  function casting(rows,color,mirror=0,x=0,z=0){
    const c=mirror?1:z*Math.SQRT1_2,s=mirror?0:x*Math.SQRT1_2
    let last
    for(const [h,w,d,k,r=0] of rows){
      const a=w*.5,b=d*.5
      const outline=k?[[-a+k,b],[a-k,b],[a,b-k],[a,-b+k],[a-k,-b],[-a+k,-b],[-a,-b+k],[-a,b-k]]
        :[[-a,b],[a,b],[a,-b],[-a,-b]]
      const points=outline.map(([u,v])=>[c*u+s*(v+r),h,-s*u+c*(v+r)])
      if(last){
        for(let i=0;i<points.length;i++){
          const j=(i+1)%points.length
          panel([last[i],last[j],points[j],points[i]],color,mirror)
        }
      }else panel(points.slice().reverse(),color,mirror)
      last=points
    }
    panel(last,color,mirror)
  }
  casting([[-.009,.256,.256,.046],[-.004,.270,.270,.050],
    [.004,.270,.270,.050],[.009,.256,.256,.046]],0xd4dfef,1)
  for(const x of [-1,1])for(const z of [-1,1]){
    // Keep the outer stop and the mirror bevels. Square shafts and brass
    // tips keep both armour variants within the 14k field budget.
    casting([[-.154,.020,.015,0,.139],[-.049,.020,.015,0,.139]],0x89909b,0,x,z)
    casting([[-.058,.034,.030,.005,.139],[-.053,.051,.042,.007,.146],
      [-.034,.051,.042,.007,.146],[-.031,.046,.037,.006,.146]],0x464b52,0,x,z)
    casting([[-.047,.032,.012,0,.169],[-.030,.032,.012,0,.169]],0xe2a057,0,x,z)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(vertices,3))
  g.setAttribute('color',new Float32BufferAttribute(paint,3))
  g.setAttribute('floatingPlate',new Float32BufferAttribute(layer,1))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  g.boundingSphere.radius+=.008
  return g
}

const plateVertex=/* glsl */`
attribute float floatingPlate;
uniform float lidHover;
varying vec3 lidFrame;
`
const plateMove=/* glsl */`
  lidFrame=vec3(position.xz,floatingPlate);
  transformed.y+=floatingPlate*lidHover;
`

const optics=/* glsl */`
varying vec3 lidFrame;
uniform float lidClock,lidOpen,lidAge;
uniform vec2 lidCell,lidSpacing;

// A rounded square port. A live launch expands just its own opening.
float lidBox(vec2 a){
  vec2 q=abs(a);
  return max(q.x,q.y)+.25*max(0.,.014-abs(q.x-q.y));
}
float lidGap(vec2 p){
  float gap=lidBox(abs(p)-lidSpacing);
  float heat=1.-smoothstep(.07,.56,lidAge);
  float activePort=lidBox(p-lidCell)-.014*heat;
  return min(gap,activePort)-.034*lidOpen;
}
`
const cutout=/* glsl */`
  if(lidFrame.z>.5 && lidOpen>.001 && lidGap(lidFrame.xy)<0.)discard;
`

// The reflection contains an analytic distant sky only, never a screen
// sample. Its black horizon remains readable on a ten-pixel cap at 40°.
const silver=/* glsl */`
vec3 lidMetal(vec3 ray,vec2 uv,float px,float clock){
  float az=atan(ray.x,ray.z+.00001);
  float ripple=sin(3.5*uv.x+2.2*uv.y-1.87*clock)+.54*sin(4.1*uv.y+1.31*clock);
  float bank=.23*sin(2.*az)+.30*ray.y+.076*ripple;
  float h=uv.y+.32*uv.x+bank+.068*sin(3.*uv.x+clock);
  float w=max(.032,.56*px);
  vec3 ground=mix(vec3(.002,.004,.009),vec3(.047,.074,.13),smoothstep(.03,.92,h));
  vec3 sky=mix(vec3(1.04,1.19,1.30),vec3(.13,.21,.33),smoothstep(.0,.89,-h));
  vec3 c=mix(sky,ground,smoothstep(-w,w,h));
  float cloud=(h+.48+.17*uv.x-.065*ripple)/(.11+.37*px);
  float glint=(h-.69+.09*ripple)/(.062+.27*px);
  return c+vec3(.81,.93,1.)*(1.10*exp(-cloud*cloud)+.63*exp(-glint*glint));
}
`
const surface=/* glsl */`
  vec2 lidUV=lidFrame.xy/.135;
  float lidPx=min(.42,max(length(dFdx(lidUV)),length(dFdy(lidUV))));
  ${cutout}
  if(lidFrame.z>.5){
    vec2 at=(lidFrame.xy-lidCell)/.135;
    float wave=lidBox(at);
    float life=1.-smoothstep(.36,1.,lidAge);
    vec2 bands=vec2(wave-.32-lidAge*1.70)+vec2(0.,.28);
    float width=max(.043,lidPx*.56);
    vec2 highs=exp(-bands*bands/(width*width));
    float crest=life*dot(highs,vec2(1.,.65));
    float fold=life*dot(highs*bands/width,vec2(1.,.8));
    vec3 ray=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
    vec3 sky=lidMetal(ray,lidUV+.27*fold*at,lidPx,lidClock);
    #if NUM_HEMI_LIGHTS > 0
      sky*=clamp(vec3(.61)+.36*hemisphereLights[0].skyColor,vec3(.66),vec3(1.28));
    #endif
    // The chamfer is part of the uninterrupted mirror, without enamel.
    vec2 edgeDist=abs(lidUV);
    float edge=max(max(edgeDist.x,edgeDist.y),(edgeDist.x+edgeDist.y+.26)*.707107);
    float lip=smoothstep(.902-.38*lidPx,.985,edge);
    float well=(1.-smoothstep(.0,.004+.055*lidPx,lidGap(lidFrame.xy)))*lidOpen;
    float spark=exp(-10.*abs(wave-.36))*(1.-smoothstep(.03,.30,lidAge));
    outgoingLight=sky+min(outgoingLight,vec3(1.5))*.12;
    outgoingLight+=vec3(.76,.88,1.0)*(.78*lip+.57*well+1.52*crest);
    outgoingLight+=vec3(3.8,1.17,.23)*spark;
  }
`

function mountShader(material,uniforms,depth){
  material.customProgramCacheKey=()=>depth?'04a-lid-depth-v1':'04a-lid-silver-v1'
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=plateVertex+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n'+plateMove)
    // Keep the color pass's derivatives before the per-port discard.
    shader.fragmentShader=depth
      ?optics+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+cutout)
      :optics+silver+shader.fragmentShader.replace(
        '#include <opaque_fragment>',surface+'\n#include <opaque_fragment>')
  }
  return material
}

function makeLid(s,pod){
  const [x,y,z]=pod.cells[0]
  const u={lidClock:{value:0},lidHover:{value:0},lidOpen:{value:0},lidAge:{value:1},
    lidCell:{value:new Vector2()},lidSpacing:{value:new Vector2(Math.abs(x),Math.abs(z))}}
  const material=mountShader(new MeshStandardMaterial({
    vertexColors:true,roughness:.41,metalness:.65,
  }),u,false)
  hardware??=cassette()
  const mesh=new Mesh(hardware,material)
  mesh.name=s.sign<0?'04A.MirrorLid.R':'04A.MirrorLid.L'
  mesh.customDepthMaterial=mountShader(new MeshDepthMaterial({depthPacking:RGBADepthPacking}),u,true)
  mesh.position.copy(s.start)
  mesh.position.y+=y+stowed
  mesh.castShadow=true
  mesh.receiveShadow=true
  mesh.renderOrder=RENDER_ORDER.OPAQUE_WORLD
  mesh.raycast=()=>{}
  s.module.add(mesh)
  return {s,u,mesh,y0:mesh.position.y}
}

export class FloatingLids {
  constructor(rack){
    this.rack=rack
    this.parts=rack.sides.map(s=>makeLid(s,rack.pod))
    users++
  }
  update(time){
    const {opening,pod}=this.rack
    const extension=smoothstep(opening,.16,.94),open=smoothstep(opening,.37,.89)
    for(const {s,u,mesh,y0} of this.parts){
      let last=-Infinity,slot=0
      for(let i=0;i<s.cells.length;i++){
        const fired=s.cells[i].fired
        if(fired>last && fired<=time){last=fired;slot=i}
      }
      const clock=time+.92*s.sign
      const age=Math.min(1,(time-last)/pulse)
      mesh.position.y=y0+travel*extension
      u.lidClock.value=clock
      u.lidHover.value=.006*Math.sin(3.9*clock)-.004*(1-smoothstep(age,.0,.5))
      u.lidOpen.value=open
      u.lidAge.value=age
      const cell=pod.cells[slot]
      u.lidCell.value.set(s.sign*cell[0],cell[2])
    }
  }
  dispose(){
    if(!this.parts.length)return
    for(const {s,mesh} of this.parts){
      s.module.remove(mesh)
      mesh.customDepthMaterial.dispose()
      mesh.material.dispose()
    }
    this.parts.length=0
    if(--users===0){hardware.dispose();hardware=null}
  }
}
