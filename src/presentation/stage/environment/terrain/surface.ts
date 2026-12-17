/** Deterministic world-unit surface functions migrated from the Weather-02
 * basalt shelf. The playable rectangle remains the authoritative Y=0 plane. */
export function saturate(value:number):number {return Math.max(0,Math.min(1,value))}
export function smooth(a:number,b:number,value:number):number {
  const q=saturate((value-a)/(b-a));return q*q*(3-2*q)
}
export function lump(seed:number,x:number,y:number):number {
  let n=Math.imul(0x45d9f3b,x*17527+y*7151+seed*127)|0
  n=Math.imul(n^n>>>15,0x45d9f3b);return ((n^n>>>16)>>>0)/4294967295
}
export function wave(seed:number,x:number,y=1):number {
  const a=Math.floor(x),b=Math.floor(y),u=smooth(0,1,x-a),v=smooth(0,1,y-b)
  const mix=(p:number,q:number,t:number)=>p+(q-p)*t
  return mix(mix(lump(seed,a,b),lump(seed,a+1,b),u),mix(lump(seed,a,b+1),lump(seed,a+1,b+1),u),v)
}
export function seeded(seed:number):()=>number {
  let state=seed>>>0
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
}
export function boundaryHeight(x:number,z:number,width:number,height:number):number {
  if(x>=0&&x<=width&&z>=0&&z<=height)return 0
  const outside=Math.max(-x,x-width,-z,z-height),edge=12+wave(11,x/49,z/57)*34,
    d=Math.max(0,outside-edge),n=wave(12,x/95,z/72),b=wave(69,x/40,z/41),c=wave(6,x/13,z/19)
  if(z<0&&x> -260&&x<width+260){
    return smooth(0,38,d)*(7+28*n+22*b+18*c+Math.min(d*.72,240)*(.6+b))
  }
  return -smooth(0,28,d)*(8+Math.min(d,140)*(.67+n*.42)+11*b+13*c)
}
export function snowBase(x:number,z:number):number {
  const noise=wave(28,x/38,z/31),wrinkle=wave(7,x/18,(z+x*.23)/7),field=wave(332,x/86,z/67)
  return 2.1+noise*1.8+.66*wrinkle+.55*field+.28*Math.sin(x*.029+z*.084+field*6+noise*2.3)
}
