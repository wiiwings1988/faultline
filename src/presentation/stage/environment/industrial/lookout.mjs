import * as T from 'three'
import {steelBuilder} from '../night-shift/metalwork.mjs'

const black=0x202829, iron=0x465153, zinc=0x899490, brass=0xbd8e51
const rust=0x814426, red=0xad4828, yellow=0xc8913c, copper=0x9d5e3d
const tau=Math.PI*2

// The river wall is the three-bay face between (-166,38) and (-86,38).
// Set the lights behind the eight original horizontal blades and leave
// the winch bay unlit. No projected lights or new ground attachment.
function riverWall({bar,rod,pipe,add}) {
  const span=80/3
  for(let i=0;i<3;i++) {
    const x=-166+span*(i+.5)
    if(i<2) {
      for(let col=0;col<4;col++) {
        const dx=x+(col-1.5)*4.85
        const heat=(i===0?[.13,.39,.62,.27]:[.72,.89,.46,.05])[col]
        for(let row=0;row<7;row++) {
          const gain=heat*(.64+.058*row+.13*Math.cos(col*7.2+row*.81))
          bar(dx,10.15+1.2*row,40.12,4.48,.46,.16,0xffac64,0,gain)
        }
      }
      for(const j of [-1,0,1]) bar(x+j*4.85,13.81,40.52,.36,10.29,.45,iron)
    }
    bar(x,19.83,40.11,22.14,.36,2.22,iron)
    bar(x,19.68,41.23,22.22,.49,.25,i===1?rust:zinc)
    for(const side of [-1,1]) {
      const u=x+side*9.94
      rod([u,17.94,39.98],[u,19.55,41.14],.22,brass)
    }
  }
  // Two saddle clamps bear on the lower steel plinth. The hot line returns
  // through the casing below the first vent, alongside a geared handwheel.
  pipe([[-160.8,4.38,39.9],[-160.8,4.38,41.16],[-160.22,6.16,41.76],
    [-158,6.69,41.76],[-147.22,6.69,41.76],[-145.42,6.25,41.76],
    [-144.9,4.12,41.04],[-144.9,4.12,39.95]],.77,copper)
  for(const x of [-157.34,-148.91]) {
    bar(x,6.68,40.43,1.75,2.68,1.79,iron)
    rod([x-.54,6.69,41.76],[x+.54,6.69,41.76],1.04,black,10)
    rod([x-.16,6.69,41.76],[x+.16,6.69,41.76],1.09,zinc,10)
  }
  rod([-153,6.62,41.3],[-153,6.62,43.28],.56,brass,10)
  add(new T.TorusGeometry(2.2,.24,6,18).translate(-153,6.62,43.04),red)
  for(let i=0;i<5;i++) {
    const a=i*tau/5+.36
    rod([-153,6.62,42.91],[-153+2.17*Math.cos(a),6.62+2.17*Math.sin(a),43.04],.14,iron)
  }
  // Insulated line fixed to the outside of the middle bay, below the parapet.
  for(let i=0;i<2;i++) {
    const h=23.37+i*.74
    pipe([[-137.2,h,39.9],[-136.05,h,41.3],[-131,h-.81,41.3],
      [-122,h-.15,41.3],[-115.9,h,41.3],[-114.85,h,39.9]],.185,i?copper:black)
  }
  for(const x of [-135.86,-116.1]) bar(x,23.68,41.03,.73,2.42,1.66,zinc)
}

// Deck between the last two roof vessels. The raised bearing blocks sit
// clear of the existing return elbow at (-105,35,13) and the corner hatch.
function winch({bar,rod,pipe,add}) {
  const x=-104.7,z=31.55,h=33.2
  bar(x,27.17,z,14.9,1.41,10.39,black)
  bar(x,27.96,z,15.33,.41,10.72,zinc)
  bar(x,28.26,z,14.92,.27,10.38,iron)
  for(const s of [-1,1]) {
    const u=x+s*5.18
    bar(u,28.81,z,1.88,1.03,8.96,rust)
    for(const t of [-1,1]) {
      rod([u,29.05,z+t*3.53],[u,h,z],.59,zinc)
      bar(u,29.16,z+t*3.53,1.96,.42,1.13,brass)
    }
    rod([u-.7,h,z],[u+.7,h,z],1.36,iron,12)
    rod([x+s*3.85,h,z],[x+s*4.32,h,z],4.11,red,20)
    const wheel=x+s*4.36
    add(new T.TorusGeometry(3.74,.24,6,20).rotateY(Math.PI/2).translate(wheel,h,z),brass)
    for(let i=0;i<6;i++) {
      const a=i*tau/6
      rod([wheel,h,z],[wheel,h+3.73*Math.sin(a),z+3.73*Math.cos(a)],.17,iron)
    }
  }
  rod([x-6.36,h,z],[x+6.36,h,z],.84,zinc,12)
  rod([x-3.89,h,z],[x+3.89,h,z],2.76,black,20)
  for(let i=0;i<13;i++) {
    const g=new T.TorusGeometry(2.82,.28,5,18).rotateY(Math.PI/2)
    add(g.translate(x-3.51+i*.585,h,z),i%4?iron:zinc)
  }
  // A single length passes over the guide and down to the shutter cleat,
  // without hanging across the personnel hatch or passing through the sill.
  const guide=41.42
  for(const s of [-1,1]) {
    bar(x+s*1.32,27.47,38.34,.62,.94,6.97,iron)
    rod([x+s*1.32,24.68,40.12],[x+s*1.32,27.49,41.43],.32,rust)
  }
  rod([x-1.56,27.72,guide],[x+1.56,27.72,guide],.85,brass,12)
  pipe([[x,h+2.97,z],[x,35.92,32.8],[x,35.27,34.04],[x,28.7,41.09],
    [x,28.37,42.21],[x,27,42.46],[x,12.25,42.1],[x,9.29,41.82]],.23,black)
  bar(x,8.69,40.85,3.27,3.79,1.47,iron)
  bar(x,8.83,41.81,3.83,.65,.86,yellow)
  rod([x,8.69,41.63],[x,10.14,41.95],.43,zinc)
  // Half landing gives access to the outboard bearing without having
  // to climb over the rotating drum or cantilever off the parapet.
  bar(-95.18,34.36,31.09,5.88,.56,5.16,iron)
  for(const u of [-97.7,-92.64]) {
    for(const v of [28.87,33.22]) {
      rod([u,26.22,v],[u,37.45,v],.23,iron)
      bar(u,26.56,v,.98,.42,.94,rust)
    }
    rod([u,37.38,28.87],[u,37.38,33.22],.14,zinc)
  }
  rod([-97.7,37.38,28.87],[-92.64,37.38,28.87],.14,yellow)
  rod([-97.7,27.23,28.87],[-92.64,34.12,28.87],.22,zinc)
  for(let i=0;i<4;i++) {
    const y=27.83+i*2.58
    rod([-95.85,y,34.25],[-93.08,y,34.25],.166,brass)
  }
  for(const u of [-95.85,-93.08]) {
    rod([u,26.22,34.25],[u,37.37,34.25],.22,zinc)
    rod([u,34.36,34.25],[u,34.36,33.36],.21,iron)
  }
}

// Keep the intakes entirely open (x=-154.5..-117.5). The left service
// walk is cantilevered off the fan housing, well inside the foundation.
function fanWalk({bar,rod,pipe}) {
  for(const x of [-161,-111]) {
    bar(x,43.59,-29,2.7,.66,93.45,iron)
    bar(x,43.98,-29,1.78,.26,93.53,zinc)
    for(const z of [-73.4,-44,-14,15.4]) {
      bar(x,44.31,z,3.23,.55,2.01,rust)
      bar(x,44.63,z,3.25,.2,.42,brass)
    }
  }
  for(const z of [-44,-14]) {
    bar(-136,43.74,z,48.21,.85,1.28,black)
    bar(-136,44.24,z,48.31,.21,.57,zinc)
  }
  for(let i=0;i<=7;i++) {
    const z=14.5-10.6*i
    rod([-161,43.87,z],[-161,47.29,z],.21,iron)
    if(!i)continue
    rod([-161,47.2,z],[-161,47.2,z+10.6],.18,i%3?zinc:yellow)
    rod([-161,45.57,z],[-161,45.57,z+10.6],.11,iron)
  }
  // Ribbed feed conduit along the front edge of the plinth, under the fan.
  pipe([[-156,40.51,18.53],[-156,40.51,20.17],[-154.5,41,20.84],
    [-116.75,41,20.84],[-115.25,39.77,20.63],[-115.25,37.45,18.38]],.61,copper)
  for(const x of [-153,-141,-129,-117]) {
    bar(x,41,20.02,.96,1.72,1.53,black)
    rod([x-.25,41,20.84],[x+.25,41,20.84],.82,zinc)
  }
}

// A narrow triangulated river-level beacon breaks the otherwise flat skyline.
function mast({bar,rod,add}) {
  const x=-159.71,z=-69
  bar(x,44.41,z,6.5,1.16,9.57,black)
  bar(x,45.01,z,6.58,.38,9.66,rust)
  for(const s of [-1,1]) {
    for(const t of [-1,1]) {
      const p=[x+s*2.54,45,z+t*3.86]
      rod(p,[x+s*.93,60,z+t*1.2],.35,zinc)
      rod(p,[x-s*.93,60,z+t*1.2],.18,iron)
      bar(p[0],45.35,p[2],1.11,.55,1.15,brass)
    }
  }
  rod([x-1.96,52.33,z-2.6],[x-1.96,52.33,z+2.6],.22,iron)
  rod([x+1.96,52.33,z-2.6],[x+1.96,52.33,z+2.6],.22,iron)
  bar(x,60,z,4.67,.89,4.92,iron)
  rod([x,60.28,z],[x,62.52,z],1.23,black,12)
  add(new T.CylinderGeometry(.81,1.01,2.48,12).translate(x,63.46,z),0xff6326,2.31)
  rod([x,64.72,z],[x,65.17,z],1.47,zinc,12)
  rod([x,65,z],[x,68,z],.16,iron)
  for(const s of [-1,1]) {
    rod([x+s*1.16,62,z],[x+s*1.16,64.86,z],.115,brass)
    bar(x+s*2.1,43.8,-45.5,1.62,1.06,1.36,iron)
    rod([x+s*.98,59.63,z],[x+s*2.1,44.19,-45.5],.11,iron)
  }
}

export function buildLookout() {
  const kit=steelBuilder('river-lookout',0)
  riverWall(kit)
  winch(kit)
  fanWalk(kit)
  mast(kit)
  return kit.assemble()
}
