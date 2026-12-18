const study=id=>({high:'assets/showcase/'+id+'/high.glb',low:'assets/showcase/'+id+'/low.glb'})
const clip=(name,duration,peak,repeat=1)=>({name,duration,peak,repeat})
export const units={
  marine:{
    title:'机枪兵',call:'MARINE',serial:'08',type:'人族',role:'基础步兵',gear:'前臂战斗护盾',
    models:{high:'assets/units/marine/08/Marine-08-High.glb',low:'assets/units/marine/08/Marine-08-Low.glb'},
    angle:.055,elevation:.143,stride:1.28,
    clips:[clip('待机',2.8),clip('行进',.68,null,3),clip('点射',.85,.167,3),clip('倒地',1.1,.77)]
  },
  firebat:{
    title:'火蝠',call:'FIREBAT',serial:'07',type:'人族',role:'重装步兵',gear:'双臂喷火器',
    models:{high:'assets/units/firebat/07/Firebat-07-High.glb',low:'assets/units/firebat/07/Firebat-07-Low.glb'},
    angle:.35,elevation:.22,stride:2.35,
    clips:[clip('待机',2),clip('行进',1.2,null,2),clip('普攻',2.4,.52),clip('平推 Q',6,4.7),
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
