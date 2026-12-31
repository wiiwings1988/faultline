// PLACEHOLDER_WC3. Ambt.Specialart is HealTarget. The well has a separate
// caster emitter. Only this recipient follows the visible beneficiary.
import {hash,point} from './brush.mjs'
import {battlePages} from './sheets.mjs'
import {moonCurve} from '../../models/wc3/moon-well-particles.mjs'

const health=0xffeb8e, mana=0x74c9ff

function glowAt(keys,t) {
  for(let i=1;i<keys.length;i++) {
    const a=keys[i-1],b=keys[i]
    if(t<=b[0])return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0])
  }
  return 0
}

export function moonWellReplenish(b,s,p,center,t,f) {
  const hp=s.replenishLife>0,mp=s.replenishMana>0
  if(!hp && !mp)return
  const art=battlePages.moonWellHeal
  const tone=hp ? (mp?0xcaf6ff:health) : mana
  if(!art || !b.ready){
    b.glow(center,18,tone,Math.max(0,1-t/.9)*f)
    return
  }
  const glow=glowAt(art.glow,t)*f
  if(glow>0)b.sprite('healSimple',center,46,54,0,tone,glow)
  const q=s.moonSpark ??= point(0,0,0)
  // Emitter windows, particle lifetimes and rise speeds use the original
  // PRE2 keys. Tint denotes which resource the simulation actually restored.
  for(let i=0;i<art.layers.length;i++) {
    const layer=art.layers[i]
    for(let j=0;j<layer.born.length;j+=s.reduced?3:1){
      const age=t-layer.born[j]
      if(age<0)break
      if(age>=layer.life)continue
      const u=age/layer.life,seed=s.seed+53*i+7*j
      const angle=6.283185*hash(seed)+u*1.4
      const radius=layer.width*(.28+.44*hash(seed+1))+age*layer.speed*Math.sin(layer.spread*hash(seed+2))
      const rise=i===2 ? center.y+Math.sin(angle*3)*10 : p.y+3+i*6
      q.set(p.x+radius*Math.cos(angle),rise+age*layer.speed,p.z+radius*Math.sin(angle))
      const alpha=moonCurve(layer.alpha,layer.split,u)*f
      const size=moonCurve(layer.size,layer.split,u)*2.5
      const color=hp && mp ? (j%2 ? mana : health) : tone
      b.sprite(i===1?'healSimple':'healFlare',q,size,size,0,color,alpha,angle)
    }
  }
}
