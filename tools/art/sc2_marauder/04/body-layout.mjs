// Marauder 04A. All coordinates are in the wearer's neutral bind frame
// (+Y up, +Z toward target, right hand -X). Values are model metres.
export const guide=[0,.657,.310]
export const sight=[0,1.083,.250]
export const visor=[0,1.083,.152]
export const beam=[0,.714,.405]
export const arms=[-1,1].map(side=>({
  id:side<0?'R':'L',side,
  shoulder:[side*.284,.896,.012],
  elbow:[side*.307,.661,.073],
  wrist:[side*.150,.648,.255],
  grip:[side*.125,.656,.312]
}))

// The lower harness uses the same split foot hinges as 02D.
export const legs=[
  {id:'R',side:-1,hip:[-.12374,.56570,-.00175],knee:[-.12505,.34980,.12179],
    ankle:[-.12349,.11658,-.00152],toeZ:.14129},
  {id:'L',side: 1,hip:[ .12586,.56570,-.00175],knee:[ .12605,.34914,.12063],
    ankle:[ .12625,.11647,-.00402],toeZ:.13882}
]

// Public assembly data for the GLB extras. Arm coordinates are positive
// on local +X and mirrored for the wearer's right side.
export const GUIDE={
  shoulder:arms[1].shoulder,elbow:arms[1].elbow,wrist:arms[1].wrist,
  grip:guide,aim:sight,laser:beam,neck:[0,.981,.016],
}
