const {floor}=Math
const mix=(a,b,t)=>a+(b-a)*t
function lump(seed,x,y){
 let n=Math.imul(0x45d9f3b,x*17527+y*7151+seed*127)|0
 n=Math.imul(n^n>>>15,0x45d9f3b);return ((n^n>>>16)>>>0)/4294967295
}
function wave(seed,x,y=1){
 const a=floor(x),b=floor(y);let u=x-a,v=y-b
 u=u*u*(3-2*u);v=v*v*(3-2*v)
 return mix(mix(lump(seed,a,b),lump(seed,a+1,b),u),mix(lump(seed,a,b+1),lump(seed,a+1,b+1),u),v)
}
function lip(x){return 194+wave(1,x/68)*26+wave(7,x/20)*14+wave(11,x/5)*7}
function wall(x){return -236-wave(3,x/70)*36-wave(2,x/17)*11}

export {wave,lip,wall}
