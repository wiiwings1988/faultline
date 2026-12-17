import * as T from 'three'

// Soil and snow sample the same patch of gravel. R is the height of exposed
// chips, G the amount of powder caught in the gaps, BA the short local slope.
// The low-frequency warp is fixed to the map, including when the camera moves.
export const coastalGrit=`
vec4 shoreGrit(sampler2D tex,vec2 worldXZ,float footprint){
 vec2 p=worldXZ;
 vec2 bend=vec2(texture2D(tex,(p*.041+53.)/256.).r,texture2D(tex,(p.yx*.057+13.)/256.).r);
 vec2 uv=mat2(.84,.54,-.54,.84)*(p+7.*(bend-.5));
 float island=texture2D(tex,(uv*vec2(.069,.094)+23.)/256.).r;
 vec2 st=(uv*.198+19.)/256.;
 float chip=texture2D(tex,st).r;
 float dx=texture2D(tex,st+vec2(.25/256.,0.)).r-chip;
 float dz=texture2D(tex,st+vec2(0.,.25/256.)).r-chip;
 float fine=texture2D(tex,(p*.43+uv*.21)/256.).r;
 float detail=1.-smoothstep(.85,3.8,footprint);
 float height=mix(.5,chip,1.-smoothstep(2.,7.,footprint))+.34*detail*(fine-.5);
 float stones=smoothstep(.48,.83,height+.13*(bend.x-.5));
 float catchment=.52*island+.25*(1.-height)+.23*bend.y+.18*detail*(.5-fine);
 vec2 slope=mat2(.84,-.54,.54,.84)*vec2(dx,dz);
 return vec4(stones,catchment,slope*(1.-smoothstep(2.,6.,footprint)));
}
`

// The geometry, contact, selection clearance and track channels belong to
// SnowSurface. Here only the appearance of the coastal pack is specialised.
export function coastalPowder(noise,amount){
 // Draw after the opaque ground, still writing the actual snow depth for
 // the stage and weather. Only the thin fringe mixes with the lit ground.
 const material=new T.MeshStandardMaterial({color:0xc6d2dd,roughness:.95,
  blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
  blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor})
 material.onBeforeCompile=shader=>{
  shader.uniforms.powderNoise={value:noise}
  shader.uniforms.settledAmount=amount
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   uniform sampler2D powderNoise;
   uniform float settledAmount;
   ${coastalGrit}
   float crystalNoise(vec2 p){return texture2D(powderNoise,(p+.5)/256.).r;}
  `)
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec4 packData=texture2D(terrainSnow,snowWorldUV);
   vec2 metre=(snowWorldUV-.5*terrainSnowTexel)*terrainSnowSize/(1.-terrainSnowTexel);
   // Domain-warp the fine grain. Large shapes come exclusively from the
   // world-space bed; no directional paint or highlight follows the wind.
   vec2 scatter=metre+vec2(crystalNoise(metre*.074),crystalNoise(metre.yx*.053+18.))*3.;
   float flake=crystalNoise(scatter*.56);
   float crumbs=crystalNoise(mat2(.81,.59,-.59,.81)*scatter*.22);
   float grit=crystalNoise(metre*1.36);
   float crust=.44*crumbs+.34*flake+.22*grit;
   float thickness=packData.r*depthScale;
   float pressed=max(packData.g,packData.b);
   float retained=thickness+2.25*pressed;
   float footprint=max(length(dFdx(metre)),length(dFdy(metre)));
   float feather=clamp(.52*fwidth(retained)+.085*footprint,.10,.52);
   float fringe=(1.-smoothstep(1.85,3.3,retained))*(1.-smoothstep(.06,.48,pressed));
   float coverage=1.;
   float shell=max(.09,.61+1.92*(crust-.5)+.22*(grit-.5));
   float fresh=smoothstep(.12,2.95,retained-shell+.32*crumbs);
   vec2 flakeSlope=vec2(0.);
   if(fringe>.001){
    vec4 gravel=shoreGrit(powderNoise,metre,footprint);
    float dust=smoothstep(0.,.46,settledAmount);
    float grainFade=1.-smoothstep(.8,2.6,footprint);
    float catchment=gravel.g+.29*(crust-.5)*grainFade;
    // Interrupt the snowline at three scales: islands in the hollows,
    // slate fragments emerging through them, and a filtered granular rim.
    float level=retained+3.65*(catchment-.5)*dust-.66*gravel.r;
    float rim=smoothstep(.08-feather,1.34+feather,level);
    float crumbsLeft=smoothstep(.49-feather*.17,.79+feather*.17,catchment);
    float remnants=(.028+.51*crumbsLeft)*dust*(1.-.81*gravel.r);
    coverage=mix(1.,max(rim,remnants),fringe);
    float chalk=smoothstep(.25,1.85,level+.32*crumbsLeft);
    fresh=mix(fresh,.08+.69*chalk,fringe);
    flakeSlope=gravel.ba*(.86*fringe);
   }
   if(coverage<.003)discard;
   float leftH=snowAt(vec2(-1.,0.)),rightH=snowAt(vec2(1.,0.));
   float nearH=snowAt(vec2(0.,-1.)),farH=snowAt(vec2(0.,1.));
   float hollow=clamp((leftH+rightH+nearH+farH-4.*thickness)*.093,0.,1.);
   vec2 grade=vec2(leftH-rightH,nearH-farH);
   float edge=smoothstep(1.3,6.3,length(grade));
   vec3 ice=mix(vec3(.39,.45,.50),vec3(.76,.81,.84),crust);
   ice*=mix(vec3(1.),vec3(.81,.84,.86),fringe*(1.-fresh));
   vec3 white=vec3(.925,.949,.97)*(.92+.16*crust+.052*(grit-.5));
   diffuseColor.rgb*=mix(ice,white,fresh);
   // Local sky occlusion is limited to the short side of banks and cuts.
   // Do not duplicate the lighting rig over broad areas or add a live halo.
   diffuseColor.rgb*=mix(vec3(1.),vec3(.69,.79,.91),hollow*(1.-packData.g));
   diffuseColor.rgb*=mix(vec3(1.),vec3(.67,.76,.86),packData.b*.91);
   diffuseColor.rgb+=vec3(.05,.053,.056)*packData.a;
   diffuseColor.rgb+=vec3(.063,.071,.08)*smoothstep(.86,.975,grit)*fresh;
  `)
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // The centred slope spans two four-unit samples. Compress the contrast
   // on open flats and let the actual sharp banks catch the stage key.
   vec2 grainSlope=vec2(flake-.5,crumbs-.5)*(.118+.13*edge+.06*(1.-fresh));
   vec2 slopeXZ=grade*(.078+.05*edge)*(1.-.58*packData.g)+grainSlope+flakeSlope;
   normal=normalize(mat3(viewMatrix)*vec3(slopeXZ.x,1.,slopeXZ.y));
  `)
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
    '#include <roughnessmap_fragment>\nroughnessFactor=mix(.96,.74,packData.b);')
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
    '#include <opaque_fragment>\ngl_FragColor.a=coverage;')
 }
 material.customProgramCacheKey=()=> 'coastal.granular-powder.2'
 return material
}
