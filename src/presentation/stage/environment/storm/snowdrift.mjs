// Prevailing wind shapes the settled pack. Individual gusts bend grass and
// move the falling flakes, but should not slide an entire snowbank sideways.
// Both the terrain vertex pass and its shading use this same height profile.
export const snowProfile=`
uniform float stormPackDepth;
uniform vec3 stormPrevailing;
float packNoise(vec2 p){
 vec2 f=fract(p);
 return cN(floor(p)+f*f*(3.-2.*f)+.5);
}
float packBed(vec2 p){
 return texture2D(stormField,(p+8.)/(coastalMapSize+16.)).b*320.-64.;
}
float driftHeight(vec2 p,float bed){
 vec2 wind=stormPrevailing.xy;
 float strength=stormPrevailing.z;
 // A rock face upstream intercepts drift; a drop beyond the crest leaves
 // exposed soil. A longer fetch lets snow spill out of a narrow recess.
 float nearRise=packBed(p-wind*38.)-bed;
 float farRise=packBed(p-wind*104.)-bed;
 float drop=bed-packBed(p+wind*54.);
 float lee=smoothstep(3.,39.,max(nearRise,farRise*.56));
 float exposed=smoothstep(3.,35.,max(drop,-nearRise));
 vec2 q=vec2(dot(p,wind),dot(p,vec2(-wind.y,wind.x)));
 float broad=packNoise(p*vec2(.0038,.0051)+17.);
 float bend=packNoise(q*vec2(.007,.012)+6.2)-.5;
 vec2 shaped=q+vec2(36.*bend,52.*bend+94.*broad);
 float ridge=packNoise(shaped*vec2(.008,.026)+32.);
 float ribs=packNoise(shaped*vec2(.015,.056)+bend*1.1);
 // A broad, gently rising side and a sharper broken lip on the other side.
 float cap=smoothstep(.46,.85,.71*ridge+.29*ribs);
 float swept=smoothstep(.52,.82,1.-.65*ridge-.35*broad);
 float base=1.4+4.1*broad+1.9*ridge+1.2*ribs;
 float drift=(5.6+3.6*strength)*cap+(6.5+6.5*strength)*lee;
 float erosion=(1.1+2.8*strength)*swept+(1.8+2.5*strength)*exposed;
 return clamp(base+drift-erosion,.08,20.);
}
`

// The per-vertex mask is zero on the entire walkable mesh and a guard band
// around it. Rock silhouettes can carry snow without lifting feet or rings.
export function driftVertex(shader,uniforms,noise){
 Object.assign(shader.uniforms,uniforms)
 shader.vertexShader=shader.vertexShader
  .replace('#include <common>',`#include <common>
   attribute float driftRoom;
   uniform sampler2D stormField;
   uniform vec2 coastalMapSize;
   ${noise}
   ${snowProfile}`)
  .replace('#include <begin_vertex>',`#include <begin_vertex>
   if(driftRoom>0.&&stormPackDepth>.001){
    float bank=stormPackDepth*driftHeight(position.xz,position.y);
    transformed.y+=driftRoom*bank;
   }`)
  .replace('coastalWorld=(modelMatrix*vec4(position,1.)).xyz;',
           'coastalWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
}

// Atlas and older themes must both finish the substrate before snow is
// composited. The coast has a separate snow mesh and keeps its own branch.
export const substrateAnchor='/* STORM_SUBSTRATE */'
export function placeUnderSnow(code,finish){
 const anchor=code.includes(substrateAnchor)?substrateAnchor:'if(coastalSnow>.001){'
 if(!code.includes(anchor))throw Error('地表缺少积雪合成位置')
 return code.replace(anchor,finish+'\n '+anchor)
}

// The pressure field is sampled at the same XZ as the soles. The fine
// gradient describes a compressed hollow and the powder displaced to
// its rim, without lifting the collision surface or selection circle.
export const snowRelief=`
 float fixedSnow=0.;
 #ifdef SOURCE_SURVEY
   fixedSnow=atlasPowder;
 #endif
 vec2 texel=1./vec2(textureSize(stormTracks,0));
 vec2 areaUV=(world.xz-stormSnowArea.xy)/stormSnowArea.zw;
 vec2 snowUv=areaUV+.5*texel;
 float nearPack=1.-smoothstep(3.,13.,pixel);
 float grounding=(1.-smoothstep(1.6,6.,abs(altitude-world.y)))*nearPack;
 if(any(lessThan(areaUV,vec2(0.)))||any(greaterThanEqual(areaUV,vec2(1.))))grounding=0.;
 vec3 imprint=texture2D(stormTracks,snowUv).rgb*grounding;
 float pressed=max(imprint.r,.76*imprint.g);
 float rimHeight=imprint.b*(1.-pressed);
 vec3 sN=normalize(stormGeomN);
 float geomNL=clamp(dot(sN,light),0.,1.);
 float holding=smoothstep(.46,.92,sN.y)*smoothstep(-32.,-13.,altitude);
 float driftBase=driftHeight(world.xz,altitude);
 float fresh=stormPackDepth*driftBase;
 float settled=fixedSnow*holding*(2.75+.34*driftBase)*(1.-.64*smoothstep(0.,7.,fresh));
 float snowHeight=settled+fresh;
 float compression=min(5.6,snowHeight*.66);
 float ridge=min(1.32,snowHeight*.22);
 float reliefHeight=snowHeight-compression*pressed+ridge*rimHeight;
 vec3 snowDx=dFdx(world),snowDz=dFdy(world);
 vec3 snowT=cross(snowDz,sN),snowB=cross(sN,snowDx);
 float snowDet=dot(snowDx,snowT);
 // Never differentiate a discrete brush boundary or a normal that
 // already contains screen derivatives. Those made the old snowline
 // appear as a raised square seam with occasional black speckles.
 vec3 packGrad=(snowT*dFdx(driftBase)+snowB*dFdy(driftBase))
               *sign(snowDet)/max(.0001,abs(snowDet))*(stormPackDepth+.34*fixedSnow);
 vec2 du=vec2(texel.x,0.),dv=vec2(0.,texel.y);
 vec3 trackX=texture2D(stormTracks,snowUv+du).rgb-texture2D(stormTracks,snowUv-du).rgb;
 vec3 trackZ=texture2D(stormTracks,snowUv+dv).rgb-texture2D(stormTracks,snowUv-dv).rgb;
 vec3 profile=vec3(-compression,-.58*compression,ridge);
 vec2 cutGrad=vec2(dot(trackX,profile),dot(trackZ,profile))*(.5*grounding)/(stormSnowArea.zw*texel);
 packGrad+=vec3(cutGrad.x,0.,cutGrad.y);
 float windRelief=holding*(1.-.80*smoothstep(4.,22.,pixel));
 vec3 packN=normalize(sN-packGrad*windRelief*1.16);
 float snowLight=clamp(dot(packN,light),0.,1.);
 float thin=smoothstep(.11,3.25,snowHeight+(grit-.5)*.81+(fine-.5)*.43);
 float ridgeGlow=smoothstep(4.5,16.,reliefHeight);
 // Readable even on an already white brush. Compacted crystals retain a
 // cold blue core rather than revealing identical white albedo underneath.
 float reach=max(fixedSnow*holding,sqrt(coastalSnow));
 float layer=clamp(amount*reach*(.97+.17*ridgeGlow)*thin,0.,1.);
 crystal*=1.+(.27+.48*rockLit)*(snowLight-geomNL);
 crystal+=vec3(.05,.053,.059)*ridgeGlow*holding*(.38+.62*rockLit);
 crystal=mix(crystal*vec3(.77,.855,.964),crystal,smoothstep(.65,6.4,reliefHeight));
 vec3 baseSnow=mix(colour,colour*vec3(.74,.855,.962)+vec3(.04,.076,.118),coastalSnow);
 vec3 snowColour=mix(baseSnow,crystal,layer);
 // Drifts catch the key on the crest and hold blue skylight on the
 // sheltered side. This response grows with local depth, not the clock.
 float shelter=smoothstep(.04,.51,geomNL-snowLight)*smoothstep(1.,10.,snowHeight);
 snowColour*=mix(vec3(1.),vec3(.69,.79,.91),shelter*layer*holding);
 float compact=smoothstep(.01,.95,pressed);
 float contactLayer=holding*max(fixedSnow,thin*min(1.,stormPackDepth*4.));
 vec3 floorIce=mix(vec3(.158,.235,.327),vec3(.364,.480,.575),snowLight*(.46+.54*rockLit));
 floorIce+=vec3(.097,.093,.087)*(grit-.48);
 float cutShade=.48+.43*smoothstep(.5,6.6,snowHeight);
 snowColour=mix(snowColour,min(floorIce,snowColour*.84),compact*contactLayer*cutShade);
 snowColour+=rimHeight*contactLayer*(.045+.155*snowLight)*vec3(.83,.94,1.);
 colour=snowColour;
`
