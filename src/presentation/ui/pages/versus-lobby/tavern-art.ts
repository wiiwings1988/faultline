// The desk uses the Terran key set loaded by LobbySkin. Keep the settings gear.
import gear from '../../../../../assets/ui/versus/07/gear.webp'
import {raceCrests} from '../../shared/race-crests.ts'
import type {RaceId} from '../../types.ts'

export function applyTavernArt(root: HTMLElement) {
  root.style.setProperty('--desk-gear', 'url("'+gear+'")')
}

export function factionSeal(race: RaceId): HTMLElement {
  const seal=document.createElement('span')
  seal.className='vs-seal'
  seal.dataset.race=race
  seal.setAttribute('aria-hidden','true')
  const image=document.createElement('img')
  image.src=raceCrests[race]
  image.alt=''
  image.draggable=false
  seal.append(image)
  return seal
}
