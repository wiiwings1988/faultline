// Offline tangent slopes of a thin, continuous film with a few thicker beads.
// Texture coordinates follow the animated portrait, never the screen.
import {writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createCanvas} from '@napi-rs/canvas'

const n=1024, size=n*n, mask=n-1
const height=new Float32Array(size)
const beads=new Float32Array(size)
let seed=48291493
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const index=(x,y)=>(y&mask)*n+(x&mask)
const blend=(a,b,k)=>a+(b-a)*k
const curve=t=>t*t*(3-2*t)

// A low swell and much smaller irregularities in the liquid-air interface.
for(const [width,amplitude] of [[64,.84],[16,.49],[8,.22],[4,.11]]){
  const pitch=n/width,grid=Float32Array.from({length:pitch*pitch},rand)
  const read=(x,y)=>grid[(y%pitch)*pitch+x%pitch]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=Math.floor(x/width),j=Math.floor(y/width),k=curve(x/width-i)
    const a=blend(read(i,j),read(i+1,j),k),b=blend(read(i,j+1),read(i+1,j+1),k)
    height[index(x,y)]+=amplitude*(blend(a,b,curve(y/width-j))-.5)
  }
}
for(let i=0;i<2100;i++){
  const x=rand()*n,y=rand()*n,r=1.2+rand()**3*3.5
  const length=r*(1+.83*rand()),tilt=rand()-.5
  const bulge=r*(.19+.36*rand())
  for(let v=Math.floor(y-length);v<=y+length;v++)for(let u=Math.floor(x-r*2);u<=x+2*r;u++){
    const dy=(v-y)/length,dx=(u-x)/r+tilt*dy
    const d=dx*dx+dy*dy
    if(d>=1)continue
    const j=index(u,v),dome=(1-d)**1.32
    beads[j]=Math.max(beads[j],dome)
    height[j]+=bulge*dome
  }
}
const c=createCanvas(n,n),g=c.getContext('2d'),out=g.createImageData(n,n)
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=index(x,y),p=4*i
  const dx=(height[index(x-1,y)]-height[index(x+1,y)])*.5
  const dy=(height[index(x,y-1)]-height[index(x,y+1)])*.5
  // Match GLTFLoader's derivative tangent convention for this non-tangent rig.
  out.data[p]=128+Math.round(194*dx)
  out.data[p+1]=128+Math.round(194*dy)
  out.data[p+2]=101+Math.round(92*height[i]+132*beads[i])
  out.data[p+3]=255
}
g.putImageData(out,0,0)
const data=execFileSync('cwebp',['-quiet','-z','9','-exact','-o','-','--','-'],{
  input:c.toBuffer('image/png'),maxBuffer:4*1024*1024
})
await writeFile(new URL('../../../assets/ui/campaign-optics/hydra-film.webp',import.meta.url),data)
console.log('Hydra film',data.length,'bytes')
