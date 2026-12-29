// PLACEHOLDER_WC3. Keep the authored grip, crystal, hair and cape tracks.
import * as T from 'three'
import {segments} from './pad.mjs'
import {tideSphere} from './haven-orb.mjs'
import {frostCrown} from './haven-frost.mjs'
const {PI,sin,cos}=Math

// Narrow engraved facets sit just above the dark marble. Broken markings
// let the player follow the turntable rather than an independent spinner.
function sigil(rotor) {
  const gold=new T.MeshStandardMaterial({color:0xd4af64,metalness:.84,roughness:.34})
  const rune=new T.MeshStandardMaterial({color:0xbbecff,emissive:0x3abadf,roughness:.32})
  segments(rotor,gold,[4.88,.015],[4.96,.015],12,.96)
  segments(rotor,rune,[5.08,.018],[5.15,.018],12,.84)
  segments(rotor,gold,[6.25,.015],[6.32,.015],12,.96)
  segments(rotor,gold,[6.34,.014],[6.49,.014],96,.28,.017)
  const positions=[]
  function mark(a,r,b,s,w) {
    const x=r*sin(a),z=r*cos(a),u=s*sin(b),v=s*cos(b)
    const d=w/Math.hypot(u-x,v-z),dx=(v-z)*d,dz=(x-u)*d
    positions.push(x-dx,.023,z-dz,u-dx,.023,v-dz,x+dx,.023,z+dz,
      x+dx,.023,z+dz,u-dx,.023,v-dz,u+dx,.023,v+dz)
  }
  for(let i=0;i<24;i++){
    const a=i*PI/12
    if(i%4===0) mark(a,4.84,a+2*PI/3,4.84,.036)
    if(i%2===0) {
      for (const side of [-1,1]) {
        mark(a,5.33,a+side*.055,5.75,.044)
        mark(a+side*.055,5.75,a,6.1,.044)
      }
    } else {
      const d=i%4===1?.064:-.064
      mark(a,5.35,a,6.09,.038)
      mark(a-d,5.93,a,5.67,.039)
      mark(a,5.67,a+d,6.0,.039)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.computeVertexNormals()
  const etching=new T.Mesh(g,rune)
  etching.receiveShadow=true
  rotor.add(etching)
  return rune
}

function softSpot() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=96
  const ctx=canvas.getContext('2d')
  const gradient=ctx.createRadialGradient(48,48,0,48,48,48)
  for(const [r,c] of [[0,'#fff'],[.13,'#ffffffb5'],[.38,'#ffffff44'],[1,'#ffffff00']]){
    gradient.addColorStop(r,c)
  }
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,96,96)
  return new T.CanvasTexture(canvas)
}

export function enchantStaff(scene,rig,pad) {
  const runes=sigil(pad.rotor)
  const spot=softSpot()
  const orb=tideSphere(scene,rig,spot)
  const frost=frostCrown(scene,rig,spot)
  return (t,casting)=>{
    runes.emissiveIntensity=.41+.19*casting.open+.1*sin(t*1.71)
    orb(t,casting)
    frost(t,casting)
  }
}
