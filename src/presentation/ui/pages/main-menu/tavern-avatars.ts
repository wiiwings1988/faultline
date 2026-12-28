// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. The seven free appearances only
// select a tavern rig. Match seats and the player's army are independent.
import {tavernReaver, wc3Icons, wc3ModelPacks, wc3TavernPortraits} from '../../../models/wc3/assets.ts'
import marine from '../../../../../assets/placeholder-sc2/hud-portraits/stills/marine.webp'
import highTemplar from '../../../../../assets/placeholder-sc2/hud-portraits/stills/hightemplar.webp'
import zealot from '../../../../../assets/placeholder-sc2/hud-portraits/stills/zealot.webp'
import zergling from '../../../../../assets/placeholder-sc2/hud-portraits/stills/zergling.webp'

export type TavernAvatar = {
  id:string
  model:string
  title:string
  race:string
  art:string
}

const warcraft = (id:string,title:string,race:string):TavernAvatar =>
  ({id,model:id,title,race,art:wc3Icons[id]})
const available = (a:TavernAvatar) => !!a.art && !!wc3ModelPacks['wc3_'+a.id]
const templar:TavernAvatar={id:'high_templar',model:'high_templar',title:'高阶圣堂武士',race:'星灵',art:highTemplar}
export const avatars:TavernAvatar[] = [
  ...[
    warcraft('hrif','矮人火枪手','魔兽人族'),
    warcraft('opeo','苦工','兽族'),
    warcraft('ugho','食尸鬼','亡灵'),
    warcraft('esen','女猎手','暗夜精灵'),
  ].filter(available),
  {id:'marine',model:'Marine',title:'陆战队员',race:'星际人族',art:marine},
  {id:'zergling',model:'zergling',title:'跳虫',race:'异虫',art:zergling},
  tavernReaver ? {id:'reaver',model:'reaver',title:'迷你金甲虫',race:'星灵',art:tavernReaver.portrait} : templar,
]
export const defaultAvatar=avatars[0]

// Keep the equipped appearance until its owner explicitly chooses another.
const previous:TavernAvatar[]=[
  templar,
  {id:'zealot',model:'Zealot',title:'狂热者',race:'星灵',art:zealot},
  ...[
    warcraft('Obla','剑圣','兽族'),
    warcraft('hfoo','步兵','魔兽人族'),
    warcraft('ogru','兽人步兵','兽族'),
    warcraft('earc','弓箭手','暗夜精灵'),
    warcraft('edry','小鹿','暗夜精灵'),
  ].filter(available),
]
export function storedAppearance(id:string){
  return avatars.find(a=>a.id===id) ?? previous.find(a=>a.id===id)
}
export function avatarCard(a:TavernAvatar){
  return `<div><img alt="" draggable="false" data-face="${a.id}" src="${wc3TavernPortraits[a.id]??a.art}"></div><span>${a.title}</span><small>${a.race}</small>`
}
