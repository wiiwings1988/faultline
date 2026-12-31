// Historical inputs from fac19e6 for the generic Warcraft hit resolver.
// No registered button, production catalogue entry or unit loadout uses these.
// The current campaign ranks are independently covered by sc-hero-skill-audit.
function skill(name,description,aim,effect,mana,cooldown,power=0,radius=0,seconds=0,range=260,summon){
  return {name,description,aim,effect,mana,cooldown,power,radius,seconds,range,summon}
}
export const round7Spells={
  burst: skill('点射压制', '击伤目标并减速周围敌人', 'enemy', 'slow', 55, 7, 80, 52, 3),
  shockRound: skill('震击弹', '命中后短暂击晕目标', 'enemy', 'stun', 70, 10, 95, 0, 2),
  seismic: skill('震地重锤', '重创并击晕附近敌军', 'self', 'stun', 140, 85, 245, 155, 4),
  charge: skill('冲撞', '突进至目标并短暂击晕敌军', 'enemy', 'jump', 65, 10, 90, 62, 2),
  stampede: skill('大地翻涌', '冲击附近敌人并使其减速', 'self', 'slow', 150, 70, 265, 198, 6),
  pin: skill('钉刺', '限制移动并迫使飞行目标落地', 'enemy', 'snare', 55, 14, 60, 0, 5),
  spores: skill('窒息孢子', '短时间封锁敌军施法', 'point', 'silence', 70, 13, 36, 101, 5),
  leech: skill('汲取', '吸收目标生命补充自身', 'enemy', 'drain', 55, 10, 110),
  hiveMind: skill('群巢共识', '接管一名非巨型普通敌兵', 'enemy', 'convert', 200, 100),
  lunge: skill('破阵', '突击并短暂眩晕单体敌军', 'enemy', 'jump', 55, 8, 82, 0, 2),
  collapse: skill('奇点坍缩', '撕裂目标区域并击晕敌人', 'point', 'stun', 175, 95, 225, 135, 4, 320),
  arc: skill('弧光链', '电弧在敌军间跳跃，逐次衰减', 'enemy', 'chain', 78, 8, 105, 148),
}
