import {
  DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter,
  MeshStandardMaterial, RGBAFormat, RGFormat, SRGBColorSpace
} from 'three'

// One continuous cut of cloth. U runs from the right edge to the left,
// V from the clasp to the hem. Distances used by the binding are millimetres.
const W=384,H=768,TAU=2*Math.PI
const fract=x=>x-Math.floor(x)
const fade=x=>x*x*(3-2*x)
const byte=x=>Math.max(0,Math.min(255,Math.round(x)))
const ridge=(d,r)=>d<r?fade(1-d/r):0

function fibre(x,y){
  let h=Math.imul(x,0x45d9f3b)^Math.imul(y,0x27d4eb2d)
  h=Math.imul(h^(h>>>16),0x7feb352d)
  return ((h^(h>>>15))>>>0)/2147483648-1
}

function dye(x,y){
  const i=Math.floor(x),j=Math.floor(y),a=fade(x-i),b=fade(y-j)
  const top=fibre(i,j)*(1-a)+fibre(i+1,j)*a
  const lower=fibre(i,j+1)*(1-a)+fibre(i+1,j+1)*a
  return top+(lower-top)*b
}

// Slight stagger between the two rows; both continue around the lower edge.
function stitch(d,along){
  const outer=ridge(Math.abs(d-3.1),1.35)
  const inner=ridge(Math.abs(d-9.2),1.25)
  return outer*ridge(Math.abs(fract(along/6.4)-.5),.46)
       + inner*ridge(Math.abs(fract(along/6.4+.33)-.5),.46)
}

function weave(){
  const paint=new Uint8Array(W*H*4)
  const surface=new Uint8Array(W*H*2)
  for(let j=0;j<H;j++){
    const t=(j+.5)/H,y=700*t,width=215+280*t
    const collar=ridge(y,68)
    for(let i=0;i<W;i++){
      const u=(i+.5)/W,x=350*u
      const side=Math.min(u,1-u)*width
      const end=Math.min(y,700-y)
      const border=Math.min(side,end)
      const tape=ridge(Math.max(0,border-10.5),2.2)
      const seam=ridge(Math.abs(border-12),1.8)
      const thread=stitch(border,side<end?y:u*width)
      const wear=ridge(border,3.6)*(.63+.37*dye(x*.14,y*.11))

      // Warp and weft stay in material space when the panel fans out.
      // Reverse the twill on alternating bands without a hard colour seam.
      const cloud=dye(x/64,y/88)
      const fleck=dye(x/9.1,y/17.3)
      const warp=x+1.3*cloud+.28*fleck
      const weft=y+.95*dye(x/23,y/56)
      const vee=Math.abs(fract(warp/37)-.5)*37
      const twill=Math.cos(TAU*(weft+.91*vee)/6.6)
      const strand=Math.cos(TAU*warp/3.6)*Math.cos(TAU*weft/4.6)
      const lint=fibre(i,j)
      const cloth=(twill*(.72+.24*fleck)+.37*strand+.24*lint)*(1-.76*tape)
      const value=5.5*cloud+3.6*fleck+8.5*cloth-7*collar-6*tape-11*seam+24*thread
      const n=j*W+i
      paint[n*4]=byte(78+value+22*wear)
      paint[n*4+1]=byte(82+value+19*wear)
      paint[n*4+2]=byte(91+value+13*wear)
      paint[n*4+3]=255
      // Three's standard bump and roughness slots read R and G respectively.
      surface[n*2]=byte(117+53*cloth+18*tape-50*seam+79*thread+10*wear)
      surface[n*2+1]=byte(232+5*fleck-8*cloth-13*tape-10*thread+8*wear)
    }
  }
  return {paint,surface}
}

function map(pixels,format,name){
  const image=new DataTexture(pixels,W,H,format)
  image.name='Ghost 01A · '+name
  image.magFilter=LinearFilter
  image.minFilter=LinearMipmapLinearFilter
  image.generateMipmaps=true
  image.anisotropy=4
  if(format===RGBAFormat)image.colorSpace=SRGBColorSpace
  image.needsUpdate=true
  return image
}

// Share immutable source data across a squad. Each factory call has its own
// texture handles so preview switching and casualty cleanup stay independent.
let fabric
export function createGhostFabric(){
  if(!fabric){
    const {paint,surface}=weave()
    fabric={albedo:map(paint,RGBAFormat,'twill'),detail:map(surface,RGFormat,'relief')}
  }
  const detail=fabric.detail.clone()
  return new MeshStandardMaterial({
    name:'Ghost 01A · woven mantle',vertexColors:true,
    map:fabric.albedo.clone(),bumpMap:detail,bumpScale:.0012,
    roughness:1,roughnessMap:detail,metalness:.012,envMapIntensity:.72,
    side:DoubleSide,shadowSide:DoubleSide,transparent:false,depthWrite:true
  })
}

// Remains disposes its temporary clone; only the live material owns the maps.
export function disposeGhostFabric(material){
  material.map.dispose()
  material.bumpMap.dispose()
  material.dispose()
}
