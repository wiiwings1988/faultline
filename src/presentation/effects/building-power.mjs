import {HZ} from '../../domain/shared.ts'

export const hidden=e=>e.hp<=0||e.hidden||e.started===false||(e.build??1)<1||e.cloaked||e.burrowed||e.garrisonId!=null

export class BuildingPower {
  power=new WeakMap()
  reset(){this.power=new WeakMap()}
  // Sample visible, fully constructed snapshots even when no draw intervenes.
  // Entering vision, an online correction or the end of a warp is not a
  // power-restoration transition.
  sync(actors,frame){
    const tick=frame.tick
    for(const e of frame.entities){
      if(e.powered===undefined)continue
      const a=actors.get(e.id)
      if(!a)continue
      if(hidden(e)||e.morphTarget){this.power.delete(a);continue}
      let state=this.power.get(a)
      if(!state){state={tick,kind:e.kind,on:e.powered,start:-Infinity};this.power.set(a,state)}
      if(tick<state.tick||tick>state.tick+1||state.kind!==e.kind||e.powered===false)state.start=-Infinity
      else if(tick===state.tick+1&&!state.on&&e.powered)state.start=tick
      state.on=e.powered
      state.tick=tick
      state.kind=e.kind
    }
  }

  pulse(actor,time){
    const state=this.power.get(actor)
    if(!state)return 0
    const age=time-state.start/HZ
    return age>=0&&age<.3 ? Math.sin(Math.PI*age/.3) : 0
  }
}
