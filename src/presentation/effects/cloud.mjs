import {Color,ShaderMaterial} from 'three'

const vertexShader = `
uniform vec2 ageSeed[PUFF_LIMIT];
varying vec2 state;
varying vec3 entry, ray;
varying float depthStep;
void main(){
  mat4 view = modelViewMatrix*instanceMatrix;
  vec4 viewPos = view*vec4(position,1.);
  state = ageSeed[gl_InstanceID];
  entry = position;
  // Support both the orthographic battle camera and the perspective main-menu diorama camera.
  vec3 viewDir = projectionMatrix[2][3] == 0. ? vec3(0.,0.,-1.) : normalize(viewPos.xyz);
  ray = normalize(inverse(mat3(view))*viewDir);
  vec3 rayView = (view*vec4(ray,0.)).xyz;
  vec4 centerView = view*vec4(0.,0.,0.,1.);
  depthStep = projectionMatrix[2][3] == 0.
    ? .5*(projectionMatrix*vec4(rayView,0.)).z
    : .5*(-projectionMatrix[3][2]/(projectionMatrix[2][3]*max(1.,centerView.z*centerView.z)))*rayView.z;
  gl_Position = projectionMatrix*viewPos;
}`

const fragmentShader = `
uniform highp sampler3D noiseMap;
uniform vec3 tint;
uniform float ignition;
varying vec2 state;
varying vec3 entry, ray;
varying float depthStep;
void main(){
  // Integrate only inside the puff. The mesh is a shared unit cube.
  float mid = -dot(entry,ray);
  float d = .25 - dot(entry,entry) + mid*mid;
  if(d<=0.) discard;
  float age = state.x;
  float halfSpan = sqrt(d);
  float stepSize = halfSpan/7.;
  float offset = mid-halfSpan+stepSize*.5;
  float density = 0., ridgeAcc = 0., front = mid;
  for(int i=0;i<14;i++,offset+=stepSize){
    vec3 p = entry+offset*ray;
    vec3 uv = p*.78+vec3(state.y, -.24*age, .17*age);
    vec3 curl = textureLod(noiseMap,uv,0.).xyz-.5;
    float grain = textureLod(noiseMap,uv*2.65+curl*.38,0.).x-.5;
    float micro = textureLod(noiseMap,uv*5.6+curl*.52,0.).y-.5;
    float edge = 1.-smoothstep(.15,.49,length(p+curl*.32+micro*.05));
    float field = curl.z+grain*.68+micro*.34+.14-.19*age;
    float rho = edge*(1.-smoothstep(.39,.5,length(p)))
              *smoothstep(-.29,.21,field);
    if(rho>.05) front = min(front,offset);
    density += rho*stepSize;
    ridgeAcc += rho*smoothstep(.02,.28,field)*stepSize;
  }
  float fade = smoothstep(0.,.035,age)*(1.-smoothstep(.42,1.,age));
  float opacity = (1.-exp(-density*4.1))*fade*.72;
  if(opacity<.004) discard;
  gl_FragDepth = clamp(gl_FragCoord.z+front*depthStep,0.,1.);
  #ifdef RUPTURE
    // Negative seeds mark low, cool dust kicked up by the landing.
    float hot = ignition*(1.-smoothstep(.015,.23,age))*step(0.,state.y);
    float crease = clamp(ridgeAcc/max(.02,density),0.,1.);
    vec3 smoke = state.y<0. ? mix(vec3(.21,.18,.15),vec3(.5,.47,.43),age)
                           : mix(tint,vec3(.20,.22,.25),age);
    smoke *= .76+.42*crease;
    smoke = mix(smoke,vec3(2.85,.56,.038),hot*(.52+density*1.15+.35*crease));
    opacity *= mix(.56,1.,ignition);
  #else
    float crease = clamp(ridgeAcc/max(.02,density),0.,1.);
    vec3 smoke = mix(tint,vec3(.63,.70,.77),.30+.48*age)*(.84+.28*crease);
  #endif
  gl_FragColor = vec4(smoke,opacity);
  #include <colorspace_fragment>
}`

// Both kinds of smoke integrate the same 3D field and write the front depth.
export function cloudMaterial(asset,tint,states,style) {
  return new ShaderMaterial({
    defines:{PUFF_LIMIT:states.length/2,...(style?{RUPTURE:1}:{})},
    vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{ignition:{value:style==='char'?0:1},noiseMap:{value:asset.field},tint:{value:new Color(tint)},ageSeed:{value:states}}
  })
}
