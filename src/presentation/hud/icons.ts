import worker from '../../../assets/hud/19/icons/worker.png'
import striker from '../../../assets/hud/19/icons/striker.png'
import ranger from '../../../assets/hud/19/icons/ranger.png'
import firebat from '../../../assets/units/firebat/07/portrait.png'
import marine from '../../../assets/units/marine/08/portrait.png'
import push from '../../../assets/units/firebat/07/push.png'
import move from '../../../assets/hud/19/icons/move.png'
import stop from '../../../assets/hud/19/icons/stop.png'
import advance from '../../../assets/hud/19/icons/advance.png'
import hold from '../../../assets/hud/19/icons/hold.png'
import army from '../../../assets/hud/19/icons/army.png'
import center from '../../../assets/hud/19/icons/center.png'
import captain from '../../../assets/hud/19/icons/captain.png'
import cancel from '../../../assets/hud/19/icons/cancel.png'
import rally from '../../../assets/hud/19/icons/rally.png'
import harvest from '../../../assets/hud/19/icons/harvest.png'

// Labels and input are owned by the surrounding HUD control.
const images: Record<string,string> = {
  worker, striker, ranger, firebat, marine, push,
  move, stop, advance, hold, army, center, captain, cancel, clear:cancel, rally, harvest
}

export function icon(id:string):string {
  return Object.hasOwn(images,id) ? '<img class="tile-art" alt="" src="' + images[id] + '">' : ''
}
