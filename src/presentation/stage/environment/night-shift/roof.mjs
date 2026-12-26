import * as T from 'three'
import {steelBuilder} from './metalwork.mjs'

const tar = 0x202629, iron = 0x50595b, edge = 0x98a19d, zinc = 0x758283
const rust = 0x89462d, red = 0xad5735, brass = 0xc09459, ochre = 0xc28a3c
const tau = 2*Math.PI

// The corner plinth stops short of the valve cap at (-78.81,31.3,15.06).
// Its circular seat straddles the old deck edge without leaving the hull.
function stack({add,rod}) {
  const x = -77.3, z = 19.4
  const radial = (a,h,r) => [x+Math.cos(a)*r,h,z+Math.sin(a)*r]
  function shell(outline,color,energy=0) {
    const g = new T.LatheGeometry(outline.map(([r,h])=>new T.Vector2(r,h)),32)
    add(g.translate(x,0,z),color,energy)
  }
  function band(h,r,w,color) {
    shell([[r-.38,h],[r-.07,h],[r,h+.07],[r,h+w-.07],[r-.07,h+w],[r-.38,h+w]],color)
  }
  shell([[4.05,26.24],[4.05,27.08],[3.85,27.31],[3.45,28.03],
    [3.4,32.3],[3.02,33.5],[2.9,52.6],[2.8,56.8],[2.4,57.5],[2.4,51]],iron)
  shell([[3.44,28.42],[3.44,32.22],[3.1,33.3],[3.03,36.55]],rust)
  shell([[3.01,39.1],[2.96,41.8]],ochre)
  shell([[2.97,48.1],[2.95,51.7]],red)
  for (const [h,r] of [[27.86,3.65],[32.1,3.62],[36.37,3.31],[38.85,3.25],[41.61,3.24],
    [47.84,3.2],[51.5,3.18],[55.3,3.11]]) {
    band(h,r,.52,tar)
    band(h+.28,r+.06,.17,zinc)
  }
  // Open, rolled lip with recessed hot refractory, leaving a real bore.
  shell([[2.78,55.95],[3.51,56.42],[3.55,57.86],[3.35,58.2],[2.42,58.2],
    [2.32,58],[2.32,54.91]],tar)
  band(57.32,3.75,.47,rust)
  shell([[3.39,58.17],[3.29,58.25],[2.65,58.25],[2.55,58.18]],edge)
  shell([[2.3,55.46],[2.3,54.3]],0xff6a28,1.32)
  rod([x,50.6,z],[x,51.15,z],2.55,tar,28)
  for (let i=0; i<12; i++) {
    const a = tau*i/12
    rod(radial(a,26.98,3.8),radial(a,27.42,3.8),.17,edge,6)
    rod(radial(a,56.17,3.03),radial(a,57.4,3.52),.105,zinc)
    if (i%3===1) rod(radial(a,33.34,3.03),radial(a,41.68,2.96),.13,edge)
  }
  // A braced service ring, with a gap in the handrail for the fixed ladder.
  shell([[2.9,42.52],[6.05,42.52],[6.21,42.66],[6.21,43.05],[6.12,43.17],[2.9,43.17]],iron)
  band(42.79,6.32,.23,ochre)
  const angle = i => .19+(tau-.38)*i/12
  for (let i=0;i<=12;i++) {
    const a = angle(i)
    rod(radial(a,43,6.05),radial(a,46.36,6.05),.13,zinc)
    rod(radial(a,43.1,3.11),radial(a,43.1,6.15),.13,edge)
    if (!(i%2)) rod(radial(a,39.25,2.94),radial(a,42.66,5.82),.23,rust)
    if (!i) continue
    for (const h of [44.63,46.28])
      rod(radial(angle(i-1),h,6.05),radial(a,h,6.05),.105,h>45 ? brass : zinc)
  }
  for (const s of [-1,1]) {
    const v = z+s*1.13
    rod([x+6.48,25.8,v],[x+6.48,46.33,v],.15,iron)
    rod([x+6.48,46.23,v],[x+5.93,46.23,v],.145,brass)
  }
  for (let i=0;i<12;i++) {
    const h = 27.7+i*1.39
    rod([x+6.48,h,z-1.16],[x+6.48,h,z+1.16],.116,i%4 ? zinc : ochre)
  }
}

// Lift the gallery clear of the two original return pipes (crown at 31.23).
// Leave the red tank, the three fan grilles and the existing cables exposed.
function gallery({bar,rod,pipe}) {
  const a = -74.18, b = -67.56, mid = (a+b)/2
  for (const x of [a,b]) {
    bar(x,32.22,-14,.56,.94,45.6,iron)
    bar(x,32.67,-14,.82,.18,45.6,zinc)
  }
  for (const z of [-36.25,-25,-3,8.25]) {
    for (const x of [-75.78,-67.64]) {
      bar(x,26.6,z,1.58,.59,1.64,tar)
      bar(x,29.66,z,.61,5.83,.75,iron)
      bar(x,30.27,z,.72,.36,.86,red)
    }
    bar(-71.58,31.92,z,9.36,.61,.77,tar)
  }
  for (let i=0;i<58;i++) bar(mid,32.84,-36.22+i*.78,6.79,.17,.56,i%7 ? iron : zinc)
  // Lamp slots beneath a crimped, single-pitch metal canopy.
  for (const z of [-25,-16.6,-8.2]) {
    for (const x of [a,b]) bar(x,35.81,z,.41,x===a?7.24:6.23,.47,zinc)
    bar(mid,38.69,z,7.46,.46,.59,iron,-.16)
    rod([b,36.88,z],[b-2.16,38.88,z],.16,brass)
  }
  for (let i=0;i<8;i++) {
    const z = -23.95+i*2.1
    bar(a,35.62,z,.34,5.87,2.08,tar)
    for (let j=0;j<3;j++) {
      bar(a+.19,34.88+j*.82,z,.13,.59,1.76,0xffa95e,0,.38+.15*Math.sin(i+j))
    }
  }
  bar(mid,39.17,-16.6,8.44,.35,18.49,rust,-.16)
  for (let i=0;i<=13;i++) bar(mid,39.44,-25.7+i*1.4,8.48,.24,.18,zinc,-.16)
  bar(-66.72,38.47,-16.6,.52,.69,18.56,iron)
  for (let i=0;i<=8;i++) {
    const z = -36.6+i*5.65
    rod([b,32.66,z],[b,36.18,z],.12,zinc)
    if (i) for (const h of [34.21,36.12]) rod([b,h,z-5.65],[b,h,z],.12,h>35 ? brass : iron)
  }
  pipe([[-66.63,38.53,-8],[-66.63,37.81,-8],[-66.81,36.9,-7.86],
    [-66.81,28.2,-7.86],[-67.04,27.6,-7.86],[-68.45,27.43,-7.86],[-68.45,25.89,-7.86]],.27,rust)
  for (const h of [29.21,33.18,37.12])
    rod([-66.81,h,-7.86],[-66.81,h+.3,-7.86],.39,edge)
}

export function buildRoof() {
  const kit = steelBuilder('roof',26)
  stack(kit)
  gallery(kit)
  return kit.assemble()
}
