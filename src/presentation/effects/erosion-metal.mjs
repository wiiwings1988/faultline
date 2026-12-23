// Stage-owned uniforms, sampled on the target's rest surface before skinning.
// The boundary is a smooth union; nearby pools lose their inner edge.
const declarations=/* glsl */`
varying vec3 vErosion;
uniform vec4 erosionSites[4];
uniform vec4 erosionTiming; // flow phase, time since growth, site, armour broken
float joinPools(float a,float b){
  float k=max(.0,.058-abs(a-b));
  return min(a,b)-k*k*(.25/.058);
}
vec3 wetFront(vec3 p){
  float t=erosionTiming.x;
  return sin(p.yzx*15.+p.zxy*7.+vec3(t,-t,.69*t))*.019
    +sin(p.zxy*31.-p*21.+vec3(.71*t,t,-t))*.009;
}
`

const finish=/* glsl */`
{
  vec3 p=vErosion;
  float t=erosionTiming.x;
  vec3 flow=wetFront(p);
  float field=4., pulse=0.;
  for(int i=0;i<4;i++){
    vec4 site=erosionSites[i];
    float d=length(p+flow-site.xyz)-site.w;
    field=joinPools(field,d);
    if(float(i)==erosionTiming.z){
      float wave=(d+.16-.76*erosionTiming.y)/.038;
      pulse=exp(-wave*wave)*(1.-smoothstep(.0,.31,erosionTiming.y));
    }
  }
  float px=clamp(.65*fwidth(field),.003,.047);
  float wet=1.-smoothstep(-px,px,field);
  float bevel=1.-smoothstep(.0,px+.014,abs(field+.012));
  float lip=1.-smoothstep(.0,px+.016,abs(field-.012));
  // Broad moving black/silver reflections survive the normal field zoom.
  // Only sample the current surface and lights, never the screen behind it.
  vec3 n=normalize(normal+flow*6.+vec3(.09*bevel,.13*pulse,0.));
  vec3 ray=inverseTransformDirection(reflect(-geometryViewDir,n),viewMatrix);
  float h=.36*ray.y+.40*sin(11.*p.y+5.*p.x-3.*p.z+.72*t)+5.*flow.y;
  float width=clamp(.62*fwidth(h),.045,.21);
  vec3 deep=mix(vec3(.005,.009,.015),vec3(.052,.082,.113),smoothstep(.0,.6,-h));
  vec3 sky=mix(vec3(.76,.83,.90),vec3(.085,.133,.18),smoothstep(.0,.54,h));
  vec3 silver=mix(deep,sky,smoothstep(-width,width,h));
  float glint=(h+.31)/(.048+.52*width);
  silver+=vec3(.34,.40,.46)*exp(-glint*glint);
  #if NUM_HEMI_LIGHTS > 0
    silver*=clamp(vec3(.68)+.23*hemisphereLights[0].skyColor,vec3(.66),vec3(1.1));
  #endif
  silver+=vec3(.50,.56,.60)*(bevel+.42*pulse);
  // Narrow amber fractures open inside the dark silver at the threshold.
  // No shield halo or white flash, and no compositing outside the hull.
  float seam=abs(sin(15.*p.x+7.*p.z-10.*p.y+flow.x*12.+flow.y*6.));
  float aa=clamp(fwidth(seam),.035,.26);
  float crack=1.-smoothstep(.035,.035+aa,seam);
  silver=mix(silver,vec3(.83,.29,.045),erosionTiming.w*crack*.87);
  float paint=EROSION_TEAM;
  float lamp=smoothstep(.42,1.,length(totalEmissiveRadiance));
  float expose=(1.-.57*paint)*(1.-.91*lamp);
  outgoingLight*=1.-.64*lip*expose;
  outgoingLight=mix(outgoingLight,min(silver,vec3(.93)),wet*expose);
}
`

// Keep the army's identifying paint and powered lamps visible through
// the effect. Only use channels provided by each model's own paint pass.
function paintMask(frag,source){
  if(source.userData.playerColor)return '1.'
  if(frag.includes('float sc2PaintCover ='))return 'sc2PaintCover'
  if(frag.includes('varying vec4 suitFinish;'))return 'step(.5,suitFinish.z)*step(suitFinish.z,1.5)'
  if(frag.includes('varying vec4 medicPanel;'))return 'step(.5,medicPanel.z)*step(medicPanel.z,3.5)'
  if(frag.includes('varying vec4 scvPanel;'))return 'step(.5,scvPanel.w)*step(scvPanel.w,1.5)'
  if(frag.includes('varying vec4 vCoat;'))return 'step(.5,vCoat.z)*step(vCoat.z,2.5)'
  if(frag.includes('varying vec4 surface;'))return 'step(.5,surface.w)*step(surface.w,2.5)'
  return 'smoothstep(.12,.4,max(diffuseColor.r,diffuseColor.b)-diffuseColor.g)'
}

export function erosionPaint(source,mesh,panel,sites,timing){
  const copy=source.clone()
  const suit=!!mesh.geometry.attributes.suitBind
  const data=suit?'suitBind':'position'
  const key=source.customProgramCacheKey()+'|erosion-1|'+data+'|'+Number(!!source.userData.playerColor)
  copy.customProgramCacheKey=()=>key
  copy.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer)
    shader.uniforms.erosionSites={value:sites}
    shader.uniforms.erosionTiming={value:timing}
    shader.uniforms.erosionFrame={value:panel.matrix}
    const attr=suit&&!shader.vertexShader.includes('attribute vec3 suitBind;')?'attribute vec3 suitBind;':''
    shader.vertexShader=attr+'uniform mat4 erosionFrame; varying vec3 vErosion;\n'+
      shader.vertexShader.replace('#include <project_vertex>',
        'vErosion=(erosionFrame*vec4('+data+',1.)).xyz;\n#include <project_vertex>')
    const mask=paintMask(shader.fragmentShader,source)
    shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <opaque_fragment>',
      finish.replace('EROSION_TEAM',mask)+'\n#include <opaque_fragment>')
  }
  return copy
}
