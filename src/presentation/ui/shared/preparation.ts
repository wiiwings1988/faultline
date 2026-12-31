import {tavernMapPreview,type RoomSetupSeat,type SyncMode,type TavernDraft} from '../../../application/contracts.ts'
import type {MatchRules} from '../../../domain/shared.ts'
import {getCatalogMapById} from '../../maps/map-library.ts'
import type {UIPageContext, UIServices} from '../types.ts'

// A table can outlive either page. Sharing a projection never creates a room.
type Desk = {
  slot:number
  map?:string
  region?:object
  room?:string
  draft?:TavernDraft
  // Only the in-memory draft retains settings across a visit back to the hall.
  preferences?:{name?:string;password?:string;syncMode?:SyncMode}
}
const desks = new WeakMap<UIServices, Desk>()
export const currentDesk = (services:UIServices) => desks.get(services)

export function updateDeskLineup(ctx:UIPageContext,rules:MatchRules|undefined,seats:readonly RoomSetupSeat[]) {
  if (ctx.services.multiplayer?.getState().room) return prepareDesk(ctx)
  const {selectedMap,localMap,playerRace}=ctx.state
  const scripted=selectedMap==='local' && localMap?.region.crosscraft?.mode==='ugc_scripted'
  const title=selectedMap==='local' ? localMap?.name?.split(/[\\/]/).pop() : getCatalogMapById(selectedMap)?.title
  const draft:TavernDraft={
    title:title??'', rules, race:playerRace,
    ...(scripted?{scripted:true}:{}),
    seats:scripted?[]:seats.map(({team,role,race,fixedCpu})=>({team,role,race,...(fixedCpu?{fixedCpu:true}:{})})),
  }
  prepareDesk(ctx,undefined,undefined,draft)
}

export function prepareDesk(ctx:UIPageContext, slot?:number, avatar?:string, draft?:TavernDraft) {
  const {services,state}=ctx
  const mp=services.multiplayer
  const st=mp?.getState()
  const room=st?.room
  if (room && !room.mapBased || st?.matchmaking.ticket || st?.matchmaking.proposal) return
  const hall=mp?.tavern
  const old=desks.get(services)
  const previousRoom=old?.room
  const desk:Desk=old ?? {slot:slot??-1}
  const map=room?.map.mapId??state.selectedMap
  const region=map==='local'?state.localMap?.region:undefined
  const unchanged=old && old.map===map && old.region===region && old.room===room?.code
  if (unchanged && (slot===undefined||slot===old.slot) &&
      (!draft || JSON.stringify(old.draft)===JSON.stringify(draft))) return
  Object.assign(desk,{map,region,room:room?.code,slot:slot??desk.slot,draft:draft??(unchanged?old.draft:undefined)})
  desks.set(services,desk)
  if (!hall || !st) return
  if (!old && !hall.snapshot().state && hall.snapshot().status!=='connecting') {
    let saved=''
    try {saved=localStorage.getItem('wc-sc.tavern.avatar')??''} catch { /* file mode */ }
    hall.send({action:'enter',name:st.playerName,avatar:avatar||saved||'marine'})
  }
  if(room) {
    delete desk.preferences
    if(previousRoom!==room.code)hall.send({action:'roam',active:false})
  }else {
    hall.send({action:'prepare',slot:desk.slot,mapId:map,preview:tavernMapPreview(region),draft:desk.draft})
  }
}

export function releaseDesk(services:UIServices, leave=false) {
  if (!desks.delete(services)) return
  services.multiplayer?.tavern?.send(leave?{action:'leave'}:{action:'end_prepare'})
}
