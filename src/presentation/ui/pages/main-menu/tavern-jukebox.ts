import type {TavernJukebox} from '../../../../application/contracts.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {printRecordLabel} from './tavern-record-art.ts'

const speaker = 'M2 9H6L12 4V20L6 15H2Z'
const waves = 'M15 8Q19 12 15 16 M18 5Q25 12 18 19'
const silent = 'M16 9L22 15 M22 9L16 15'

const control = (cmd:string,label:string,path:string) => `<button type="button" data-tavern="${cmd}" aria-label="${label}" title="${label}">
  <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="currentColor"><path d="${path}"/></svg>
</button>`

// Keep the turntable mounted while a record changes or finishes decoding.
export function recordPanel(player:TavernJukebox):string {
  const sleeves=Array.from(new Set(player.records.map(r=>r.sleeve)))
  return `<div class="tv-jukebox">
    <h2 id="tv-heading">酒馆点唱机</h2>
    ${control('close','返回酒馆','M6 4 12 10 18 4 20 6 14 12 20 18 18 20 12 14 6 20 4 18 10 12 4 6Z')}
    <div class="tv-juke-grid">
      <div class="tv-juke-deck">
        <div class="tv-turntable" aria-hidden="true">
          <div class="tv-vinyl"><i><canvas width="256" height="256"></canvas></i></div><div class="tv-tonearm"></div>
        </div>
        <div class="tv-juke-readout" role="status"><small></small><b></b></div>
        <div class="tv-playback">
          ${control('skip:prev','上一首','M5 5H8V19H5ZM19 5V19L9 12Z')}
          ${control('pause','暂停','M6 4H10V20H6ZM14 4H18V20H14Z')}
          ${control('skip:next','下一首','M16 5H19V19H16ZM5 5V19L15 12Z')}
          <div class="tv-volume">
            <button type="button" data-tavern="record-mute" aria-label="留声机静音" aria-pressed="false">
              <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
                <path d="${speaker}" fill="currentColor"/>
                <path d="${waves}" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>
              </svg>
            </button>
            <div class="tv-volume-pop">
              <div class="tv-volume-level">
                <span aria-hidden="true"></span>
                <input type="range" min="0" max="100" step="1" aria-label="留声机音量" data-record-volume>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="tv-crate">
        ${sleeves.length>1?`<div class="tv-sleeves" role="group" aria-label="唱片分类">${sleeves.map((name,i)=>
          `<button type="button" data-tavern="sleeve:${i}" aria-pressed="false">${esc(name)}</button>`).join('')}</div>`:''}
        <div class="tv-records">${player.records.map((r,i)=>`
        <button type="button" data-tavern="record:${esc(r.id)}" data-sleeve="${sleeves.indexOf(r.sleeve)}" aria-pressed="false">
          <span>${String(i+1).padStart(2,'0')}</span>
          <span><b>${esc(r.title)}</b><small>${esc(r.origin)}</small></span>
          <i aria-hidden="true"></i>
        </button>`).join('')}
        </div>
      </div>
    </div>
  </div>`
}

export function showSleeve(dialog:HTMLDialogElement,index:string){
  for(const tab of Array.from(dialog.querySelectorAll<HTMLButtonElement>('.tv-sleeves button')))
    tab.setAttribute('aria-pressed',String(tab.dataset.tavern==='sleeve:'+index))
  for(const button of Array.from(dialog.querySelectorAll<HTMLButtonElement>('.tv-records button')))
    button.hidden=button.dataset.sleeve!==index
}

function seatRecord(deck:HTMLElement,loaded:string,initial:string) {
  const table=deck.querySelector<HTMLElement>('.tv-turntable')!
  const disc=table.querySelector<HTMLElement>('.tv-vinyl:not([data-out])')!
  const previous=deck.dataset.loaded
  deck.dataset.loaded=loaded
  const print=(record:HTMLElement)=>printRecordLabel(record.querySelector('canvas')!,loaded||initial,256)
  if(!previous || !loaded || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    print(disc)
    return
  }

  // Keep the outgoing label at its actual angle. Replacing only the arm
  // and the incoming disc restarts the sequence even during rapid skips.
  const oldArm=table.querySelector<HTMLElement>('.tv-tonearm')!
  const arm=oldArm.cloneNode(false) as HTMLElement
  arm.style.setProperty('--arm-start',getComputedStyle(oldArm).transform)
  table.querySelector('[data-out]')?.remove()
  const next=disc.cloneNode(true) as HTMLElement
  // cloneNode copies the element, not its bitmap. Leave the outgoing
  // canvas untouched while the next label is printed inside the changer.
  print(next)
  disc.setAttribute('data-out','')
  disc.after(next)
  oldArm.replaceWith(arm)
  table.setAttribute('data-changing','')
  const settle=()=>{
    arm.removeEventListener('animationend',settle)
    arm.removeEventListener('animationcancel',settle)
    if(arm.parentElement!==table)return
    disc.remove()
    table.removeAttribute('data-changing')
  }
  arm.addEventListener('animationend',settle)
  arm.addEventListener('animationcancel',settle)
}

export function syncRecordPanel(dialog:HTMLDialogElement,player:TavernJukebox,muted:boolean) {
  const deck=dialog.querySelector<HTMLElement>('.tv-jukebox')
  if(!deck)return
  const id=player.recordId
  const pending=player.recordPending, paused=player.recordPaused
  const playing=player.recordPlaying
  const loaded=player.loadedRecordId ?? ''
  // Start the visual exchange only after decode, when the audio clock
  // has committed the next disc and scheduled its needle drop.
  if(deck.dataset.loaded!==loaded)seatRecord(deck,loaded,id)
  // Keep the live input mounted through room updates, song changes and
  // pointer drags. A volume-only change need not redraw the track list.
  const volume=String(player.recordVolume)
  if(deck.dataset.volume!==volume){
    deck.dataset.volume=volume
    const slider=deck.querySelector<HTMLInputElement>('[data-record-volume]')!
    if(slider.value!==volume)slider.value=volume
    slider.setAttribute('aria-valuetext',volume+'%')
    deck.style.setProperty('--record-volume',volume+'%')
    deck.querySelector('.tv-volume-level span')!.textContent=volume+'%'
  }
  const quiet=player.recordMuted
  const state=player.recordError || (pending?'正在加载':paused?'已暂停':muted?'游戏已静音':
    quiet?'留声机已静音':player.recordChanging?'正在换片':playing?'正在播放':'等待播放')
  if(deck.dataset.record===id && deck.dataset.status===state && deck.hasAttribute('data-pending')===pending &&
    deck.hasAttribute('data-spinning')===playing &&
    deck.hasAttribute('data-record-muted')===quiet)return
  const changed=deck.dataset.record!==id
  deck.dataset.record=id
  deck.dataset.status=state
  deck.toggleAttribute('data-spinning',playing)
  deck.toggleAttribute('data-pending',pending)
  deck.toggleAttribute('data-record-muted',quiet)
  const mute=deck.querySelector<HTMLButtonElement>('[data-tavern=record-mute]')!
  mute.setAttribute('aria-pressed',String(quiet))
  mute.title=quiet?'恢复留声机声音':'仅静音留声机'
  mute.querySelector('path:last-child')!.setAttribute('d',quiet?silent:waves)
  deck.querySelector('.tv-juke-readout small')!.textContent=state
  deck.querySelector('.tv-juke-readout b')!.textContent=player.records.find(r=>r.id===id)?.title ?? ''
  const pause=deck.querySelector<HTMLButtonElement>('[data-tavern=pause]')!
  pause.disabled=pending
  pause.title=paused?'继续播放':'暂停'
  pause.setAttribute('aria-label',pause.title)
  pause.querySelector('path')!.setAttribute('d',paused?'M6 3V21L20 12Z':'M6 4H10V20H6ZM14 4H18V20H14Z')
  for(const b of Array.from(deck.querySelectorAll<HTMLButtonElement>('.tv-records button'))){
    const selected=b.dataset.tavern==='record:'+id
    b.setAttribute('aria-pressed',String(selected))
    if(changed && selected)showSleeve(dialog,b.dataset.sleeve!)
  }
}
