import ghostRun from '../../assets/showcase/ghost/Run-09-01.json' with {type:'json'}
import {ghostLong,standingShot} from '../../src/presentation/models/ghost/takes.mjs'
export {ghostRun,ghostLong,standingShot}
export const ghostMatchStride=ghostLong.duration
const ghostMatchSpeed=ghostLong.metres/ghostMatchStride
export const ghostSequence={ramp:.4,strides:6}
const ghostSequenceTime=ghostSequence.strides*ghostMatchStride+ghostSequence.ramp+
  standingShot.duration+1.5+3+1+.9

const study=id=>({high:'assets/showcase/'+id+'/high.glb',low:'assets/showcase/'+id+'/low.glb'})
const clip=(name,duration,peak,repeat=1)=>({name,duration,peak,repeat})
const scvClip=(name,key,action,duration,payload='',peak)=>({
  ...clip(name,duration,peak,duration<1?3:1),key,action,payload,
  travel:action==='Walk'||action==='Walk Gather'
})
const medicClip=(name,key,action,duration,peak)=>({
  ...clip(name,duration,peak,action==='Walk'?3:1),key,action
})
const infantryDeaths={normal:'普通',blast:'爆炸',fire:'焦化',disintegrate:'酸蚀',eviscerate:'腰斩',
  silentkill:'狙杀',electrocute:'触电',eat:'吞食',squish:'碾压'}
const ghostClip=(name,key,duration,peak)=>({...clip(name,duration,peak),key})
const runClip=(name,key,take,duration)=>({
  ...clip(name,duration,undefined,Math.round(2.25/duration)),
  key,action:take.name,stride:take.metres
})
// Preserve source names and the order of chained tracks. Flight clips are
// authored for the new pack and use their own keys in the display asset.
const reaperClip=(name,key,...source)=>({name,key,source,repeat:1})
const flightClip=(name,key,peak)=>({name,key,spread:true,peak,repeat:1})
export const clipKeys='123456789x'
const marineArt='docs/units/marine/Marine-09-Study.png'
// The regular 07 display loops two strides. The paired view compares one.
export const firebatStrideSeconds=.6
export const units={
  marine:{
    title:'机枪兵',call:'MARINE',serial:'08',type:'人族',role:'基础步兵',gear:'前臂战斗护盾',
    models:{high:'assets/units/marine/08/Marine-08-High.glb',low:'assets/units/marine/08/Marine-08-Low.glb'},
    angle:.055,elevation:.143,stride:1.28,
    clips:[clip('待机',2.8),clip('行进',.68,null,3),clip('点射',.85,.167,3),clip('倒地',1.1,.77)]
  },
  // PLACEHOLDER_WC3. Both local files are optional. The paired animation
  // manifest supplies the clip menu when this unit is selected.
  'demon-hunter':{
    title:'恶魔猎手',call:'DEMON HUNTER',serial:'HD',type:'暗夜精灵',role:'高清模型',gear:'按 C 切换动作版本',
    models:{},angle:.38,elevation:.19,stride:0,clips:[]
  },
  marine09:{
    title:'机枪兵 09',call:'MARINE',serial:'09',type:'人族',role:'高肩重甲',gear:'腰际持枪',
    models:{high:'assets/units/marine/09/Marine-09-High.glb',low:'assets/units/marine/09/Marine-09-Low.glb'},
    art:marineArt,
    angle:-.96,elevation:.114,stride:2.113,
    clips:[clip('待机',2.8),clip('持枪跑动',.667,null,3),clip('点射',.85,.167,3),clip('倒地',1.8,1.09)]
  },
  marine10:{
    title:'机枪兵 10',call:'MARINE',serial:'10',type:'人族',role:'高肩重甲',gear:'静态高模',
    models:{high:'assets/units/marine/10/Marine-10-High.glb'},
    art:marineArt,angle:0,elevation:Math.atan(.082),still:true,clips:[]
  },
  marine11:{
    title:'机枪兵 11',call:'MARINE',serial:'11',type:'人族',role:'左臂装配',gear:'静态高模',
    models:{high:'assets/units/marine/11/Marine-11-High.glb'},
    art:'docs/units/marine/Marine-S01-Carry.png',angle:0,elevation:.015,still:true,clips:[],
    parts:{
      all:{label:'整身'},bare:{label:'卸盾'},
      arm:{label:'左臂',angle:.86,elevation:.29,show:['L1','L2','L3','SupportGlove']},
      split:{label:'拆解',angle:.57,elevation:.18,show:['L1','L2','L3']},
      outer:{label:'盾外',angle:1.45,elevation:.09,show:['L3']},
      inner:{label:'盾背',angle:1.45-Math.PI,elevation:.045,show:['L3']}
    }
  },
  marine12:{
    title:'机枪兵 12 B',call:'MARINE',serial:'12 B',type:'人族',role:'基础模型',gear:'左臂短盾',
    models:{high:'assets/units/marine/12/Marine-12-B.glb'},
    art:'docs/units/marine/Marine-12-Concept-B.png',angle:.39,elevation:.135,still:true,clips:[],
    parts:{all:{label:'整身'},bare:{label:'卸盾'}}
  },
  firebat:{
    title:'火蝠',call:'FIREBAT',serial:'07',type:'人族',role:'重装步兵',gear:'双臂喷火器',
    models:{high:'assets/units/firebat/07/Firebat-07-High.glb',low:'assets/units/firebat/07/Firebat-07-Low.glb'},
    angle:.35,elevation:.22,stride:2.35,
    clips:[clip('待机',2),clip('行进',2*firebatStrideSeconds,null,2),clip('普攻',2.4,.52),clip('平推 Q',6,4.7),
      clip('散热',2,.72),clip('倒地',1.2,.66)]
  },
  medic:{
    title:'医疗兵',call:'MEDIC',serial:'01C',type:'人族',role:'战地救护',gear:'右盾左治疗器',
    models:{low:'assets/units/medic/01/Medic-01C-Low.glb'},
    deaths:infantryDeaths,
    art:'docs/units/medic/Medic-01C-Design.png',sheet:'医疗兵 01C　/　长盾与护目镜',
    angle:.27,elevation:.13,stride:1.28,impactClip:2,
    clips:[
      medicClip('待机','stand','Stand',2.666),
      medicClip('行进','walk','Walk',.666),
      medicClip('施术','spell','Spell',1.133,.30),
      medicClip('闲置','idle','Fidget',3),
      medicClip('阵亡','death','Death',3.45),
      medicClip('治疗火蝠','heal','Spell',4*1.133,.30)
    ]
  },
  reaper:{
    title:'死神 01M',call:'REAPER',serial:'01M',type:'人族',role:'基础模型',gear:'四翼猎鹰',
    models:{low:'assets/showcase/reaper/Reaper-01M.glb'},
    art:'docs/units/sc2_reaper/Reaper-01J-Modes.png',sheet:'死神 01J　/　地面收翼与空中悬停',
    angle:-.34,elevation:.23,stride:2.8,impactClip:8,
    // Leave room for the guns beyond the lower wingtips. Use three copies
    // until the battlefield mesh replaces this articulated assembly.
    formation:[[0,1.78],[-2.34,-1.42],[2.34,-1.42]],
    clips:[
      reaperClip('待机','stand','Stand'),reaperClip('跑动','walk','Walk'),
      reaperClip('双枪','attack','Attack'),reaperClip('投弹','spell','Spell'),
      {...reaperClip('越崖','jump','Jump Start','Jump','Jump End'),spread:true},
      flightClip('升空','lift'),flightClip('悬停','hover'),flightClip('俯射','strafe'),
      flightClip('对空','intercept',2),flightClip('回收','recall'),
      reaperClip('备用待机','stand01','Stand 01'),reaperClip('闲置','fidget','Fidget'),
      reaperClip('出舱','unload','Unload','Unload End'),
      reaperClip('狙杀','silentkill','Death Silentkill'),reaperClip('普通阵亡前段','death','Death')
    ]
  },
  ghost:{
    title:'幽灵',call:'GHOST',serial:'01A',type:'人族',role:'隐蔽伏击',gear:'折叠双脚架',
    models:{low:'assets/units/sc2_ghost/01/Ghost-01A-Low.glb'},
    art:'docs/units/sc2_ghost/Ghost-01A-Field-Crest.png',sheet:'幽灵 01A　/　站姿与卧姿',
    angle:1.12,elevation:.26,stride:ghostLong.metres,impactClip:4,defaultClip:8,deaths:infantryDeaths,
    // Leave space ahead for the bipod and behind for both boots at full extension.
    formation:Array.from({length:12},(_,i)=>[(i%4-1.5)*2.05,(Math.floor(i/4)-1)*3.14]),
    clips:[
      ghostClip('待机','stand',2),
      runClip('原速跑','walk',ghostRun,ghostRun.duration),
      ghostClip('站射','attack',standingShot.duration,standingShot.shot),
      ghostClip('卧倒','deploy',1.5),
      ghostClip('卧射','prone',3,1.5),
      ghostClip('收架','pack',1),
      ghostClip('阵亡','death',3.5),
      ghostClip('全程','cycle',ghostSequenceTime),
      runClip('大步跑','match',ghostLong,ghostMatchStride),
      runClip('短步跑','short',ghostRun,ghostRun.metres/ghostMatchSpeed)
    ]
  },
  scv:{
    title:'SCV 工程车',call:'SCV',serial:'01B',type:'人族',role:'履带式维修机',gear:'右钻左钳',
    models:{high:'assets/units/sc2_scv/01/SCV-01-High.glb',low:'assets/units/sc2_scv/01/SCV-01-Low.glb'},
    art:'docs/units/sc2_scv/SCV-01B-Turnaround.png',sheet:'SCV 01B　/　装配与多视图',
    angle:-.52,elevation:.22,stride:9.36*.999,impactClip:5,
    clips:[
      scvClip('待机','stand','Stand',2),
      scvClip('行驶','walk','Walk',.999),
      scvClip('作业','work','Work',1.333),
      scvClip('抱矿','mineral','Walk Gather',.999,'mineral'),
      scvClip('运瓦斯','gas','Walk Gather',.999,'gas'),
      scvClip('近战','attack','Attack',.999,'',.43),
      scvClip('闲置','fidget','Fidget',2.999),
      scvClip('阵亡','death','Death 03',3.45)
    ]
  },
  anvil:{
    title:'铁卫·砧式',call:'ANVIL',serial:'07',type:'人族',role:'重型步行机甲',gear:'近战冲击',
    models:study('anvil'),classic:true,angle:.86,elevation:.28,stride:3.2,
    clips:[clip('待机'),clip('行进',null,null,2),clip('重击',null,null,3)]
  },
  crown:{
    title:'冕镰虫',call:'CROWN REAPER',serial:'02',type:'虫族',role:'地面单位',gear:'近战突袭',
    models:study('crown'),classic:true,angle:.46,elevation:.42,stride:2.44,
    clips:[clip('待机'),clip('奔行',null,null,2),clip('挥镰',null,null,3)]
  }
}

// These studies have a static drawing desk and a separate SC2-only motion desk.
export const referenceOnly=id=>id==='marine11'||id==='marine12'

// Variants are not roster entries. Keep the original marine12 keys stable
// for offline drawing and measurement scripts that read the catalog.
export const showcaseAssets={...units,marine12b2:{
  ...units.marine12,title:'机枪兵 12 B2',serial:'12 B2',
  models:{high:'assets/units/marine/12/Marine-12-B2.glb'},
  art:'docs/units/marine/Marine-12-B2-Hero.png'
}}
export const assetKey=(id,variant)=>id==='marine12'&&variant==='b2'?'marine12b2':id
export const edition=(id,variant)=>showcaseAssets[assetKey(id,variant)]
