import {lump, smooth, wave} from './terrain/surface.ts'

// A Warcraft artwork sample covers four 16-unit survey cells. Retain the
// discrete brush in red for texelFetch. Green/blue describe the same smooth
// world-space boundary displacement for the shader and the vegetation.
const channel=(seed,x,z)=>{
  // Broad brush lobes follow a shared world field and have smaller chips
  // at their edges. Keep enough order that neighbouring W3E paint vertices
  // do not swap sides repeatedly across one narrow path.
  const a=wave(seed,(x+.21*z)/9,(z-.21*x)/8)-.5
  const b=wave(seed+11,(x+.41*z)/3.8,(z-.41*x)/3.1)-.5
  const c=wave(seed+37,x/1.8,z/1.8)-.5
  return Math.max(0,Math.min(255,Math.round(127.5+4*(a*36+b*17+c*5))))
}
export function brushPixels(layout,slots) {
  if(layout.brushPixels)return layout.brushPixels
  const stride=layout.width*4
  const rgba=new Uint8Array(slots.length*4)
  for(let i=0;i<slots.length;i++){
    const x=i%stride,z=Math.floor(i/stride)
    rgba[4*i]=layout.native?.ids[i]??slots[i]
    rgba[4*i+1]=channel(3509,x,z)
    rgba[4*i+2]=channel(659,x,z)
    rgba[4*i+3]=layout.native?.cliffs?.[i]??255
  }
  layout.brushPixels=rgba
  return rgba
}

const mix=(a,b,t)=>a+(b-a)*t
// Sample a continuous cover probability instead of admitting whole rectangles
// of grass blades. The random draw is position-based, fixed across reloads.
export function brushCover(layout,slots,bits){
  const data=brushPixels(layout,slots),w=layout.width*4,h=layout.height*4
  const index=(x,z)=>Math.max(0,Math.min(h-1,z))*w+Math.max(0,Math.min(w-1,x))
  const native=layout.native
  const category=(x,z)=>native ? native.cover[index(3*x,3*z)] : bits[slots[index(4*x+2,4*z+2)]]??0
  return (x,z)=>{
    if(x<0||z<0||x>=w*16||z>=h*16)return 0
    const u=x/16-.5,v=z/16-.5,i=Math.floor(u),j=Math.floor(v)
    const a=4*index(i,j),b=4*index(i+1,j),c=4*index(i,j+1),d=4*index(i+1,j+1)
    const shift=k=>(mix(mix(data[a+k],data[b+k],u-i),mix(data[c+k],data[d+k],u-i),v-j)-127.5)*.25
    const q=native?(x+shift(1))/48:(x+shift(1))/64-.5
    const r=native?(z+shift(2))/48:(z+shift(2))/64-.5
    const l=Math.floor(q),t=Math.floor(r)
    const fx=smooth(0,1,q-l),fz=smooth(0,1,r-t)
    // Fine gaps in the cover collect into patches while the authored
    // category distribution still comes from the same brush lattice.
    const roll=.84*lump(7109,Math.floor(x*2),Math.floor(z*2))+.16*wave(7131,x/19,z/21)
    if(roll<(1-fx)*(1-fz))return category(l,t)
    if(roll<1-fz)return category(l+1,t)
    if(roll<1-fz+fz*(1-fx))return category(l,t+1)
    return category(l+1,t+1)
  }
}

