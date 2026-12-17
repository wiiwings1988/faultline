import { Vector3 } from 'three'
import { TAU } from './foundry.mjs'

// Prismatic seams, with mineral-specific facets and inclusions inside the tip.
export function shard(shop,x,y,z,radius,height,dx,dz,twist) {
  const n = 6
  const section = (u,size) => Array.from({length:n},(_,i) => {
    const a = twist + i*TAU/n
    const r = radius*size*(i%2 ? .9 : 1.03)
    return new Vector3(x+dx*u+r*Math.cos(a),y+u*height,z+dz*u-r*Math.sin(a))
  })
  const base = section(0,.72), rim = section(.73,1)
  const point = new Vector3(x+dx*1.12,y+height,z+dz*1.12)
  const water = [0x249cf8,0x1ec7ff,0x37d4fa,0x1085cd,0x2f8ff0,0x1b71e2]
  const glare = [0x71f8ff,0xd0fcff,0x56d8fa,0x278ffe,0x58d7ff,0x41d3ff]
  for (let i=0;i<n;i++) {
    const j = (i+1)%n
    shop.face(water[i],[base[i],base[j],rim[j],rim[i]],1.4,.10)
    shop.face(glare[i],[rim[i],rim[j],point],1.25)
    if (i%3 === 1) shop.pipe('ice',rim[i],point,radius*.04,3,.08)
  }
  shop.face(0x164276,base.reverse())
}

// Broken stone shares a continuous footing with the prismatic vein.
function tailing(shop,x,z,size,a) {
  const corner = (i,level) => {
    const angle = a+i*TAU/5
    const r = size*(level ? .61 : 1)*(1+.23*Math.sin(i*7.52+a))
    return new Vector3(x+r*Math.cos(angle),level*(size*.81+Math.cos(i*9.6+a)),z-r*Math.sin(angle))
  }
  const base = Array.from({length:5},(_,i) => corner(i,0))
  const crest = Array.from({length:5},(_,i) => corner(i,1))
  for (let i=0;i<5;i++) {
    const j = (i+1)%5
    const face = i%2 ? 'iron' : 0x33526d
    shop.face(face,[base[i],base[j],crest[i]],1,.6)
    shop.face(face,[base[j],crest[j],crest[i]],.86)
    shop.face(0x526076,[crest[i],crest[j],new Vector3(x,size,z)])
  }
  shop.face('rubber',base.reverse())
}

export function ore(add) {
  add('blue seam',shop => {
    shop.drum('rubber',0,0,0,29,4,25,9)
    for (let i=0;i<15;i++) {
      const a = i*TAU/15, size = 3+2.4*Math.cos(i*7.51)
      tailing(shop,25*Math.cos(a),24*Math.sin(a),4+size,a)
    }
    shard(shop,0,3,-3,9.5,45,1,-5,.14)
    for (let i=0;i<7;i++) {
      const a = .45+i*TAU/7, x = Math.cos(a), z = Math.sin(a)
      const h = [25,19,28,35,23,32,30][i]
      shard(shop,12*x,2,11*z,7.4,h,9*x,10*z,a*.41)
    }
    for (let i=0;i<13;i++) {
      const a = i*TAU/13, x = Math.cos(a), z = Math.sin(a)
      shard(shop,20*x,3,20*z,4+i%2,9+i%5*2,6*x,6*z,i)
    }
  })
}
