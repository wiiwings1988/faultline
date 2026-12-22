import {v19UiArt} from '../../shared/v19-art.ts'
import human from '../../../../../assets/ui/campaign/02/human.webp'
import brood from '../../../../../assets/ui/campaign/02/brood.webp'
import choir from '../../../../../assets/ui/campaign/02/choir.webp'
import {terranPlateUrl as plate0} from '../../shared/terran-plate.ts'
import plate1 from '../../../../../assets/hud/19/plate-zerg.webp'
import plate2 from '../../../../../assets/hud/19/plate-protoss.webp'

export const platesData = {
  human, brood, choir, plate0, plate1, plate2,
  crest0: v19UiArt.crestTerran, crest1: v19UiArt.crestZerg, crest2: v19UiArt.crestProtoss,
  unit0: v19UiArt.campaignTerran, unit1: v19UiArt.campaignZerg, unit2: v19UiArt.campaignProtoss,
}

export const chapters = [
  {
    id:'terran',key:'human',race:'人族',faction:'矿带联合',title:'明日求救',
    pitch:'列车还没上桥，河底就传来了它的求救广播。\n发报时间是明天。',
    place:'灰潮大桥 · 北岸',mission:'最后一班车',
    log:'“夜班，听得见吗？我是末班车的司机。”\n\n他在广播里一遍遍地喊你。隔着站台的玻璃，你看见他正把最后一个孩子抱上车。',
    goal:'护送撤离列车，确保最后一节车厢驶过大桥。'
  },{
    id:'zerg',key:'brood',race:'虫族',faction:'棘潮',title:'万巢同鸣',
    pitch:'河床干涸的那一刻，万巢同时惊醒。\n连离群多年的那一只也听见了。',
    place:'孵化河道 · 下游',mission:'破坝之夜',
    log:'水停了。埋在浅滩下的卵，一颗接一颗地安静下来。\n\n你把触须贴上河床。大坝另一侧，失散多年的幼兽也做出了同样的动作。',
    goal:'引领裂冠兽摧毁桥下的闸坝，让河水重回孵化地。'
  },{
    id:'protoss',key:'choir',race:'神族',faction:'弦庭',title:'无声回响',
    pitch:'你在心里默念了一段从未奏响的旋律。\n河底接上了最后一个音。',
    place:'回声井 · 河床深处',mission:'第七弦',
    log:'你切断了与弦庭的连接。六道弦音依次沉寂，第七道却仍在耳边。\n\n循着它潜入河底，你听见了一个陌生人的声音。他在呼叫一支名叫“夜班”的小队。',
    goal:'唤醒河床上的三座回声井，定位求救信号的源头。'
  }
] as const

