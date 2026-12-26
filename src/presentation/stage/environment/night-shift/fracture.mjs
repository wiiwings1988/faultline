import {seeded} from '../terrain/surface.ts'

// Tangential impacts at the two bent channels, settling under the hoist and
// a spalled edge below the split pressure line. The centre stays traversable.
const scars=[
  [-25,77,17,13,.49], [23,-78,12,21,-.48],
  [-16,-21,13,7,.67], [24,22,11,13,.22], [-53,-12,10,11,-.32],
  [9,60,8,14,-.55], [24,143,11,19,0], [-18,-148,15,12,.41],
]
export function damageAt(x,z) {
  let wear=0
  for(const [u,v,w,h,shear] of scars){
    const d=((x-u+(z-v)*shear)/w)**2+((z-v)/h)**2
    wear=Math.max(wear,1-d)
  }
  return wear
}

// Clip the dressed stone against bisectors of neighbouring fracture seeds.
// The result has mating edges even where three fragments meet.
function clip(poly,origin,other){
  const dx=other[0]-origin[0],dz=other[1]-origin[1]
  const mid=dx*(other[0]+origin[0])*.5+dz*(other[1]+origin[1])*.5
  const dist=p=>p[0]*dx+p[1]*dz-mid
  const out=[]
  let a=poly.at(-1)
  for(const b of poly){
    const p=dist(a),q=dist(b)
    if((p<=0)!==(q<=0)){
      const k=p/(p-q)
      out.push([a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k])
    }
    if(q<=0)out.push(b)
    a=b
  }
  return out
}

export function fracturedSlab(outline,centre,damage,emit,bed,survey,color) {
  const [cx,top,cz]=centre
  const random=seeded(Math.round(cx*14741+cz*24587))
  const count=2+Math.floor(damage*5)
  const sites=[]
  for(let k=0;k<count;k++){
    const p=outline[Math.floor((k+random())*outline.length/count)]
    const r=.25+.6*random()
    sites.push([cx+(p[0]-cx)*r,cz+(p[1]-cz)*r])
  }
  for(const seed of sites){
    let poly=outline
    for(const other of sites)if(seed!==other)poly=clip(poly,seed,other)
    if(poly.length<3)continue
    const x=poly.reduce((v,p)=>v+p[0],0)/poly.length
    const z=poly.reduce((v,p)=>v+p[1],0)/poly.length
    const h=top-bed(cx)
    const heave=(random()-.42)*.12
    const sx=(random()-.5)*.063,sz=(random()-.5)*.067
    const face=(u,v)=>[u,bed(u)+Math.min(.219,Math.max(.046,h+heave+sx*(u-x)+sz*(v-z))),v]
    const crown=face(x,z)
    const tint=color.clone().multiplyScalar(.65+random()*.69)
    function inset(p,gap) {
      const d=Math.max(.01,Math.hypot(p[0]-x,p[1]-z))
      const k=Math.min(.44,gap/d)
      return [p[0]+(x-p[0])*k,p[1]+(z-p[1])*k]
    }
    const upper=poly.map(p=>face(...inset(p,.18+.24*random())))
    const lower=poly.map(p=>{
      const [u,v]=inset(p,.065)
      return [u,bed(u)-.038,v]
    })
    for(let i=0;i<poly.length;i++){
      const j=(i+1)%poly.length
      survey.crack(poly[i],poly[j])
      emit(crown,upper[i],upper[j],tint,[1.1,.84,.84])
      emit(upper[i],lower[i],lower[j],tint,[1.18,.25,.25])
      emit(upper[i],lower[j],upper[j],tint,[1.18,.25,1.18])
      if(x < -37){
        const a=[lower[i][0],-2.75,lower[i][2]], b=[lower[j][0],-2.75,lower[j][2]]
        emit(lower[i],a,b,tint,[.27,.1,.1])
        emit(lower[i],b,lower[j],tint,[.27,.1,.27])
      }
    }
  }
}
