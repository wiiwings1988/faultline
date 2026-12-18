// Build both team palettes once, so opening
// the showcase from file:// never requires readback from a tainted canvas.
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'

const root=new URL('../../../../../',import.meta.url)
const size=400, half=size*3
const atlas=createCanvas(2*half,2*half)
const ctx=atlas.getContext('2d')
ctx.imageSmoothingQuality='high'

for(const [row,name] of ['Comms','Turn'].entries()){
  const image=await loadImage(new URL('docs/units/marine/Marine-08-'+name+'.png',root))
  const sw=image.width/3,sh=image.height/3
  // The outer edge of each full-bleed artwork cell is discarded.
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
    ctx.drawImage(image,i*sw+4,j*sh+4,sw-8,sh-8,i*size,row*half+j*size,size,size)
  }
}

// Select only the cool light on the visor and comm set. Preserve the neutral
// highlights, skin, suit enamel, microphone and the orange gun reflection.
const red=ctx.getImageData(0,0,half,half*2),data=red.data
for(let i=0;i<data.length;i+=4){
  const r=data[i],g=data[i+1],b=data[i+2]
  const w=Math.min(1,(b-r-6)/22,(b-g+3)/14)
  if(w<=0)continue
  data[i]=r+(b-r)*w
  data[i+1]=g+(.38*(r-g))*w
  data[i+2]=b+(r+.045*(b-r)-b)*w
}
ctx.putImageData(red,half,0)
const out=atlas.encodeSync('webp',91)
await writeFile(new URL('assets/units/marine/08/comms.webp',root),out)
console.log('comms.webp · 2 palettes · 18 cels per palette ·',out.length,'bytes')

// The live display occupies 95 CSS pixels. Ship a smaller atlas for it and
// leave the 400-pixel originals out of the match's offline module graph.
const hud=createCanvas(960,960)
const small=hud.getContext('2d')
small.imageSmoothingQuality='high'
small.drawImage(atlas,0,0,960,960)
const reel=hud.encodeSync('webp',90)
await writeFile(new URL('assets/units/marine/08/comms-hud.webp',root),reel)
console.log('comms-hud.webp · 160 px per cel ·',reel.length,'bytes')
