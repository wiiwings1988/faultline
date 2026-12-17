import {Color,ShaderMaterial} from 'three'

const vertexShader = `
uniform vec2 ageSeed[PUFF_LIMIT];
varying vec2 state;
varying vec3 entry, ray;
varying float depthStep;
void main(){
  mat4 view = modelViewMatrix*instanceMatrix;
  state = ageSeed[gl_InstanceID];
  entry = position;
  // The battle camera is orthographic. A step along this local ray adds
  // the same amount of window depth anywhere inside this instance.
  ray = normalize(inverse(mat3(view))*vec3(0.,0.,-1.));
  depthStep = .5*(projectionMatrix*view*vec4(ray,0.)).z;
  gl_Position = projectionMatrix*view*vec4(position,1.);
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
  float stepSize = halfSpan/3.;
  float offset = mid-halfSpan+stepSize*.5;
  float density = 0., front = mid;
  for(int i=0;i<6;i++,offset+=stepSize){
    vec3 p = entry+offset*ray;
    vec3 uv = p*.78+vec3(state.y, -.24*age, .17*age);
    vec3 curl = textureLod(noiseMap,uv,0.).xyz-.5;
    float grain = textureLod(noiseMap,uv*2.65+curl*.38,0.).x-.5;
    float edge = 1.-smoothstep(.14,.49,length(p+curl*.32));
    float rho = edge*(1.-smoothstep(.39,.5,length(p)))
              *smoothstep(-.33,.23,curl.z+grain*.67+.14-.19*age);
    if(rho>.05) front = min(front,offset);
    density += rho*stepSize;
  }
  float fade = smoothstep(0.,.035,age)*(1.-smoothstep(.42,1.,age));
  float opacity = (1.-exp(-density*3.8))*fade*.68;
  if(opacity<.004) discard;
  gl_FragDepth = clamp(gl_FragCoord.z+front*depthStep,0.,1.);
  #ifdef RUPTURE
    // Negative seeds mark low, cool dust kicked up by the landing.
    float hot = ignition*(1.-smoothstep(.015,.21,age))*step(0.,state.y);
    vec3 smoke = state.y<0. ? mix(vec3(.21,.18,.15),vec3(.5,.47,.43),age)
                           : mix(tint,vec3(.22,.24,.26),age);
    smoke = mix(smoke,vec3(2.3,.48,.034),hot*(.6+density));
    opacity *= mix(.54,1.,ignition);
  #else
    vec3 smoke = mix(tint,vec3(.63,.70,.77),.32+.48*age);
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
