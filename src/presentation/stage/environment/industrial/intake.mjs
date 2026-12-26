import * as T from 'three'
import {steelBuilder} from '../night-shift/metalwork.mjs'

// Cooling-water manifold for this particular river bank. Its two intake
// elbows end below the existing water surface. Only install if the entire
// route is on the original blocked bank or in water.
export function buildIntake(mount,region,relief){
  const world=new T.Vector3(),m=mount.matrixWorld
  const scale=new T.Vector3().setFromMatrixScale(m).y
  const sample=(u,v)=>world.set(u,0,v).applyMatrix4(m)
  const level=(region.fieldAt(m.elements[12],m.elements[14]).water-m.elements[13])/scale
  for(let u=-163;u>=-279;u-=2)for(let v=-5;v<=24;v+=2){
    const {x,z}=sample(u,v)
    if(region.walkable({x,y:z})||region.fieldAt(x,z).ramp)return
    if(u<=-269&&!region.fieldAt(x,z).flooded)return
  }
  const kit=steelBuilder('bank-intake',level)
  const {bar,rod,pipe,add}=kit
  const tar=0x242828,iron=0x505660,rust=0x9d4a2b,brass=0xbe8048,zinc=0x8c9792
  const base=(u,v)=>{const {x,z}=sample(u,v);return (relief.heightAt(x,z)-m.elements[13])/scale}
  // Narrow trestle. Each leg has its own embedded foot; the end span
  // hangs from two ties instead of standing on a guessed riverbed.
  const stations=[-175,-195,-217,-235]
  for(const u of stations){
    const feet=[-1,20].map(v=>base(u,v))
    for(const [i,v] of [-1,20].entries()){
      const bottom=feet[i]
      bar(u,bottom-1,v,6.1,4,6.1,iron)
      bar(u,bottom+1.15,v,5.23,.51,5.23,tar)
      bar(u,(14.8+bottom)/2,v,1.55,14.8-bottom,1.76,iron)
      for(const s of [-1,1])bar(u+s*.78,(14.8+bottom)/2,v,.22,14.8-bottom,2.06,zinc)
      rod([u,bottom+1.5,v],[u,14,i===0?20:-1],.49,rust)
    }
    bar(u,14.73,9.5,2.1,1.21,24,iron)
    for(const v of [4,15])bar(u,15.55,v,3.5,1.1,6.2,tar)
  }
  for(const v of [-1,20]){
    for(let i=0;i<stations.length-1;i++){
      const a=stations[i],b=stations[i+1]
      rod([a,base(a,v)+2.3,v],[b,14,v],.45,iron)
      rod([b,base(b,v)+2.3,v],[a,14,v],.4,zinc)
    }
    bar(-217,13.1,v,105.5,1.88,1.62,iron)
    bar(-217,12.04,v,105.5,.42,2.2,rust)
    rod([-235,13,v],[-235,32.7,v],.86,zinc)
    rod([-235,32,v],[-222,14.2,v],.57,iron)
    rod([-235,32.2,v],[-268,13,v],.34,tar)
    rod([-235,31,v],[-251,13,v],.26,iron)
    rod([-235,32.3,v],[-235,33.6,v],1,tar)
    bar(-235,34.13,v,1.12,1.18,1.1,0xff6931,0,2.34)
  }
  bar(-235,31.9,9.5,1.28,1.58,22.3,rust)
  for(const [v,colour] of [[4,0x723725],[15,0x965737]]){
    const h=19.22
    rod([-164,h,v],[-260,h,v],3.1,colour,16)
    const bend=Array.from({length:12},(_,i)=>{
      const a=i*Math.PI/22
      return [-260-10*Math.sin(a),h-10+10*Math.cos(a),v]
    })
    pipe(bend,3.1,colour)
    rod([-270,h-10,v],[-270,level-9,v],3.1,colour,16)
    for(const u of [-169,-175,-195,-217,-235,-251,-259]){
      rod([u-.83,h,v],[u+.83,h,v],3.72,tar,16)
      rod([u-.4,h,v],[u+.4,h,v],3.85,u===-259?brass:zinc,16)
    }
    for(let y=7;y>level;y-=14)rod([-270,y-.57,v],[-270,y+.57,v],3.62,iron,16)
    rod([-270,level-7,v],[-270,level+4,v],4.86,tar,16)
    for(const y of [level+2,level+4])rod([-270,y,v],[-270,y+.54,v],5.17,brass,16)
    bar(-267,11.82,v,5.1,.88,8.32,iron)
  }
  for(let i=0;i<26;i++)bar(-168-i*3.84,22.92,9.5,3.62,.46,4.54,i%4?iron:zinc)
  for(let i=0;i<=10;i++){
    const u=-167-i*9.6
    rod([u,21.3,11.86],[u,27.25,11.86],.22,zinc)
    if(i)rod([u,27.16,11.86],[u+9.6,27.16,11.86],.23,brass)
  }
  for(const u of [-190,-248]){
    rod([u,19.3,15],[u,25,15],.68,tar)
    add(new T.TorusGeometry(2.08,.24,6,18).rotateX(-Math.PI/2).translate(u,25,15),rust)
    for(let i=0;i<3;i++){
      const a=i*Math.PI/3,x=2*Math.cos(a),z=2*Math.sin(a)
      rod([u-x,25,15-z],[u+x,25,15+z],.12,brass)
    }
  }
  return kit.assemble()
}
