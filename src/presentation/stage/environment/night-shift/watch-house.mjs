import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Fn, float, mix, modelWorldMatrix, positionGeometry, positionLocal, sin, smoothstep, uv, vec3, vec4} from 'three/tsl'
import {terrainLab} from '../../../../domain/shared.ts'
import {createWindTsl} from '../weather/wind-shader.mjs'
import {steelBuilder} from './metalwork.mjs'

const iron=0x505556, tar=0x242828, old=0x91442a, rim=0xa39879, zinc=0x708c87
const {angle}=terrainLab.road

// The upper edge is laced onto the outboard crossbar. Cut the bottom edge
// in the mesh so the shadow and the reflected silhouette retain the tears.
function stormCurtain(wind) {
  const g = new T.PlaneGeometry(1,1,30,12)
  const {position,uv:coords}=g.attributes
  for(let i=0;i<position.count;i++){
    const u=coords.getX(i),f=1-coords.getY(i)
    const nick=Math.max(0,1-Math.abs(u-.24)*17)*2.6+Math.max(0,1-Math.abs(u-.79)*13)*1.34
    const h=7.25-nick+.39*Math.sin(u*23)+.23*Math.sin(u*83)
    position.setXYZ(i,86.42+u*9.64,15.93-h*f,-2.08+.42*Math.sin(u*24)*(.22+f))
  }
  g.computeVertexNormals()
  const mat=new MeshStandardNodeMaterial({roughness:.89,side:T.DoubleSide})
  const {envBase,envSpring,envWind,envTime}=createWindTsl(wind)
  mat.positionNode=Fn(()=>{
    const p=modelWorldMatrix.mul(vec4(positionGeometry,1)).xz
    const t=uv().y.oneMinus()
    const wave=sin(envTime.mul(3.6).add(uv().x.mul(10)).sub(t.mul(7.4)))
    const d=envWind.xy.mul(envBase(p)).add(envSpring(p,float(.9)).mul(2))
    const across=d.x.mul(Math.cos(angle)).add(d.y.mul(Math.sin(angle)))
    const front=d.y.mul(Math.cos(angle)).sub(d.x.mul(Math.sin(angle)))
    const bend=t.mul(t)
    return positionLocal.add(vec3(across.mul(.6),wave.mul(.14),front.mul(.37).add(wave.mul(.29))).mul(bend))
  })()
  mat.colorNode=Fn(()=>{
    const band=smoothstep(.044,.059,uv().y.sub(.32).abs()).oneMinus()
    const wear=sin(uv().x.mul(92)).mul(.09).add(uv().y.mul(.32)).add(.53)
    return vec4(mix(vec3(.31,.072,.026),vec3(.61,.46,.23),band).mul(wear),1)
  })()
  const mesh=new T.Mesh(g,mat)
  mesh.name='well.windbreak'
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}

function landing({rod,bar,pipe,add}) {
  // The access bridge lands on the back flange before the pulley.
  for(const z of [-18.1,-12.1]){
    bar(81.5,1.28,z,10.75,.51,.91,iron,.164)
    rod([77.1,.24,z],[77.1,5.4,z],.26,old)
    rod([86.46,2.55,z],[86.46,7.13,z],.22,iron)
    rod([77.1,5.33,z],[86.46,7,z],.18,rim)
    rod([77.1,3.06,z],[86.46,4.73,z],.14,old)
  }
  for(let i=0;i<12;i++)bar(76.87+.86*i,1.02+i*.147,-15.1,.76,.41,6.33,i%4?iron:old)
  bar(86.75,6.4,-14,.53,7.61,5.74,iron)
  bar(86.42,8.57,-14,.21,1.34,4.14,0xffc383,0,.83)
  // Drum, flanged ends and cable feeding the lowered hook.
  for(const z of [1.92,6.24]){
    bar(70.8,.47,z,4.63,.74,1.17,tar)
    bar(70.8,2.5,z,1.61,4.18,.82,iron)
    rod([70.8,4,z-.57],[70.8,4,z+.57],.78,rim)
  }
  for(const z of [2.48,5.72]){
    rod([70.8,4,z-.16],[70.8,4,z+.16],2.93,old,16)
    add(new T.TorusGeometry(2.87,.17,6,18).translate(70.8,4,z),rim)
  }
  for(let i=0;i<10;i++)add(new T.TorusGeometry(1.93,.188,6,14).translate(70.8,4,2.79+i*.296),tar)
  pipe([[72.69,4,3],[74,4,-1.6],[77.57,7.3,-5],[79.4,10.62,-8]],.15,tar)
  // Hooded, caged alarm on a stayed service mast above the booth.
  rod([103,16,-16],[103,32,-16],.34,iron,9)
  for(const x of [99,106])rod([x,18.7,-16],[103,27,-16],.16,old)
  rod([103,30.2,-16],[103,31.45,-16],.77,tar)
  bar(103,32.05,-16,.89,1.21,.89,0xff5720,0,2.4)
  rod([103,32.65,-16],[103,32.99,-16],.75,rim)
  for(let i=0;i<2;i++){
    const high=i*2.34
    pipe([[70.45,38+high,27.5],[81.6,28+high,14.2],[92,25.4+high,-1],[103,27.14+high,-16]],i ? .084 : .15,tar)
  }
}

export function buildWatchHouse(wind) {
  const kit=steelBuilder('pump-control')
  const {bar,rod,pipe,add}=kit
  landing(kit)
  // Hanger rails stop clear of the yellow jib, the chain hoist at x=81.5
  // and the back fence at z=-19.85. All seats are inside the blocked shaft.
  for(const x of [86.6,105.6]){
    bar(x,-1.7,-19.07,1.77,6.72,2.43,iron)
    bar(x,1.74,-10.8,1.14,1.18,16.82,tar)
    rod([x,-4.2,-19.35],[x,1.58,-6.4],.51,old)
    for(const z of [-18,-4.1]){
      bar(x,10.03,z,.72,16.7,.76,iron)
      for(const y of [2.76,8.77,17.44])bar(x,y,z,1.17,.53,1.22,rim)
    }
  }
  bar(96,2.3,-11.1,20.2,.64,16.1,iron)
  bar(96,2.06,-3.12,21.7,.62,.74,old)
  for(let i=0;i<15;i++)bar(86.64+i*1.34,2.77,-4.68,1.14,.32,3.1,i%3?zinc:iron)
  bar(96,10.36,-12.06,17.87,15.76,11.48,tar)
  for(let i=0;i<9;i++){
    const x=87.86+i*2.04
    bar(x,5.72,-6.14,1.93,5.61,.42,i%4?old:iron)
    bar(x,5.49,-5.8,.16,4.8,.34,zinc)
    for(let j=0;j<2;j++){
      if((i===1&&j===0)||(i===2&&j===1))continue
      const glow=.47+.84*Math.sin(i*1.06+j*.4)**2
      bar(x,10.75+j*3.18,-6.18,1.8,2.93,.35,0xffaf56,0,glow)
    }
    bar(x-1,12.21,-5.94,.19,7.72,.45,zinc)
  }
  for(const h of [8.89,12.3,15.51])bar(96,h,-5.98,19.1,.32,.8,iron)
  bar(96,8.66,-5.76,19.04,.33,1.23,rim)
  for(let i=0;i<4;i++){
    bar(105.12,12.32,-8.31-i*2.28,.41,5.5,1.99,0xe39850,0,.7-i*.12)
    bar(105.43,12.32,-7.22-i*2.28,.39,6.21,.28,iron)
  }
  bar(105.41,8.92,-11.91,1.04,.51,11.99,rim)
  for(let i=0;i<8;i++)bar(105.38,5.75,-7.33-i*1.35,.49,5.21,.98,old)

  // Corrugated zinc canopy, one panel peeled up to expose the roof purlins.
  for(const z of [-18.23,-10.1,-3.24]){
    bar(96,18.06,z,22.6,.64,.69,iron,-.054)
  }
  for(let i=0;i<15;i++){
    const x=85.72+i*1.48
    const h=18.54-(x-96)*.054
    const length=i===11?8.19:i===12?12.45:16.77
    const trim = (i===11||i===12) ? 0 : .38*Math.sin(i*7.27)
    const metal = [zinc,iron,0x586d64,0x746457,0x5e574c,0x625041,0x62746f][i%7]
    bar(x,h,-19.53+(length+trim)/2,1.49,.32,length+trim,metal,-.054)
    bar(x-.66,h+.21,-19.53+(length+trim)/2,.16,.29,length+trim,tar)
    for(const z of [-18.93,-20.25+length+trim]){
      rod([x-.44,h+.08,z],[x-.44,h+.31,z],.14,rim,6)
    }
    if(i===11||i===12){
      const broken=16.77-length
      const wing=new T.BoxGeometry(1.48,.24,broken)
      wing.translate(0,0,broken*.5).rotateX(i===11?-.68:-.33)
      add(wing.translate(x,h,-19.53+length),i===11?old:iron)
    }
  }
  bar(96,18.34,-2.87,22.33,.55,.5,old,-.054)
  for(const x of [86.31,96.29]){
    rod([x,15.94,-6],[x,15.94,-2.06],.13,iron)
    rod([x,13.35,-5.89],[x,15.94,-2.06],.125,iron)
  }
  rod([86.3,15.94,-2.06],[96.53,15.94,-2.06],.16,rim)
  // A baffled ventilator, service ladder and a pair of insulated feeds.
  rod([91,18,-15],[91,21.24,-15],1.32,old,12)
  for(const h of [20.6,21.3,22])rod([91,h,-15],[91,h+.22,-15],1.86,tar,12)
  rod([91,20.97,-15],[91,22,-15],.68,iron,12)
  for(const x of [99,102.4]){
    rod([x,2.48,-3.93],[x,19.43,-3.93],.17,rim)
    pipe([[x,19.38,-3.93],[x,20.43,-4.41],[x,20.32,-5.67],[x,18.36,-6.03]],.17,rim)
  }
  for(let i=0;i<11;i++)rod([99,3.85+i*1.4,-3.93],[102.4,3.85+i*1.4,-3.93],.12,iron)
  for(const z of [-13.31,-15.53]){
    pipe([[105,6.73,z],[107.63,6.73,z],[108.67,5.34,z],[108.67,1.55,z],[110.35,.21,z],[116.8,-1.3,z]],.38,old)
    for(const y of [2.13,4.8])rod([108.67,y,z],[108.67,y+.42,z],.59,iron)
  }
  const house=kit.assemble()
  house.root.add(stormCurtain(wind))
  return house
}
