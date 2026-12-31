// PLACEHOLDER_SC2 · the opening uses the battle's images but its own WebGL2
// context, terrain elevation, shadow map and weather code from the pinned 03.3.
function shaders(elevation, snapshot) {
  const source = JSON.parse(snapshot.match(/,bioFrag=header\+(".*");/)[1])
  const drops = source.slice(source.indexOf('vec3 rainReliefB('), source.indexOf('void main()'))
  if (!drops.includes('vec3 snowPatchesB(')) throw Error('Missing 03.3 creep weather functions')
  const vertex = elevation + `
uniform mat4 projection;
uniform sampler2D heightmap, creepSurface;
uniform float snowMix;
out vec3 world;
void main(){
 vec2 ij=vec2(float(gl_VertexID/2),float(gl_InstanceID+(gl_VertexID%2)));
 vec2 p=vec2(640.,-240.)+ij*4.;
 float snow=textureLod(heightmap,(p+vec2(.5,256.5))/vec2(1408.,512.),0.).r;
 float lift=.63+min(.9,textureLod(creepSurface,p*(10./4096.),3.).g*4.);
 world=vec3(p.x,max(-.17,elevAt(p))+.17+snow*15.9375*snowMix+lift,p.y);
 gl_Position=projection*vec4(world,1.);
}`
  const fragment = elevation + `
uniform sampler2D shadows,noiseMap,creepDiffuse,creepSpecular,creepEdge,creepSurface,creepNoise;
uniform mat4 sun;
uniform float time,rainMix,snowMix;
uniform int lightCount;
uniform vec3 light,eye;
uniform vec4 sources[6],emission[6];
in vec3 world;
out vec4 outputColor;
float noiseB(vec2 p){return textureLod(noiseMap,p/256.,0.).r;}
float hashB(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
` + drops + `
void main(){
 vec2 p=world.xz,uv=p*(10./4096.),edgeUV=p*(3./4096.);
 // The menu has no CreepGrid. Keep the infestation on the attackers' ramp.
 float side=abs(p.y-rampCenterGL(p.x));
 float plateau=228.-length((p-vec2(985.,-10.))*vec2(1.,1.1));
 float path=min(p.x-945.,rampHalfWGL(p.x)-side);
 float front=max(plateau,path);
 front=min(front,180.-side);
 front=min(front,32.-max(0.,elevAt(p)-rampFloorGL(p))*5.);
 float mass=smoothstep(-20.,28.,front+(texture(creepNoise,p/288.).r-.392)*28.8);
 float fringe=textureLod(creepSurface,edgeUV,0.).r;
 float alpha=mass*fringe;
 vec2 dx=vec2(1./1024.,0.),dz=dx.yx;
 vec2 grad=vec2(texture(creepSurface,uv-dx).g-texture(creepSurface,uv+dx).g,
                texture(creepSurface,uv-dz).g-texture(creepSurface,uv+dz).g);
 vec2 drift=time*vec2(.016,-.011);
 vec2 wave=vec2(texture(creepNoise,p/320.+drift).r,texture(creepNoise,p.yx/320.-drift).r)-.392;
 vec3 edge=texture(creepEdge,edgeUV).rgb*2.-1.;
 vec3 inner=normalize(vec3(grad*5.5+wave*.45,1.));
 vec3 n=mix(edge,inner,clamp((mass-.74)*4.,0.,1.));
 vec3 tint=alpha<.20?vec3(1.1,1.,1.1):vec3(1.);
 vec3 base=texture(creepDiffuse,uv).rgb*tint;
 vec3 gloss=texture(creepSpecular,uv).rgb*clamp(fringe*5.-.5,0.,1.);
 if(alpha<=.002)discard;
 vec3 snow=vec3(0.);
 if(snowMix>.001)snow=snowPatchesB(p)*snowMix;
 if(rainMix>.001)n.xy-=rainReliefB(p).yz*rainMix;
 float wet=clamp(rainMix+snow.z+.38*snow.y,0.,1.);
 base=mix(base*(1.-.10*wet),vec3(.34,.48,.61),snow.y*.31);
 base=mix(base,vec3(.77,.855,.94),snow.x*.96);
 vec3 N=normalize(n.xzy+vec3((rampFloorGL(p-vec2(2.,0.))-rampFloorGL(p+vec2(2.,0.)))*.25,0.,0.));
 vec3 sc=(sun*vec4(world+N*.37+light*.57,1.)).xyz*.5+.5;
 vec2 ds=.80/vec2(textureSize(shadows,0));
 float lit=0.;
 for(int i=0;i<4;i++){
   vec2 offset=vec2(float(i%2),float(i/2))-.5;
   float depth=textureLod(shadows,sc.xy+offset*ds,0.).r;
   lit+=smoothstep(-.00043,.00056,depth-sc.z+.00035)*.25;
 }
 float shine=pow(max(0.,dot(N,normalize(eye+light))),30.);
 vec3 col=base*(vec3(.53,.54,.64)+vec3(.60,.52,.47)*max(0.,dot(N,light))*lit);
 col+=shine*lit*(gloss*1.25+wet*.05)*(1.-snow.x);
 for(int i=0;i<6;i++){
   if(i>=lightCount)break;
   vec3 delta=sources[i].xyz-world;
   float f=dot(delta,delta)*sources[i].w;
   if(f>=1.)continue;
   vec3 L=normalize(delta);
   float hit=max(dot(N,L),0.);
   float glint=pow(max(dot(N,normalize(eye+L)),0.),30.);
   col+=emission[i].rgb*(base*(.35+hit)+gloss*glint)*(1.-f)*(1.-f)/(1.+3.*f);
 }
 outputColor=vec4(clamp(col,0.,1.),min(alpha/.20,1.));
}`
  return 'const bioVert=header+' + JSON.stringify(vertex) + ',bioFrag=header+' + JSON.stringify(fragment) + ';'
}

const draw = `  let matProgram=null,creepTextures=null
 function colonyLayer(v){
   if(v.biotick<=0||!creepImages)return
   if(!matProgram){
     matProgram=program(bioVert,bioFrag)
     creepTextures={}
     for(const [key,img] of Object.entries(creepImages)){
       creepTextures[key]=imageTexture(img)
       for(const axis of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(T,axis,g.REPEAT)
     }
   }
   const q=matProgram()
   bind(q,'shadows',0,shadow);bind(q,'noiseMap',1,noise)
   bind(q,'creepDiffuse',2,creepTextures.diffuse);bind(q,'creepSpecular',3,creepTextures.specular)
   bind(q,'heightmap',4,v.powder?cover:noise);bind(q,'creepEdge',5,creepTextures.edge)
   bind(q,'elevMap',6,elevTex);bind(q,'creepSurface',7,creepTextures.surface);bind(q,'creepNoise',8,creepTextures.noise)
   g.uniformMatrix4fv(q('sun'),false,v.sun)
   g.uniformMatrix4fv(q('projection'),false,v.matrix)
   g.uniform3f(q('light'),...v.light)
   g.uniform3f(q('eye'),...v.eye)
   g.uniform1f(q('time'),v.t)
   g.uniform1f(q('rainMix'),v.rainMix??(v.look===2?1:0))
   g.uniform1f(q('snowMix'),v.powder?(v.snowAlpha??1):0)
   uploadSparks(q,v.sparks)`

// Selective regeneration keeps the menu pack's independent weather transitions
// intact even where the older 03.3 generator does not yet reproduce them.
export function withMenuCreep(code, elevation, snapshot) {
  function replace(pattern, value) {
    if (!pattern.test(code)) throw Error('Missing menu creep anchor ' + pattern)
    code = code.replace(pattern, () => value)
  }
  code = code.replace(/^import bioAtlasUrl .*\n/m, '').replace('let bioField = null\n', '')
    .replace(/function unpackBioLuma4\(img\) \{[\s\S]*?\n\}\n\n/, '')
    .replace('pulsing 3D Zerg Creep', 'PLACEHOLDER_SC2 Zerg creep')
  replace(/^const bioVert=header\+.*;$/m, shaders(elevation, snapshot))
  replace(/  let matProgram=null,[\s\S]*?   uploadSparks\(q,v.sparks\)/, draw)
  replace(/function makeGPU\(gl,terrainImage,apronImage(?:,creepImages)?\)/, 'function makeGPU(gl,terrainImage,apronImage,creepImages)')
  replace(/function makeWorld\(gl,img,apron(?:,creepImages)?\)\{\n const gpu=makeGPU\(gl,img,apron(?:,creepImages)?\)/,
    'function makeWorld(gl,img,apron,creepImages){\n const gpu=makeGPU(gl,img,apron,creepImages)')
  replace(/  const \[land, apron, (?:bioAtlas|creepImages)\][\s\S]*?  const world = battle3.makeWorld\(gl, land, apron(?:, creepImages)?\)/,
    `  const [land, apron, creepImages] = await Promise.all([
    loadImage(landUrl),
    loadImage(apronUrl),
    options.loadCreepImages?.(),
  ])
  const world = battle3.makeWorld(gl, land, apron, creepImages)`)
  return code
}
