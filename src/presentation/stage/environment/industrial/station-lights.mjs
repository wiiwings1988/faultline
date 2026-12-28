import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute, float, mix} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {asUniformNode} from '../tsl-material.mjs'

const tar=0x26282a, iron=0x53595a, trim=0xaa8d64, oxide=0x984723, amber=0xffb366
const up=new T.Vector3(0,1,0)

// One opaque draw per visible station, including both the casing and lens.
// The extra channel is linear emission, separate from the painted steel.
function fixtures(shaft) {
  const parts=[]
  function part(g,color,gain=0) {
    const tint=new T.Color(color)
    const {normal,position}=g.attributes
    const pigment=new Float32Array(position.count*3)
    const glow=new Float32Array(pigment.length)
    for(let i=0;i<position.count;i++) {
      const shade=gain ? .085 : .79+.2*normal.getY(i)
      pigment.set([tint.r*shade,tint.g*shade,tint.b*shade],3*i)
      if(gain)glow.set([tint.r*gain,tint.g*gain,tint.b*gain],3*i)
    }
    g.setAttribute('color',new T.BufferAttribute(pigment,3))
    g.setAttribute('stationGlow',new T.BufferAttribute(glow,3))
    parts.push(g)
  }
  function box(x,y,z,w,h,d,color,gain=0,yaw=0) {
    part(new T.BoxGeometry(w,h,d).rotateY(yaw).translate(x,y,z),color,gain)
  }
  function rod(a,b,r,color) {
    const origin=new T.Vector3(...a)
    const dir=new T.Vector3(...b).sub(origin)
    origin.addScaledVector(dir,.5)
    const g=new T.CylinderGeometry(r,r,dir.length(),6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()))
    part(g.translate(origin.x,origin.y,origin.z),color)
  }

  let source
  if (shaft) {
    // Inside the raised rim, the rear-left bracket looks down into the
    // opening and clears the jib. The fascia lights sit between skirt ribs.
    box(-30,1,-10,6,2.3,6,tar)
    box(-30,2.27,-10,5.6,.53,5.6,oxide)
    rod([-30,1.6,-10],[-30,17,-10],.99,iron)
    rod([-30,16.5,-10],[-19,16.5,-10],.94,trim)
    rod([-30,8.4,-10],[-22,16.5,-10],.5,oxide)
    box(-19,15.98,-10,6.6,2.42,7.5,iron)
    box(-19,14.7,-10,7.3,.74,8.4,tar)
    box(-19,13.1,-10,5.8,2.55,6.9,amber,2.23)
    for(const z of [-12.2,-10,-7.8])box(-19,17.46,z,5.84,.82,.6,trim)
    for(const side of [-1,1]){
      box(side*22,-10.3,41.16,14.4,5.26,2.23,tar)
      box(side*22,-8.05,42.45,15.3,.86,3.77,iron)
      box(side*22,-10.76,42.53,11.46,2.34,.49,0xff953d,.91)
      box(side*22,-10.61,42.88,.78,3.3,.31,trim)
    }
    source=new T.Vector3(-18,10,-10)
  } else {
    // Foundry centres in the map layer are offset by (+115,+21) from
    // the GLB origin. Retain the quay's nonuniform stretch and orientation.
    const s=Math.SQRT1_2
    const wall=(u,y,d,w,h,t,color,gain=0)=>box(
      38+(u+d)*s,y,50+(d-u)*s,w,h,t,color,gain,Math.PI/4)
    wall(0,20.8,4.93,16.7,1.18,5.79,iron)
    wall(0,20.27,7.74,16.9,.76,.51,oxide)
    wall(0,19.37,5.65,13.1,1.82,1.83,tar)
    wall(0,18.83,6.78,11.7,1.39,.92,amber,2.05)
    for(const side of [-1,1]) {
      wall(side*7.25,18.47,3.88,1.01,5.42,2.03,tar)
      wall(side*4.17,18.96,7.31,.36,1.91,.38,trim)
    }
    // Short pools of furnace light between original cooling louvers.
    // The asymmetric loading makes the wet quay read from the main base.
    for (const [x,heat] of [[-37.67,.74],[-11,1.17],[15.67,.43]]) {
      box(x,19.84,61.33,20,.85,2.17,iron)
      for(let i=0;i<6;i++){
        const y=10.05+1.2*i
        box(x,y,61.11,18.8,.48,.24,0xff9d48,heat*(.68+.28*Math.sin(i+heat)))
      }
      for(const d of [-5.37,0,5.37])box(x+d,13.54,61.52,.47,9.51,.46,iron)
    }
    source=new T.Vector3(38+8.8*s,17,50+8.8*s)
  }
  const geometry=mergeGeometries(parts)
  for(const g of parts)g.dispose()
  return {geometry,source}
}

export function createStationLights(layer,uniforms,light) {
  const rain=asUniformNode(uniforms.industrialRain??uniforms.terrainWet)
  const material=new MeshStandardNodeMaterial({vertexColors:true,metalness:.42})
  material.roughnessNode=mix(.63,.37,rain)
  material.emissiveNode=attribute('stationGlow','vec3').mul(float(.048).add(rain.mul(1.57)))
  const stations=[], kits=new Map()
  for(const host of layer.children){
    const shaft=host.name==='theme.service-shaft'
    if(!shaft&&host.name!=='theme.foundry')continue
    const {x,z}=host.position
    if((x-2840)**2+(z-7576)**2<=600**2)continue
    if(!kits.has(shaft))kits.set(shaft,fixtures(shaft))
    const kit=kits.get(shaft)
    const mesh=new T.Mesh(kit.geometry,material)
    mesh.name=shaft?'station.hoist-lamps':'station.loading-lamps'
    mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    host.add(mesh)
    host.updateMatrix()
    const source=kit.source.clone().applyMatrix4(host.matrix)
    const scale=Math.min(1.6,host.scale.x)
    stations.push({host,mesh,source,scale,shaft,viewZ:source.z-source.y/Math.tan(.7)})
  }

  // Borrow one map-owned slot across all stations.
  light.color.setHex(0xffa758)
  function update(time,camera,profile) {
    const {x,y,w,h}=camera.bounds()
    let choice=null,best=Infinity,runner=Infinity
    const enabled=profile?.tier!=='low'&&!camera.fit&&rain.value>.015
    for(const station of stations){
      const {host,source,mesh,shaft,scale,viewZ}=station
      mesh.visible=!camera.fit
      if(!host.visible||!enabled)continue
      // Project the light onto the same 40-degree ground view as the stage.
      const dx=source.x-x-w*.5, dz=viewZ-y-h*.5
      if(Math.abs(dx)>w*.5+44 || Math.abs(dz)>h*.5+44)continue
      const weight=(shaft?1.28:1)/Math.max(.68,scale)
      const score=(dx*dx+dz*dz)*weight
      if(score<best){runner=best;best=score;choice=station}
      else runner=Math.min(score,runner)
    }
    // MapThemes already ran its per-child cull before calling update.
    if(!choice){light.intensity=0;light.distance=1;return}
    const {source,scale,shaft,viewZ}=choice
    light.color.setHex(0xffa758)
    const edge=Math.min(source.x-x,x+w-source.x,viewZ-y,y+h-viewZ)
    // Dim to zero as the two best stations approach a tie, avoiding a
    // visible point-light jump even when panning the camera during pause.
    const handoff=T.MathUtils.smoothstep(Math.sqrt(runner)-Math.sqrt(best),0,52)
    light.position.copy(source)
    light.distance=(shaft?39:46)*scale
    light.intensity=(shaft?460:780)*scale*scale*rain.value*handoff*T.MathUtils.smoothstep(edge,-44,40)
  }
  return {
    update,
    dispose(){
      light.intensity=0
      for(const {mesh} of stations)mesh.removeFromParent()
      stations.length=0
      for(const {geometry} of kits.values())geometry.dispose()
      kits.clear()
      material.dispose()
    },
  }
}
