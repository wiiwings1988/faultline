// PLACEHOLDER_WC3. World-space rendering of texture-only Reforged missiles.
// UV orientation comes from the original page. Motion and fade use the game
// clock, so projectile paths remain stable across frame rates and pauses.
import {Color,Vector3} from 'three'
const forward=new Vector3(),tip=new Vector3(),rear=new Vector3(),sample=new Vector3()
const white=new Color(0xffffff),shadow=new Color(0x261033)
const tau=Math.PI*2

export function projectileLayer(layer,actor,origin,rotation){
  const {role,style,batch,color,diameter}=layer
  const {motion,age,life,scale,seed}=actor
  if(batch.full)return
  const impact=age-life
  const width=diameter*scale
  const shaft=style==='shaft'||style==='frost'
  if(role==='wake'||role==='smoke'){
    const dark=role==='smoke'
    const dt=dark?.024:.016
    const decay=style==='breath'?.23:dark?.17:.13
    for(let i=Math.floor(Math.min(life,age)/dt);i>=0 && !batch.full;i--){
      const born=i*dt,u=(age-born)/decay
      if(u>=1)break
      motion.read(born)
      const frame=Math.floor(u*(layer.rows*layer.cols-1))
      const d=width*(dark?.45+.45*u:style==='breath'?1.35-.55*u:.85-.42*u)
      const gain=dark?.64:.53
      batch.sprite(layer,frame,origin,d,d,seed+i*2.4,dark && style==='shadow'?shadow:color,gain*(1-u)**2)
    }
    return
  }
  motion.read(age)
  if(role==='impact'){
    if(impact<0 || impact>=.24)return
    const u=impact/.24,d=width*(style==='shaft'?.62:1.9)*(.35+.65*Math.sqrt(u))
    batch.sprite(layer,0,origin,d,d,0,color,(1-u)**2)
    return
  }
  if(impact>=0)return
  tip.copy(origin)
  forward.set(0,0,1).applyQuaternion(rotation)
  if(shaft){
    // The top of MoonPriestWeapon is the fletching. Its steel tip
    // occupies the bottom of the image. Preserve the 1:2 aspect ratio.
    if(role==='body'){
      rear.copy(tip).addScaledVector(forward,-width)
      batch.tail(layer,0,rear,tip,width*.5,white,1)
    }else{
      const frost=style==='frost'
      rear.copy(tip).addScaledVector(forward,-width*(frost?1.28:.45))
      batch.tail(layer,0,rear,tip,width*(frost?.34:.18),color,frost?.72:.32)
    }
    return
  }
  if(role==='light'){
    if(style==='web'||style==='blade')return
    const d=width*(style==='shadow'?.66:1.16)
    batch.sprite(layer,0,tip,d,d,0,color,.79)
    if(style!=='breath'&&style!=='water'){
      motion.read(Math.max(0,age-.042))
      if(tip.distanceToSquared(origin)>1)batch.tail(layer,0,tip,origin,width*.44,color,.74)
    }
    return
  }
  const tiles=layer.cols*layer.rows
  const frame=Math.floor(age*(tiles===64?48:14))%tiles
  if(style==='web'){
    const d=width*(.72+.28*Math.min(1,age*6))
    batch.sprite(layer,frame,tip,d,d,0,white,.96)
  }else if(style==='blade'){
    batch.sprite(layer,0,tip,width,width,age*19,white,1)
  }else{
    const rock=layer.imageColor
    const d=style==='breath'||style==='void' ? width*(.92+.08*Math.sin(age*27)):width
    batch.sprite(layer,frame,tip,d,d,age*5,rock?white:color,rock?1:.97)
    if(style==='void'||style==='spirit'||style==='lightning'){
      for(let i=0;i<3;i++){
        const a=tau*i/3+age*9+seed
        sample.copy(tip)
        sample.x+=Math.cos(a)*width*.27
        sample.y+=Math.sin(a)*width*.28
        sample.z+=Math.sin(a)*width*.17
        batch.sprite(layer,frame,sample,width*.37,width*.37,-a,color,.76)
      }
    }
  }
}
