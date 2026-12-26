import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {dot, float, max, normalViewGeometry, positionViewDirection, pow, vec3} from 'three/tsl'
import {steelBuilder} from '../night-shift/metalwork.mjs'

// Public Storm survey coordinates. The wet reflection, physical filament
// and lamp housing all use this one station, independent of the camera.
export const pole = Object.freeze({x:3136,z:7524})
export const bulb = Object.freeze({x:3111,z:7537,height:59})

export function buildRoadLamp(region,relief,storm,light) {
  const {x,z}=pole
  const level=relief.heightAt(x,z)
  // Only the arm may overhang the walkable low route. Do not plant a
  // new obstacle if the underlying map or its ramp changes in the future.
  for (let i=-8;i<=8;i+=2) for (let j=-8;j<=8;j+=2) {
    const p={x:x+i,y:z+j}, f=region.fieldAt(p.x,p.y)
    if (region.walkable(p)||f.ramp||f.flooded) return null
  }
  const kit=steelBuilder('riverside-lamp',-2)
  const {add,bar,rod,pipe}=kit
  const soot=0x242726, steel=0x555957, copper=0x966044, rust=0xb15028, rim=0xbbaa86
  const u=bulb.x-x,v=bulb.z-z,h=bulb.height
  // Chipped octagonal concrete plinth and a flared, bolted cast shoe.
  // The bottom course is driven into the sloping rock on each side.
  const foot=new T.CylinderGeometry(6.7,7.8,9,8,1,false,Math.PI/8)
  const pos=foot.attributes.position
  for(let i=0;i<pos.count;i++) {
    if(pos.getY(i)<0) pos.setY(i,relief.heightAt(x+pos.getX(i),z+pos.getZ(i))-level-2.5)
  }
  foot.computeVertexNormals()
  add(foot,0x797467)
  function sleeve(a,b,r,color,n=10) {
    rod([0,a,0],[0,b,0],r,color,n)
  }
  sleeve(4.2,5.6,5.94,soot)
  sleeve(5.46,6.05,5.87,rim)
  add(new T.CylinderGeometry(2.62,4.37,10,10).translate(0,11,0),steel)
  sleeve(15.5,44,1.97,steel)
  sleeve(43.8,73.8,1.37,soot)
  for(const [base,r] of [[6.1,4.67],[15.3,3.2],[18.8,2.5],[42.7,2.7],[68,2.08],[72.5,2.4]]) {
    sleeve(base,base+1.69,r,copper)
    sleeve(base+1.23,base+1.63,r+.11,rim)
  }
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3
    const p=Math.cos(a)*4.73,q=Math.sin(a)*4.73
    rod([p,5.82,q],[p,6.98,q],.63,0x64574b,6)
    rod([p,6.42,q],[p*.54,14.7,q*.54],.42,rust)
  }
  bar(-1.94,24.52,.39,3.63,8.18,5.78,soot)
  bar(-2.13,24.64,3.51,3.79,7.68,.78,steel)
  for (let i=0;i<3;i++) bar(-2.16,25.38+i*.85,3.92,2.86,.27,.6,rim)
  // Angled truss, exposed cable and porcelain insulators.
  rod([0,71.92,0],[u,73.16,v],1.14,steel)
  rod([0,49,0],[u*.62,72.63,v*.62],.88,rust)
  rod([0,61,0],[u*.264,59.07,v*.264],.44,rim)
  rod([u,73.5,v],[u,h+6.72,v],.95,copper)
  pipe([[-3.2,27.1,2],[-2.1,43.3,1.85],[-1.3,69.5,2.4],
    [u*.25,69.7,v*.25+1],[u*.64,67.4,v*.64],[u,71.28,v],[u,h+5.06,v]],.37,soot)
  for (const s of [0,.61,1]) {
    const p=u*s,q=v*s,b=72+s*1.22
    rod([p,b-.94,q],[p,b+2.44,q],1.56,soot)
    rod([p,b+1.41,q],[p,b+1.91,q],1.86,rim)
  }

  // Umbrella, Fresnel glass and a wire guard, sized for the 1x battlefield.
  add(new T.CylinderGeometry(1.79,6.53,4.14,12).translate(u,h+7.32,v),rust)
  rod([u,h+4.67,v],[u,h+5.4,v],6.8,soot,12)
  rod([u,h+4.24,v],[u,h+4.74,v],6.57,rim,12)
  add(new T.CylinderGeometry(4.6,3.92,9.8,12).translate(u,h-.58,v),0xffb15f,2.04)
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3,ca=Math.cos(a),sa=Math.sin(a)
    rod([u+ca*5.14,h+4.42,v+sa*5.14],[u+ca*4.37,h-5.39,v+sa*4.37],.32,soot)
  }
  for (const offset of [1.21,-2.34]) {
    add(new T.TorusGeometry(offset>0?4.8:4.53,.32,5,16).rotateX(-Math.PI/2)
      .translate(u,h+offset,v),copper)
  }
  rod([u,h-6.35,v],[u,h-5.33,v],4.66,steel,12)
  rod([u,h-6.64,v],[u,h-6.33,v],3.82,rim,12)
  const part=kit.assemble()
  const root=part.root
  // The post has a separate culling centre on the low road, in world units.
  root.position.set(x,level,z)
  light.color.setHex(0xffae5e)
  light.distance=148
  light.position.set(bulb.x,level+h-3,bulb.z)
  const lens=root.getObjectByName('riverside-lamp.lights').material
  const haze=new MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  })
  const span=pow(max(0,dot(normalViewGeometry,positionViewDirection)),6.4)
  haze.colorNode=vec3(1,.43,.13)
  haze.opacityNode=span.mul(float(.004).add(storm.mul(.102)))
  const halo=new T.Mesh(new T.SphereGeometry(28,20,12),haze)
  halo.position.set(u,h,v)
  halo.name='riverside-lamp.rain-halo'
  halo.renderOrder=21
  function attachLight() {root.add(halo)}
  function update(rain,active) {
    lens.color.setScalar(.14+1.88*rain)
    light.intensity=active ? (240+rain*11200) : 0
    halo.visible=active&&rain>.015
  }
  return {
    root,level,attachLight,update,
    dispose(){
      root.remove(halo)
      halo.geometry.dispose()
      haze.dispose()
      light.intensity=0
      part.dispose()
    },
  }
}
