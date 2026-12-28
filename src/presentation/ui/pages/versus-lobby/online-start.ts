import type {MultiplayerStateSnapshot} from '../../../../application/contracts.ts'
import type {MatchRules} from '../../../../domain/shared.ts'
import type {UIMultiplayerService, UISharedState} from '../../types.ts'
import {resolveMapRef} from '../multiplayer/helpers.ts'

// Opening the network page must never create a second room/queue entry. Only
// send after the server has had a chance to restore a prior session on hello.
export function requestOnlineStart(
  mp: UIMultiplayerService, mode: 'room'|'match', state: Readonly<UISharedState>,
  teamSize: 1|2|3|4, rules: MatchRules|undefined, signal: AbortSignal,
): Promise<void> {
  const player = {teamSize, race: state.playerRace, rosterMode: state.rosterMode}
  const map = mode === 'room' ? resolveMapRef(state.selectedMap, state.localMap) : undefined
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
  if (map && map.starts < teamSize*2) {
    return Promise.reject(new Error('请在地图库选择至少 '+teamSize*2+' 个出生点的地图。'))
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
        if(map){
          mp.createRoom({...player, map, syncLocalLayout:map.mapId==='local',
            rules, scenario:'sc2', fillCpu:false, syncMode:'state'})
        }else{
          // The queue assigns its own battlefield and does not accept a rule override.
          mp.joinMatchmaking({...player, fillCpuOnTimeout:true, timeoutSec:20})
        }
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
