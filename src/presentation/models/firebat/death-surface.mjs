import {BufferAttribute,Vector3} from 'three'

// A common bind-space position across rigid parts keeps the cut attached to
// each shell as the suit falls. The depth and colour passes share one mask.
export function prepareDeathSurface(geometry,bones){
  const {position,skinIndex}=geometry.attributes
  const points=new Float32Array(position.count*3)
  const p=new Vector3()
  for(let i=0;i<position.count;i++){
    const b=bones[skinIndex.getX(i)]
    p.fromBufferAttribute(position,i).applyMatrix4(b.matrixWorld).toArray(points,3*i)
  }
  geometry.setAttribute('suitBind',new BufferAttribute(points,3))
}

const acid=`
  vec3 p=vSuitBind+vec3(woundSeed,0.,0.);
  float pit=coalNoise(p*3.8)*.56+coalNoise(p*13.)*.27+coalNoise(p*29.)*.17;
  float rim=pit-.92*smoothstep(.08,2.34,woundAge)+.15-.22*vSuitBind.y;
  rim+=.73*(1.-smoothstep(0.,.42,woundAge));
  if(rim<0.)discard;
`
const eaten=`
  vec3 p=vSuitBind;
  p.x*=woundSeed<.5?-1.:1.;
  float chips=coalNoise(p*14.)*.064+coalNoise(p*33.)*.024;
  float upper=length((p-vec3(.34,2.60,.12))*vec3(.85,1.,.87));
  float lower=length((p-vec3(-.61,1.94,-.25))*vec3(.91,.88,.86));
  float teeth=.038*cos(atan(p.z+.14,p.x+.01)*16.);
  float rim=min(upper-1.50*smoothstep(.035,.42,woundAge),
                lower-1.31*smoothstep(.34,.77,woundAge))+chips+teeth;
  if(rim<0.)discard;
`
const corrode=`
  float etch=1.-smoothstep(.035,.25,rim);
  float fizz=1.-smoothstep(.005,.078,rim);
  outgoingLight=mix(outgoingLight,outgoingLight*vec3(.32,.55,.09),etch)
    +vec3(.16,.57,.012)*fizz*(.78+.22*sin(17.*woundAge+pit*18.));
`
const torn=`
  outgoingLight=mix(vec3(.19,.013,.004),outgoingLight,smoothstep(.01,.12,rim));
`
export class DeathSurface {
  constructor(type,id){
    this.key=type
    this.age={value:0}
    this.seed={value:(id*.61803398875)%1}
  }
  compile(shader,depth){
    const melt=this.key==='disintegrate'
    shader.uniforms.woundAge=this.age
    shader.uniforms.woundSeed=this.seed
    shader.vertexShader='attribute vec3 suitBind; varying vec3 vSuitBind;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vSuitBind=suitBind;')
    shader.fragmentShader='varying vec3 vSuitBind; uniform float woundAge, woundSeed;\n'+
      shader.fragmentShader.replace('#include <alphahash_fragment>',(melt?acid:eaten)+'\n#include <alphahash_fragment>')
    if(!depth)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      (melt?corrode:torn)+'\n#include <opaque_fragment>')
  }
}
