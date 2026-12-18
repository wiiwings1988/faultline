const study=id=>({high:'assets/showcase/'+id+'/high.glb',low:'assets/showcase/'+id+'/low.glb'})
const clip=(name,duration,peak,repeat=1)=>({name,duration,peak,repeat})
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
