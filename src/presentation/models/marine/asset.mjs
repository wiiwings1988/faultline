import * as T from 'three'
import { attachBattleWeatherCoat } from '../weather-coat.mjs'

// Each indexed batch is local to one joint. Share a single rigidly skinned
// opaque draw across the suit. Only the older 08 uses an extra glass draw.
function specialise(root) {
  const parts=[],joints=[]
  let total=0,glass,maps
  function assemble(node){
    const joint=new T.Bone().copy(node,false)
    const index=joints.push(joint)-1
    for(const child of node.children){
      if(!child.isMesh){joint.add(assemble(child));continue}
      const {geometry,material}=child
      if(material.name==='visor'){glass=geometry;continue}
      if(material.map && !maps)maps={map:material.map,normalMap:material.normalMap,
        roughnessMap:material.roughnessMap,metalnessMap:material.metalnessMap}
      parts.push({geometry,index,channel:material.name,base:total})
      total+=geometry.attributes.position.count
    }
    return joint
  }
  const rig=assemble(root)
  const geometry=new T.BufferGeometry()
  function field(name,size,Type=Float32Array){
    const a=new Type(total*size)
    geometry.setAttribute(name,new T.BufferAttribute(a,size))
    return a
  }
  const position=field('position',3),normal=field('normal',3),color=field('color',3)
  const uv=field('uv',2),alloy=field('alloy',4),indices=[]
  const joint=field('skinIndex',4,Uint16Array),weight=field('skinWeight',4)
  for(const {geometry:g,base,index,channel} of parts){
    const a=g.attributes
    position.set(a.position.array,3*base)
    normal.set(a.normal.array,3*base)
    color.set(a.color.array,3*base)
    uv.set(a.uv.array,2*base)
    for(const i of g.index.array)indices.push(i+base)
    const type=channel==='team'?1:channel==='worklight'?2:channel==='pilot'?3:channel==='gold'?4:0
    for(let i=0;i<a.position.count;i++){
      const k=4*(base+i)
      alloy[k]=a._alloy.getX(i)
      alloy[k+1]=a._alloy.getY(i)
      alloy[k+2]=a._alloy.getZ(i)
      alloy[k+3]=type
      joint[k]=index
      weight[k]=1
    }
    g.dispose()
  }
  geometry.setIndex(indices)
  return {geometry,rig,maps,glass}
}

function surfaces(maps,team,glass){
  const suit=new T.MeshStandardMaterial({...maps,vertexColors:true,roughness:1,metalness:1,envMapIntensity:.78,side:T.DoubleSide})
  if(!glass)suit.defines.MARINE_FIELD_ENAMEL=1
  suit.customProgramCacheKey=()=>glass?'marine-08-enamel-v2':'marine-12-enamel-v2'
  suit.onBeforeCompile=shader=>{
    shader.uniforms.playerColor={value:new T.Color(team)}
    // Min/max roughness, metallic gain and team enamel fill. Match Firebat
    // 07's metal response but keep the broader paint areas under its lamp level.
    // The glass-equipped 08 inspection model retains the original treatment.
    shader.uniforms.finishProfile={value:glass
      ?new T.Vector4(.23,.90,.81,0):new T.Vector4(.16,.94,.72,.06)}
    shader.vertexShader='attribute vec4 alloy; varying vec4 coating;\n'+shader.vertexShader
      .replace('#include <color_vertex>','#include <color_vertex>\ncoating=alloy;')
    shader.fragmentShader='uniform vec3 playerColor; uniform vec4 finishProfile; varying vec4 coating;\n'+shader.fragmentShader
      .replace('#include <map_fragment>', `
        if(coating.w<1.5) {
          #include <map_fragment>
          if(coating.w>.5)diffuseColor.rgb*=playerColor;
        }else if(coating.w<2.5){
          diffuseColor.rgb*=vec3(1.,.57,.21);
          totalEmissiveRadiance=vec3(1.52,.53,.064);
        }else if(coating.w>3.5){
          totalEmissiveRadiance=vec3(.011,.003,.0003);
        }
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor*coating.x,finishProfile.x,finishProfile.y);
        metalnessFactor *= coating.y*finishProfile.z;
        #if defined(MARINE_FIELD_ENAMEL) && defined(USE_METALNESSMAP)
          if(coating.w>.5 && coating.w<1.5){
            // R tracks small breaks in the team finish. Use neutral warm
            // steel at the cut and keep player-colour fill off the metal.
            float chip=texelMetalness.r;
            totalEmissiveRadiance+=finishProfile.w*diffuseColor.rgb*(1.-chip);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4452,.3968,.3231)*vColor.rgb,chip);
            roughnessFactor=mix(roughnessFactor,.32,chip);
            metalnessFactor=mix(metalnessFactor,.93*finishProfile.z,chip);
          }
        #endif
        if(coating.w>1.5){roughnessFactor=coating.x;metalnessFactor=coating.w>3.5?coating.y:0.;}
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 bump=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        float suitPx=max(abs(dFdx(vViewPosition.x)),abs(dFdy(vViewPosition.y)));
        float relief=mix(1.,.32,smoothstep(.16,.52,suitPx));
        if(coating.w<3.5)normal=normalize(tbn*vec3(bump.xy*coating.z*relief,bump.z));
      `)
  }
  attachBattleWeatherCoat(suit,{structure:false,snowWeight:.22,wetWeight:1.0})
  if(!glass)return {suit}
  // Only the pressure dome is translucent. Grazing reflections carry more
  // player tint while the central field of view keeps the pilot's complexion.
  const visor=new T.MeshStandardMaterial({color:team,transparent:true,opacity:.21,
    metalness:.13,roughness:.17,depthWrite:false})
  visor.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),1.7);
      // A pair of narrow overhead reflections follow the pressure dome.
      // Keep the eye line clear and the team tint at the optical edge.
      float bar=smoothstep(.976,.998,dot(normal,normalize(vec3(-.48,.65,.62))));
      float strip=smoothstep(.987,.999,dot(normal,normalize(vec3(.54,.47,.70))));
      float glint=bar*.74+strip*.48;
      diffuseColor.a=min(1.,diffuseColor.a+.71*edge+glint*.38);
      outgoingLight+=diffuse*(.13+edge*.42)+vec3(.68,.84,1.)*glint;
      #include <opaque_fragment>
    `)
  }
  return {suit,visor}
}

export class MarineAsset {
  palettes=new Map()
  constructor({scene,animations}){
    Object.assign(this,specialise(scene.children[0]))
    this.clips=animations
  }
  palette(team){
    if(!this.palettes.has(team))this.palettes.set(team,surfaces(this.maps,team?0xff3419:0x1265ff,this.glass))
    return this.palettes.get(team)
  }
  dispose(){
    for(const {suit,visor} of this.palettes.values()){suit.dispose();visor?.dispose()}
    this.palettes.clear()
    this.geometry.dispose()
    this.glass?.dispose()
    for(const t of new Set(Object.values(this.maps))){t.dispose();t.image.close?.()}
  }
}
