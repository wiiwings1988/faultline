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
float snowProfileAt(vec2 p,float bed){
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
 return stormPackDepth*clamp(base+drift-erosion,.08,20.);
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
    float bank=snowProfileAt(position.xz,position.y);
    transformed.y+=driftRoom*bank;
   }`)
  .replace('coastalWorld=(modelMatrix*vec4(position,1.)).xyz;',
           'coastalWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
}

// Recover the surface gradient of the finer snow height. At a distance
// filter the narrow ribs; do not illuminate them as isolated bright pixels.
export const snowRelief=`
 float snowHeight=snowProfileAt(world.xz,altitude);
 vec3 snowDx=dFdx(world),snowDz=dFdy(world);
 vec3 snowT=cross(snowDz,N),snowB=cross(N,snowDx);
 float snowDet=dot(snowDx,snowT);
 vec3 packGrad=(snowT*dFdx(snowHeight)+snowB*dFdy(snowHeight))
               *sign(snowDet)/max(.0001,abs(snowDet));
 float holding=smoothstep(.46,.92,N.y)*smoothstep(-32.,-13.,altitude);
 float windRelief=holding*(1.-.80*smoothstep(4.,22.,pixel));
 vec3 packN=normalize(N-packGrad*windRelief*1.38);
 float snowLight=clamp(dot(packN,light),0.,1.);
 float thin=smoothstep(.18,3.55,snowHeight+(grit-.5)*1.05+(fine-.5)*.4);
 float ridgeGlow=smoothstep(6.,14.,snowHeight);
 amount=min(1.,amount*(1.03+.11*ridgeGlow))*thin;
 crystal*=1.+(.26+.44*rockLit)*(snowLight-nl);
 crystal+=vec3(.035,.04,.05)*ridgeGlow*holding*(.38+.62*rockLit);
 crystal=mix(crystal*vec3(.84,.91,.99),crystal,smoothstep(.4,5.,snowHeight));
`
