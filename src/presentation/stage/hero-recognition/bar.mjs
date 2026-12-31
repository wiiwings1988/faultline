import {healthColor} from '../../health.ts'

// Draw inside the same reserved rectangle as the normal unit bars. Keep the
// three resources separate and read their values from the player's snapshot.
export function paintHeroBar(g,m){
  const {e,w,h,life,shieldFrac,rank,badge,recognition}=m
  const {style,tier}=recognition
  const unit=badge/tier.badge
  const gold='#ffdf97',shadow='#101723',cx=-badge*.48,cy=h*.5
  const accent=m.hostile?'#ff5238':style.color
  function polygon(points,fill,stroke,thickness=1){
    g.beginPath()
    for(let i=0;i<points.length;i+=2){
      if(i===0)g.moveTo(points[i],points[i+1])
      else g.lineTo(points[i],points[i+1])
    }
    g.closePath()
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.lineWidth=thickness*unit;g.strokeStyle=stroke;g.stroke()}
  }
  function gradient(y1,y2,colors){
    const grad=g.createLinearGradient(0,y1,0,y2)
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c))
    return grad
  }
  g.save()
  g.translate(m.x,m.y)
  g.lineJoin='round'
  const hp=Math.round(tier.health*unit),thin=Math.max(1,Math.round(unit*2))
  const mana=e.maxEnergy>0,shield=e.maxShields>0
  const plateH=hp+(mana?thin+unit:0)+(shield?thin+unit:0)+4*unit
  const top=(h-plateH)/2,btm=top+plateH,bevel=3*unit
  const metal=gradient(top,btm,['#fff7d2','#d5a359','#68432c','#c69149'])
  const rail=[-unit,top,w-bevel,top,w,top+bevel,w,btm-bevel,w-bevel,btm,-unit,btm]
  g.shadowColor='#03070de0'
  g.shadowBlur=3*unit
  g.shadowOffsetY=unit
  polygon(rail,shadow,shadow,3)
  g.shadowBlur=g.shadowOffsetY=0
  polygon(rail,null,metal,1+.27*tier.trim)
  // Keep the red hostility marks even in a same-faction mirror match.
  if(m.hostile){
    polygon([w-6*unit,top,w,cy,w-6*unit,btm,w+unit,btm,w+4*unit,cy,w+unit,top],accent,shadow,1)
  }
  const left=3*unit,total=Math.round(w-7*unit)
  let y=Math.round(top+2*unit)
  function fill(frac,height,color,bg){
    g.fillStyle=bg
    g.fillRect(left,y,total,height)
    if(frac>0){
      const n=Math.max(1,Math.round(total*Math.min(1,frac)))
      g.fillStyle=color
      g.fillRect(left,y,n,height)
      g.fillStyle='#f7fff764'
      g.fillRect(left,y,n,Math.max(1,Math.round(unit)))
      if(height===hp){
        g.fillStyle='#07190452'
        g.fillRect(left,y+height-unit,n,unit)
      }
    }
    y+=height+unit
  }
  if(shield)fill(shieldFrac,thin,'#39cfff','#13354e')
  const healthY=y
  fill(life,hp,healthColor(life),'#2b3436')
  if(mana)fill((e.energy??0)/e.maxEnergy,thin,'#b17aef','#392957')
  g.fillStyle='#07140f9c'
  for(let i=1;i<5;i++)g.fillRect(Math.round(left+i*total/5),healthY,unit,hp)
  // A faction-coloured inlay meets the gold bevel without recolouring HP.
  polygon([w-6*unit,cy,w-2*unit,cy-3*unit,w,cy,w-2*unit,cy+3*unit],style.light,shadow,.8)
  const r=badge*.5
  const shape=k=>[cx,cy-k*r,cx+k*r*.86,cy-k*r*.55,cx+k*r*.86,cy+k*r*.49,
    cx,cy+k*r,cx-k*r*.86,cy+k*r*.49,cx-k*r*.86,cy-k*r*.55]
  polygon(shape(1),metal,shadow,1.4)
  polygon(shape(.83),gradient(cy-r,cy+r,m.hostile?['#792217','#300e11','#1a0a10']:['#344154','#0a1624','#161821']),accent,m.hostile?1.6:.85)
  if(tier.trim>1){
    polygon([cx-3*unit,cy-.88*r,cx,cy-1.14*r,cx+3*unit,cy-.88*r,cx,cy-.67*r],style.light,'#685130',.7)
  }
  g.textAlign='center'
  g.textBaseline='middle'
  g.font='800 '+Math.round(badge*(rank>9?.46:.56))+'px system-ui,sans-serif'
  g.fillStyle=gold
  g.fillText(String(rank),cx,cy+.3*unit)
  g.restore()
}
