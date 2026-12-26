import * as T from 'three'
import {vec2} from 'three/tsl'

// One survey of the entire 448-unit road, at six samples per local unit.
// R/G store slopes, B stores grit and fissure shading, A stores pooled
// water depth. Both the paving shader and the stage mirror sample this map.
const pitch=6, left=-72, end=224, width=144*pitch, height=end*2*pitch
const sat=v=>Math.min(1,Math.max(0,v))
export const bedAt=(tex,p)=>tex.sample(p.add(vec2(-left,end)).div(vec2(144,end*2))).level(0)

export function surveyBed() {
  const size=width*height
  const bed=new Float32Array(size), fissures=new Uint8Array(size), laid=new Uint8Array(size)
  let seed=58119
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  function score(x,z,u,v,weight,span) {
    const count=Math.ceil(Math.hypot(u-x,v-z)*1.5)
    for (let i=0; i<=count; i++) {
      const a=i/Math.max(count,1), cx=x+(u-x)*a, cz=z+(v-z)*a
      for(let j=Math.floor(cz)-1;j<=cz+1;j++)for(let k=Math.floor(cx)-1;k<=cx+1;k++){
        if(k<0||k>=width||j<0||j>=height)continue
        const f=sat(1-Math.hypot(k-cx,j-cz)/span)*weight
        const idx=j*width+k
        fissures[idx]=Math.max(fissures[idx],f*255)
      }
    }
  }

  // Cut one irregular vein, sometimes forked, across an individual slab.
  function stone(x0,x1,z0,z1,lift) {
    const l=(x0-left)*pitch, r=(x1-left)*pitch, t=(z0+end)*pitch, b=(z1+end)*pitch
    const chip=.4+random()*1.7
    for(let j=Math.floor(t);j<b;j++)for(let i=Math.floor(l);i<r;i++){
      const idx=j*width+i
      const side=Math.min(i-l,r-i), toe=Math.min(j-t,b-j)
      const bevel=Math.min(side,toe,(side+toe-2)*.71)
      const edge=sat((bevel+random()*chip-.35)/3.65)
      const crown=1-((2*i-l-r)/(r-l))**2
      laid[idx]=1
      bed[idx]=lift*.74+.025*crown*edge-.10*(1-edge)**2
      fissures[idx]=(1-edge)*148
    }
    if(random()<.47){
      let x=l+(r-l)*(.24+random()*.5), z=t
      const slope=(random()-.5)*.67
      for(let n=0;n<10&&z<b;n++){
        const u=x+(random()-.5)*7+slope*4,v=Math.min(b,z+random()*5+2.5)
        if(u<=l||u>=r)break
        score(x,z,u,v,.7+random()*.3,1.65)
        if(random()<.19)score(x,z,Math.max(l,Math.min(r,x+(random()-.5)*19)),Math.min(b,z+7),.68,1.2)
        x=u;z=v
      }
    }
  }

  // World-scale settlement, aggregate and erosion. Generate each octave
  // from an independent lattice rather than wrapping a small source patch.
  function field(dx,dz) {
    const cols=Math.ceil(width/dx)+1, rows=Math.ceil(height/dz)+1
    const data=Float32Array.from({length:cols*rows},()=>random()-.5)
    return (x,z)=>{
      const a=x/dx,b=z/dz,i=a|0,j=b|0, index=j*cols+i
      let f=a-i,g=b-j
      f=f*f*(3-2*f); g=g*g*(3-2*g)
      const m=data[index]*(1-f)+data[index+1]*f
      const n=data[index+cols]*(1-f)+data[index+cols+1]*f
      return m+(n-m)*g
    }
  }
  function bake(){
    // Two scored tracks of the skidding load cradle. Break into shorter
    // abrasions on individual slabs before they meet the failed grate.
    for(const rail of [-1,1]){
      for(let j=0;j<104;j++){
        const path=n=>{
          const f=n/104
          const x=2-35*f*f+rail*(4.2-2.8*f)
          const z=21+65*f-8*f*f+rail*(.5+3.9*f)
          return [(x-left)*pitch,(z+end)*pitch]
        }
        const gain=.24+.24*Math.sin(j*.48+rail)**2+.24*j/104
        score(...path(j),...path(j+1),gain,1.9)
      }
    }
    const macro=field(83,139), mids=field(37,29), grain=field(8,6), grit=field(2.6,2.3)
    const bytes=new Uint8Array(size*4)
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      const k=j*width+i, x=i/pitch+left,z=j/pitch-end
      const coarse=macro(i,j), medium=mids(i,j), fine=grain(i,j), tiny=grit(i,j)
      const cut=fissures[k]/255
      const rut=Math.max(0,1-Math.abs(Math.abs(x+.9*medium)-13.2)/4)
      const sill=Math.max(0,1-Math.abs(x+39)/5)*Math.max(0,1-Math.abs(z+12)/27)
      const dip=Math.max(0,1-((x-1)/15)**2-((z-11)/25)**2)
      const eroded=coarse*.177+medium*.091+fine*.041+tiny*.016
      const h=bed[k]+eroded-(1-laid[k])*.014-cut*.054-rut*.039-sill*.072-dip*.068
      bytes[k*4+3]=Math.round(255*sat(.54-h*3.55))
      bed[k]=h+fine*.029+tiny*.026+(random()-.5)*.012
      const mineral=.68+medium*.28+fine*.48+tiny*.43+(random()-.5)*.15
      bytes[k*4+2]=Math.round(255*sat(mineral*(1-cut*.84)))
    }
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      const k=j*width+i
      const gx=bed[k-(i>0?1:0)]-bed[k+(i<width-1?1:0)]
      const gz=bed[k-(j>0?width:0)]-bed[k+(j<height-1?width:0)]
      bytes[k*4]=Math.round(255*sat(.5+gx*3.2))
      bytes[k*4+1]=Math.round(255*sat(.5+gz*3.2))
    }
    const map=new T.DataTexture(bytes,width,height,T.RGBAFormat)
    map.name='night-shift.road-bed'
    map.minFilter=map.magFilter=T.LinearFilter
    map.needsUpdate=true
    return map
  }
  function crack([x,z],[u,v]){
    score((x-left)*pitch,(z+end)*pitch,(u-left)*pitch,(v+end)*pitch,.98,1.96)
  }
  return {stone,bake,crack}
}
