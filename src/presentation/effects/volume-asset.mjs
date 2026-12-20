import * as T from 'three'

// One immutable flow texture per battlefield, shared by smoke, flames and bursts.
const clamp=T.MathUtils.clamp

// Stamp once at load, not per flame or frame. Rounded heads point along +Z,
// tapering tails trail behind. Wrap all three axes, including brush tips.
function paintField(bytes,n,random){
  const wrap=n-1, s=n/64
  for(let mark=0;mark<144;mark++){
    const fine=mark>=96
    const x=random()*n, y=random()*n, z=Math.floor(random()*n)
    const depth=Math.floor((fine ? 12+random()*26 : 10+random()*23)*s)
    const width=(fine ? .85+random()*1.65 : 1.65+random()*4.1)*s
    const bend=(random()-.5)*5*s, pressure=(fine ? .72 : .6)+.38*random()
    for(let k=0;k<depth;k++){
      const t=k/depth
      const dz=(t-.74)/(t<.74 ? .74 : .26)
      const radius=width*Math.sqrt(Math.max(0,1-dz*dz))
      const cx=x+bend*(t-.5)
      for(let j=Math.ceil(y-radius);j<=y+radius;j++)for(let i=Math.ceil(cx-radius);i<=cx+radius;i++){
        const d=((i-cx)**2+(j-y)**2)/Math.max(.001,radius*radius)
        if(d>=1)continue
        const index=4*((i&wrap)+n*((j&wrap)+n*((z+k)&wrap)))+3
        bytes[index]=Math.max(bytes[index],255*pressure*(1-d))
      }
    }
  }
}

function noiseVolume(){
  const n=128, cells=n**3
  const bytes=new Uint8Array(cells*4), lattice=new Float32Array(cells)
  let h=763193
  const random=()=>((h=Math.imul(h,1664525)+1013904223|0)>>>0)/4294967296
  const mix=(a,b,w)=>a+(b-a)*w
  for(let c=0;c<3;++c){
    const acc=new Float32Array(cells)
    let amp=1, weight=0
    for(let m=4; m<=n; m*=2){
      for(let i=0;i<m**3;++i)lattice[i]=random()-.5
      const stride=n/m, wrap=m-1
      const ease=v=>v*v*(3-2*v)
      for(let z=0;z<n;++z){
        const z0=Math.floor(z/stride), z1=(z0+1)&wrap, fz=ease(z/stride-z0)
        for(let y=0;y<n;++y){
          const y0=Math.floor(y/stride), y1=(y0+1)&wrap, fy=ease(y/stride-y0)
          const b0=m*(y0+m*z0), b1=m*(y1+m*z0), b2=m*(y0+m*z1), b3=m*(y1+m*z1)
          for(let x=0;x<n;++x){
            const x0=Math.floor(x/stride),x1=(x0+1)&wrap,fx=ease(x/stride-x0)
            const f0=mix(lattice[b0+x0],lattice[b0+x1],fx),f1=mix(lattice[b1+x0],lattice[b1+x1],fx)
            const f2=mix(lattice[b2+x0],lattice[b2+x1],fx),f3=mix(lattice[b3+x0],lattice[b3+x1],fx)
            acc[x+n*(y+n*z)]+=amp*mix(mix(f0,f1,fy),mix(f2,f3,fy),fz)
          }
        }
      }
      amp*=.52
      weight+=amp
    }
    for(let i=0;i<cells;++i)bytes[(i<<2)+c]=clamp(127.5+acc[i]*212/(weight+.35),0,255)
  }
  paintField(bytes,n,random)
  const field=new T.Data3DTexture(bytes,n,n,n)
  field.wrapS=field.wrapT=field.wrapR=T.RepeatWrapping
  field.minFilter=field.magFilter=T.LinearFilter
  field.needsUpdate=true
  return field
}
export class VolumeAsset {
  box = new T.BoxGeometry()
  field = noiseVolume()
  dispose() {
    this.box.dispose()
    this.field.dispose()
  }
}
