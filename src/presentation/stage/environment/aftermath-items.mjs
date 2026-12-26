// PLACEHOLDER_SC2: references to the very same death packs used by ActorLayer.
// Seconds on a named death clip. Span includes detached parts. Rotation is
// local pitch/yaw/roll before the encounter rotates the whole site.
const down=-Math.PI*.5
const groups=[
  ['W01','装甲残骸',[
    ['攻城坦克残骸','siege_tank_death',5.4,110],
    ['架起的攻城坦克残骸','siege_tank_sieged_death',5.4,122],
    ['恶火战车残骸','hellion_tank_death',3.1,101]]],
  ['W02','虫族遗骸',[
    ['跳虫遗骸','zergling_death',5,58],
    ['蟑螂遗骸','roach_death',4.6,77],
    ['刺蛇遗骸','hydralisk_death',4.2,94],
    ['工蜂遗骸','drone_death',3.5,54],
    ['虫后遗骸','queen_death',4.1,106],
    ['雷兽残骨','ultralisk_death_alt',3.2,128]]],
  ['W03','神族遗骸',[
    ['倒地的狂热者','zealot_death',.4,60,{rotation:[down,down,0]}],
    ['追猎者残骸','stalker_death',4.4,104],
    ['不朽者残骸','immortal_death',4.4,107],
    ['倒地的黑暗圣堂武士','dark_templar_death',.44,67,{rotation:[down,0,0]}],
    ['侧倒的高阶圣堂武士','high_templar_death',.32,64,{rotation:[0,.32,down]}],
    ['哨兵残片','sentry_death',4.1,66,{clip:'Death 01'}]]],
  ['W04','建筑残片',[['补给站残片','supply_depot_death',5.8,102]]],
  ['W05','人族步兵',[
    ['倒地的陆战队员','marine_death',3.1,63],
    ['倒地的劫掠者','marauder_death',3.5,78],
    ['倒地的幽灵','ghost_death',2.8,59]]],
  ['W06','坠毁飞行器',[
    ['迫降的医疗运输机','medivac_death',.17,116,{clip:'Death 04',rotation:[.05,0,-.22],sink:.18}],
    ['女妖轰炸机残片','banshee_death',4.4,122,{clip:'Death 04'}],
    ['侧倾的维京战机','viking_fighter_death',.24,97,{rotation:[.11,0,.23],sink:.2}]]],
]
export const aftermathItems=groups.flatMap(([group,name,items])=>items.map(([variant,key,at,span,pose],i)=>({
  id:group+'-'+String(i+1).padStart(2,'0'),name,group,key,at,span,variant,category:'战争遗迹',
  clip:'Death',sink:0,...pose,
})))
export const aftermathById=new Map(aftermathItems.map(o=>[o.id,o]))
