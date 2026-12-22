import * as T from 'three'
import {W,H,rocks,ores,homes,bays} from '../../../../domain/shared.ts'
import basaltURL from '../../../../../assets/environment/terrain/01/basalt-albedo.png'
import {filmUniforms,waterFilm} from '../wet-film.mjs'

// Static public map data bakes presentation masks only. It does not inspect
// hidden entities, alter paths, or add geometry above the ground plane.
function layoutTexture(){
 const cell=8,columns=Math.ceil(W/cell)+1,rows=Math.ceil(H/cell)+1,data=new Uint8Array(columns*rows*4)
 const smooth=(a,b,x)=>{const q=Math.max(0,Math.min(1,(x-a)/(b-a)));return q*q*(3-2*q)}
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
  const x=i*cell,z=j*cell;let hard=0,dust=0,mineral=0,lane=0
  for(const p of [...homes,...bays])hard=Math.max(hard,1-smooth(homes.includes(p)?128:102,homes.includes(p)?194:150,Math.hypot(x-p.x,(z-p.y)*1.10)))
  homes.forEach((p,k)=>{
   const q=bays[k],dx=q.x-p.x,dz=q.y-p.y,length=dx*dx+dz*dz,u=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.y)*dz)/length))
   lane=Math.max(lane,1-smooth(19,53,Math.hypot(x-p.x-u*dx,z-p.y-u*dz)))
  })
  for(const p of rocks){const d=Math.hypot(x-p.x,z-p.y)/p.r;dust=Math.max(dust,(1-smooth(1.1,1.7,d))*.88)}
  for(const p of ores)mineral=Math.max(mineral,1-smooth(34,83,Math.hypot(x-p.x,z-p.y)))
  const n=(j*columns+i)*4;data[n]=Math.round(hard*255);data[n+1]=Math.round(dust*255);data[n+2]=Math.round(mineral*255);data[n+3]=Math.round(lane*255)
 }
 const texture=new T.DataTexture(data,columns,rows,T.RGBAFormat);texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;return texture
}
export const mineralWetSampling=`
float terrainHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float terrainNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(terrainHash(i),terrainHash(i+vec2(1.,0.)),f.x),mix(terrainHash(i+vec2(0.,1.)),terrainHash(i+vec2(1.)),f.x),f.y);}
float mineralPuddle(vec2 p){return smoothstep(.57,.80,terrainNoise(p*.014));}
`
const detail=`
uniform sampler2D terrainAlbedo,terrainLayout;
uniform float terrainTime,terrainWet;
uniform vec2 terrainMapSize;
varying vec3 terrainWorld,terrainWorldNormal;
${mineralWetSampling}
float wetNoise(vec2 p){return terrainNoise(p);}
${waterFilm}
float terrainGrain(vec2 p){return .51*terrainNoise(p*.11)+.29*terrainNoise(p*.39)+.20*terrainNoise(p*1.21);}
vec3 terrainTriPlanar(vec3 p,vec3 n){
 vec3 w=pow(abs(n),vec3(4.));w/=max(.0001,w.x+w.y+w.z);
 return texture2D(terrainAlbedo,p.zy/180.).rgb*w.x+texture2D(terrainAlbedo,p.xz/286.).rgb*w.y+texture2D(terrainAlbedo,p.xy/180.).rgb*w.z;
}
`
export class GroundMaterials {
 constructor(){
  this.layout=layoutTexture()
  this.uniforms={...filmUniforms(),terrainAlbedo:{value:null},terrainLayout:{value:this.layout},terrainMapSize:{value:new T.Vector2(W,H)},terrainTime:{value:0},terrainWet:{value:0}}
  const loader=new T.TextureLoader()
  this.ready=loader.loadAsync(basaltURL).then(texture=>{
   if(this.disposed){texture.dispose();return}
   texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8
   this.texture=texture;this.uniforms.terrainAlbedo.value=texture
  })
  const placeholder=new T.DataTexture(new Uint8Array([100,105,110,255]),1,1);placeholder.needsUpdate=true
  this.placeholder=placeholder;this.uniforms.terrainAlbedo.value=placeholder
  this.soil=this.make(0x999a96,false)
  this.rock=this.make(0xe1dfd6,true)
 }
 make(color,vertexColors){
  const material=new T.MeshStandardMaterial({color,roughness:.87,metalness:.10,envMapIntensity:.30,vertexColors})
  material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,this.uniforms)
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 terrainWorld,terrainWorldNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nterrainWorld=(modelMatrix*vec4(position,1.)).xyz;terrainWorldNormal=normalize(mat3(modelMatrix)*normal);')
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+detail)
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 worldN=normalize(terrainWorldNormal);
    vec3 mineral=terrainTriPlanar(terrainWorld,worldN);
    vec4 site=texture2D(terrainLayout,clamp(terrainWorld.xz/terrainMapSize,vec2(0.),vec2(1.)));
    float grain=terrainGrain(terrainWorld.xz);
    float fracture=1.-smoothstep(.025,.067,abs(terrainNoise(terrainWorld.xz*.069+grain)-.5));
    float puddle=standingWater*mineralPuddle(terrainWorld.xz)*smoothstep(.72,.98,worldN.y);
    diffuseColor.rgb*=min(vec3(1.3),${vertexColors?'mineral*1.0+vec3(.36)':'mineral*2.45+vec3(.07)'})*(.85+.24*grain);
    diffuseColor.rgb*=1.-fracture*.22;
    ${vertexColors?`
    float strata=.5+.5*sin(terrainWorld.y*.24+terrainNoise(terrainWorld.xz*.035)*2.4);
    float chipped=terrainGrain(vec2(dot(terrainWorld.xz,vec2(.71,.69)),terrainWorld.y*1.6));
    diffuseColor.rgb*=mix(.86,1.06,smoothstep(.18,.72,strata))*(.91+.18*chipped);
    `:`
    float work=clamp(site.r*.84+site.a*.66,0.,1.)*(.80+.20*terrainNoise(terrainWorld.xz*.048));
    float scrape=.5+.5*sin(terrainWorld.x*.23+terrainNoise(terrainWorld.xz*.052)*3.);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.69,.77,.84),work*.78);
    diffuseColor.rgb+=vec3(.008,.010,.012)*scrape*work;
    float dust=site.g*(.64+.36*terrainGrain(terrainWorld.xz*.35));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.30,1.16,.93)+vec3(.022,.019,.010),dust*.72);
    float ore=site.b*(.48+.52*terrainNoise(terrainWorld.xz*.18));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.89,1.15,1.25),ore*.61);
    float shard=smoothstep(.985,.998,terrainHash(floor(terrainWorld.xz*1.2)))*ore;
    diffuseColor.rgb+=vec3(.014,.034,.042)*shard;
    `}

    diffuseColor.rgb*=1.-.14*terrainWet;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.085,.105),puddle*.47);
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.18,puddle*.88);
    roughnessFactor=mix(roughnessFactor,.58,terrainWet*.48);
    roughnessFactor=mix(roughnessFactor,.96,site.g*.35);
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    float dx=terrainGrain(terrainWorld.xz+vec2(.55,0.))-terrainGrain(terrainWorld.xz-vec2(.55,0.));
    float dz=terrainGrain(terrainWorld.xz+vec2(0.,.55))-terrainGrain(terrainWorld.xz-vec2(0.,.55));
    float dy=terrainGrain(terrainWorld.xy+vec2(0.,.55))-terrainGrain(terrainWorld.xy-vec2(0.,.55));
    vec3 grainNormal=mat3(viewMatrix)*vec3(-dx*.44,-dy*.23*(1.-abs(worldN.y)),-dz*.44);
    normal=normalize(normal+grainNormal*(1.-puddle*.87));
   `)
   shader.fragmentShader=shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
    .replace('#include <opaque_fragment>',`
     #if NUM_DIR_LIGHTS > 0
      if(max(terrainWet,puddle)>.001){
       vec3 n=inverseTransformDirection(normal,viewMatrix);
       vec3 eye=inverseTransformDirection(vec3(0.,0.,1.),viewMatrix);
       vec3 sun=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
       vec2 cover=vec2(terrainWet*(.33+.46*grain),puddle);
       outgoingLight+=rainSky(terrainWorld.xz,n,eye,sun,getShadowMask(),cover)*(.33+.26*puddle);
      }
     #endif
     #include <opaque_fragment>`)
  }
  material.customProgramCacheKey=()=>`faultline.terrain.basalt.2.${vertexColors}`
  return material
 }
 update(time,wet){this.uniforms.terrainTime.value=time;this.uniforms.terrainWet.value=wet}
 dispose(){if(this.disposed)return;this.disposed=true;this.soil.dispose();this.rock.dispose();this.texture?.dispose();this.placeholder.dispose();this.layout.dispose()}
}
