import * as T from 'three'

// Keep the original GLB group names, including teal. Only the emitter
// shares a material with the status lights, so distinguish it by mount.
export const teamChannels=['team','teal','medDark']
export function paintKey(material,node){
  return material==='aqua'&&node==='Elbow_L_aqua'?'emitter':material
}
export function medicPaint(team=0,spell=false){
  const tint=new T.Color(team===1?0xf13819:0x1c60ec)
  const accent=new T.Color(team===1?0x851f13:0x15367a)
  const standby=[new T.Color(0x84a1a5),new T.Color(.03,.051,.06)]
  return {
    team:[tint,tint.clone().multiplyScalar(.18)],
    teal:[tint,tint.clone().multiplyScalar(.12)],
    medDark:[accent,tint.clone().multiplyScalar(.12)],
    light:[new T.Color(0xffefce),new T.Color(0xffdda0)],
    aqua:standby,
    vial:spell?[new T.Color(0x28dc98),new T.Color(0x13bb61)]:standby,
    emitter:spell?[new T.Color(0x4cf8d1),new T.Color(0x20efbe)]:standby
  }
}
