// The same door-local points drive the nails and the scores. The four
// slots run from little finger to index, followed by the opposing thumb.
import * as T from 'three'

const {clamp,smoothstep,lerp}=T.MathUtils

export function clawScars(contacts,high){
  const strokes=high?[
    [.72,1.53,.137],[1.53,1.64,.169],[2.08,1.21,.154],[2.36,.53,.142],[1.89,-.86,.19],
  ]:[
    [.79,1.28,.139],[1.58,1.54,.157],[2.24,1.04,.169],[2.61,.48,.14],[1.51,-.94,.181],
  ]
  const tracks=strokes.map(([dx,dy,r],i)=>{
    const {x,y}=contacts[i]
    const thumb=i===4
    const len=Math.hypot(dx,dy)
    return {x,y,r,len,tx:dx/len,ty:dy/len,bow:thumb?-.12:.07+i*.014}
  })
  // Each scored section has a recessed floor, a bright shoulder where the
  // paint was stripped, and a lip of displaced steel. Feather the far tip.
  function relief(x,y){
    let height=0,shine=0,wear=0
    for(const s of tracks){
      const u=x-s.x,v=y-s.y
      const along=u*s.tx+v*s.ty
      if(along<-.29||along>s.len+.05)continue
      const t=clamp(along/s.len,0,1)
      const across=v*s.tx-u*s.ty-s.bow*4*t*(1-t)
      if(Math.abs(across)>.32)continue
      const taper=1-smoothstep(t,.52,1)
      const chatter=.06*Math.sin(t*34+x*9)+.035*Math.sin(67*t)
      const d=Math.hypot(across,along-t*s.len)/(s.r*(.31+.69*taper+chatter))
      const floor=(1-smoothstep(d,.14,.72))*taper
      const lip=(1-smoothstep(Math.abs(d-.87),.07,.59))*taper
      wear=Math.max(wear,floor)
      height=Math.max(height,lip*(.081+.053*(1-t)+.36*chatter))
      shine=Math.max(shine,lip*(across>0?9:4.6))
    }
    return [height-.12*wear,shine-.94*wear]
  }
  return relief
}

// Only subdivide the contact area. Bilinear sampling keeps the border on the
// existing folded facets. Recesses stop short of the back of the sheet.
export function scorePanel(steel,scars,a,b,c,d,shade,columns,rows,fade){
  const stride=columns+1
  for(let j=0;j<=rows;j++){
    const v=j/rows
    for(let i=0;i<=columns;i++){
      const u=i/columns
      const sample=k=>lerp(lerp(a[k],b[k],u),lerp(d[k],c[k],u),v)
      const x=sample(0),y=sample(1),z=sample(2)
      const [depth,exposure]=scars(x,y)
      const strength=fade(u,v)
      const n=steel.vertex([x,y,z+depth*strength],shade*(1+exposure*strength))
      if(i&&j)steel.join(n-stride-1,n-stride,n,n-1)
    }
  }
}
