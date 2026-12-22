import * as T from 'three'
import {wave,seeded} from '../terrain/surface.ts'
import {windShader} from '../weather/wind-shader.mjs'

// The short folded leaf of the soil study and the 03.3 four-segment reed
// share topology within a species. Root, shape, colour and wind phase belong
// to individual blades, so a clump is never tiled or rotated as one object.
const leafShape=[
  [0,0,0], [.29,-.87,0],[.29,0,1],[.29,.87,0],
  [.68,-.73,0],[.68,0,1],[.68,.73,0],[1,0,0]
]
const leafIndices=[0,2,1,0,3,2,1,2,4,4,2,5,2,3,5,5,3,6,4,5,7,5,6,7]
const reedShape=[],reedIndices=[]
for(let j=0;j<=7;j++){
  for(const side of [-1,1])reedShape.push([Math.min(j/4,1),side,Math.max(0,(j-4)/3)])
  const i=2*j
  if(j)reedIndices.push(i-2,i-1,i+1,i-2,i+1,i)
}

// Head and stem widths follow the original segmented shoreline. A reed
// without a spikelet folds its final three segments into its tip.
const reedCode=`
  float f=position.x,head=position.z;
  float spike=step(0.,form.w);
  float spread=form.x;
  float headHeight=head*spike;
  vec2 span=vec2(cos(form.y),sin(form.y));
  float w=spike>0.?(
    head>.9?.09:head>.6?1.22:head>.3?1.33:f>.9?.24:f>.6?.32:f>.4?.38:f>.1?.45:.37
  ):(f>.9?.03:f>.6?.47:f>.4?.79:f>.1?.80:.32);
  float height=lengthAlong*(f*(1.-.19*spread*f)+.29*headHeight);
  float along=abs(form.w)*(.078+spread*.65)*f*f;
  vec2 planar=stem.xy*along+span*(position.y*w*stem.w)+vec2(headHeight*1.3,0.);
  float lever=lengthAlong*(f*f+headHeight*.4);
  plantVary=vec3(f,headHeight,position.y);
`
const leafCode=`
  float f=position.x,rib=position.z;
  float along=f*lengthAlong;
  float width=position.y*stem.w;
  vec2 planar=stem.xy*along+vec2(-stem.y,stem.x)*(width+form.x*(f>.9?.16:sin(f*3.141593)));
  float height=f>.9?form.w:f>.6?form.y:f>.1?form.y*.78:0.;
  height+=rib*(.19+.19*stem.w);
  float lever=.32*form.y*f*f;
  plantVary=vec3(f,rib,position.y);
`
function bend(isReed){
  return `${windShader}
  attribute vec3 plantRoot;
  attribute vec4 stem,form;
  varying vec3 plantVary;
  vec3 stormBlade(){
    float lengthAlong=stem.z;
    ${isReed?reedCode:leafCode}
    float gust=envBase(plantRoot.xz),strength=clamp(gust/.78,0.,1.6);
    float load=min(.72,.08*min(strength,1.)+.86*(1.-exp(-max(0.,gust)*.9)));
    vec2 direction=envWind.xy,across=vec2(-direction.y,direction.x);
    float flutter=strength*.055*sin(envTime*6.2+form.z-dot(plantRoot.xz,direction)*.047);
    vec2 recoil=envSpring(plantRoot.xz,0.);
    recoil/=1.+length(recoil)/.48;
    planar+=lever*(direction*load+across*flutter+recoil);
    height-=lever*(.18*load+.42*load*load+.22*dot(recoil,recoil));
    return plantRoot+vec3(planar.x,height,planar.y);
  }`
}
const shadeReed=`
  vec3 petal=mix(vec3(.023,.039,.014),diffuseColor.rgb,plantVary.x);
  if(plantVary.y>.01)petal=mix(vec3(.74,.456,.152),vec3(.98,.81,.53),plantVary.y);
  diffuseColor.rgb=petal*(.72+.38*plantVary.x)*mix(vec3(1.),vec3(1.23,.98,.61),shoreArid*.68);
`
const shadeLeaf=`
  float rib=1.-smoothstep(.035,.18,abs(plantVary.z));
  float vein=1.-smoothstep(.025,.11,abs(fract(plantVary.x*6.5+abs(plantVary.z)*1.9)-.5));
  diffuseColor.rgb*=(.65+.54*smoothstep(0.,.64,plantVary.x))*(.88+plantVary.y*.22+rib*.08+vein*.04);
  diffuseColor.rgb*=mix(vec3(1.),vec3(1.24,.92,.73),shoreArid);
`

function warp(material,uniforms,isReed,colour){
  const vertices=bend(isReed)
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+vertices)
      .replace('#include <begin_vertex>','vec3 transformed=stormBlade();')
    if(!colour)return
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 plantVary;uniform float shoreArid,grassWet,grassSnow;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        ${isReed?shadeReed:shadeLeaf}
        diffuseColor.rgb*=1.-grassWet*.085;
        float frost=grassSnow*smoothstep(.52,1.,plantVary.x);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.73,.77),frost*${isReed?'.44':'.93'});
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 bladeN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(bladeN+mat3(viewMatrix)*vec3(0.,.42,0.));
      `)
  }
  material.customProgramCacheKey=()=>`storm.foliage.${isReed}.${colour}`
  return material
}

export function bladeMaterials(uniforms,isReed){
  const colour=warp(new T.MeshStandardMaterial({
    vertexColors:true,roughness:.88,metalness:.012,side:T.DoubleSide,shadowSide:T.DoubleSide
  }),uniforms,isReed,true)
  const depth=warp(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),uniforms,isReed,false)
  return {colour,depth,isReed,dispose(){colour.dispose();depth.dispose()}}
}

class Blades {
  roots=[];stems=[];forms=[];colours=[]
  add(x,y,z,angle,length,width,bend,arc,phase,taper,tone,gain){
    this.roots.push(x,y,z)
    this.stems.push(Math.cos(angle),Math.sin(angle),length,width)
    this.forms.push(bend,arc,phase,taper)
    this.colours.push(tone.r*gain,tone.g*gain,tone.b*gain)
  }
  mesh(parent,{colour,depth,isReed}){
    if(!this.roots.length)return
    const g=new T.InstancedBufferGeometry()
    const shape=isReed?reedShape:leafShape
    g.setAttribute('position',new T.Float32BufferAttribute(shape.flat(),3))
    g.setAttribute('normal',new T.Float32BufferAttribute(shape.flatMap(()=>[0,1,0]),3))
    g.setIndex(isReed?reedIndices:leafIndices)
    g.setAttribute('plantRoot',new T.InstancedBufferAttribute(new Float32Array(this.roots),3))
    g.setAttribute('stem',new T.InstancedBufferAttribute(new Float32Array(this.stems),4))
    g.setAttribute('form',new T.InstancedBufferAttribute(new Float32Array(this.forms),4))
    g.setAttribute('color',new T.InstancedBufferAttribute(new Float32Array(this.colours),3))
    g.instanceCount=this.roots.length/3
    g.boundingBox=new T.Box3().setFromBufferAttribute(g.attributes.plantRoot).expandByScalar(isReed?110:32)
    g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
    const mesh=new T.Mesh(g,colour)
    mesh.name=isReed?'storm.river.reeds':'storm.meadow.bent-leaves'
    mesh.castShadow=mesh.receiveShadow=true
    mesh.customDepthMaterial=depth
    parent.add(mesh)
    return {g,count:g.instanceCount,isReed}
  }
}

const green=[0x445b2b,0x485d2e,0x334628,0x4f602c,0x41572e,0x596332].map(c=>new T.Color(c))
const straw=[0xd9b45e,0x96ac53,0xbed37a,0xebce7b,0x779546].map(c=>new T.Color(c))
const turn=2*Math.PI

function shortPatch(b,r,x,z,sample){
  const azimuth=turn*wave(981,x/175,z/145)*1.7,extent=14+r()*31
  const tone=wave(174,x/108,z/165)
  for(let i=0;i<13;i++){
    const a=r()*turn,d=Math.sqrt(r())*extent
    const X=x+Math.cos(a)*d,Z=z+Math.sin(a)*d*.77
    const s=sample(X,Z)
    if(!s||s.ramp||!s.walk||s.grass<.025||r()>s.grass**.82)continue
    const edge=Math.min(1,s.grass*2.1),yaw=azimuth+(r()-.5)*(r()<.15?turn:1.65)
    const length=(8+r()*15)*(.69+.31*edge),width=(.72+r()*1.18)*(.77+.23*edge)
    const bend=(r()-.5)*length*.34,crest=(1.8+r()*4.5)*(.70+.3*edge)
    const colour=green[Math.floor((tone*.7+r()*.3)*green.length)]
    b.add(X,s.bed-.12,Z,yaw,length,width,bend,crest,r()*turn,.6+r()*1.6,colour,.85+r()*.33)
  }
}

function tuft(b,r,x,z,size,spikes,fieldAt){
  const blades=Math.round(11+r()*9)
  for(let i=0;i<blades;i++){
    const theta=turn*r(),spread=r()**.8
    const length=size*(.55+.68*r())*(1-.2*spread),width=(.57+r()*.87)*1.12
    const offset=size*.42*spread,X=x+Math.cos(theta)*offset,Z=z+Math.sin(theta)*offset
    const soil=fieldAt(X,Z)
    if(soil.bed<soil.water+1||soil.ramp)continue
    const bloom=spikes&&i%6===0
    b.add(X,soil.bed-.63,Z,theta,length,width,spread,theta+.8*r(),turn*r(),bloom?size:-size,straw[i%5],.62+.52*r())
  }
}

// Patch axes follow the bank; a gap in the upper row opens a view of the water.
// The dry side has smaller, irregular outcrops of flowering grass.
function tallPatch(b,r,x,z,s,sample,{fieldAt,heightAt,layout}){
  // The drill's dry zero plane is only 36 units above the nominal tide.
  // It has no reed beds. Keep the footpath readable at combat zoom.
  if(layout.id==='lab'&&(s.grass<.46||r()>.12))return
  const shore=layout.id!=='lab'&&(s.bed<=s.water+38 ||
    Math.min(heightAt(x-90,z),heightAt(x+90,z),
      heightAt(x,z-90),heightAt(x,z+90))<=s.water+1)
  const angle=shore?Math.atan2(s.flowZ,s.flowX):r()*turn
  const ux=Math.cos(angle),uz=Math.sin(angle),patch=wave(619,x/136,z/171)
  if(!shore&&r()>.29+.27*patch)return
  const count=shore?5+Math.floor(6*patch):3+Math.floor(4*patch)
  for(let j=0;j<count;j++){
    const along=(r()-.5)*73,across=(r()-.5)*27
    const X=x+ux*along-uz*across,Z=z+uz*along+ux*across,q=sample(X,Z)
    if(!q||q.ramp||q.bed<q.water+2||Math.abs(q.bed-s.bed)>15)continue
    tuft(b,r,X,Z,(shore?18:10)+r()*(shore?15:12),shore||r()>.57,fieldAt)
  }
}

export function addGrass(parent,mats,tile,sample,flags){
  const {x,z,width,height,seed,budget}=tile,r=seeded(seed)
  const lo=new Blades(),hi=new Blades()
  const inside=p=>p.x>=x&&p.x<x+width&&p.y>=z&&p.y<z+height
  for(let j=0;j<width*height*budget/700;j++){
    const X=x+r()*width,Z=z+r()*height,s=sample(X,Z)
    if(!s||s.ramp||s.bed<s.water+3)continue
    if(s.grass>.015&&s.walk)shortPatch(lo,r,X,Z,sample)
    if((s.rock>.085&&s.walk)||(!s.walk&&s.bed<s.water+32))tallPatch(hi,r,X,Z,s,sample,tile.region)
  }
  // Each survey marker has its own small wind reference close to the braces.
  for(const p of flags.filter(inside)){
    for(let i=0;i<8;i++){
      const theta=turn*r(),d=11+r()*18,X=p.x+Math.cos(theta)*d,Z=p.y+Math.sin(theta)*d
      const q=sample(X,Z)
      if(q&&q.bed>q.water+2&&!q.ramp)tuft(hi,r,X,Z,10+r()*12,i%2===0,tile.region.fieldAt)
    }
  }
  return [lo.mesh(parent,mats.low),hi.mesh(parent,mats.high)].filter(Boolean)
}
