import type {MultiplayerStateSnapshot,RoomSetupSeat,SyncMode} from '../../../../application/contracts.ts'
import type {MatchRules} from '../../../../domain/shared.ts'
import type {UIMultiplayerService, UISharedState} from '../../types.ts'
import {resolveMapRef} from '../multiplayer/helpers.ts'

// Opening the network page must never create a second room/queue entry. Only
// send after the server has had a chance to restore a prior session on hello.
export function requestOnlineStart(
  mp: UIMultiplayerService, state: Readonly<UISharedState>,
  teamSize: 1|2|3|4, rules: MatchRules|undefined, signal: AbortSignal,
  setup:{seats:readonly RoomSetupSeat[];recruit:boolean;name?:string;password?:string;syncMode?:SyncMode},
): Promise<void> {
  const player = {teamSize, race: state.playerRace, rosterMode: state.rosterMode}
  const map=resolveMapRef(state.selectedMap,state.localMap)
  const initial = mp.getState()
  if (signal.aborted) return Promise.reject(signal.reason)
  if (initial.transport !== 'server') {
    return Promise.reject(new Error('当前为直连模式，请先在联机大厅退出直连。'))
  }
  // A disconnect retains the last room/queue snapshot. Never treat this
  // cached state as acknowledgement or silently replace the old session.
  if (initial.room || initial.matchmaking.ticket || initial.matchmaking.proposal) {
    if (initial.status==='connected') return Promise.resolve()
    return Promise.reject(new Error('原房间或匹配状态尚未恢复，请到联机大厅检查连接。'))
  }
  if (map.starts<2 || map.starts>8 || map.starts!==setup.seats.length+1) {
    return Promise.reject(new Error('地图和席位数量不一致，请重新选图。'))
  }
  return new Promise((resolve,reject)=>{
    let ready = initial.status === 'connected'
    let sent = false
    let settled = false
    let unsubscribe = () => {}
    const cancel = () => finish(signal.reason)
    const timeout = window.setTimeout(()=>finish(new Error(sent
      ? '服务器尚未确认，请到联机大厅查看房间或匹配进度。'
      : '连接超时，请在联机大厅检查服务器地址后重试。')),12000)
    function finish(error?: unknown) {
      if(settled)return
      settled = true
      window.clearTimeout(timeout)
      signal.removeEventListener('abort',cancel)
      unsubscribe()
      if(error)reject(error)
      else resolve()
    }
    function update(snapshot:MultiplayerStateSnapshot) {
      if(settled)return
      if(snapshot.status !== 'connected'){
        if(snapshot.error || sent) finish(new Error((snapshot.error || '连接已断开')+'，请到联机大厅检查连接。'))
        return
      }
      if(snapshot.transport!=='server'){
        finish(new Error('联机方式已切换，请到联机大厅确认当前房间。'))
        return
      }
      if(snapshot.room || snapshot.matchmaking.ticket || snapshot.matchmaking.proposal){
        finish()
        return
      }
      if(sent){
        if(snapshot.error)finish(new Error(snapshot.error))
        return
      }
      try {
        if(!ready){
          // Welcome is followed by restored room_state or room_list/mm_state.
          ready=true
          mp.refreshRooms()
          return
        }
        sent=true
        if(!snapshot.supportsPreparation || (!snapshot.supportsQuickMatch &&
           (setup.recruit||setup.seats.some(seat=>seat.fixedCpu)))){
          finish(new Error('请连接支持真人匹配的新版房间服。你仍然可以与电脑对战。'))
          return
        }
        mp.createRoom({...player, map, syncLocalLayout:map.mapId==='local',rules,
          scenario:'sc2',fillCpu:false,syncMode:setup.syncMode??'state',
          name:setup.name,password:setup.password,mapBased:true,setupSeats:setup.seats,isPrivate:!setup.recruit})
      } catch(error) {finish(error)}
    }
    signal.addEventListener('abort',cancel,{once:true})
    unsubscribe=mp.subscribe(update)
    try{
      if(ready) update(initial)
      else if(initial.status!=='connecting') mp.connect()
    }catch(error){finish(error)}
  })
}
