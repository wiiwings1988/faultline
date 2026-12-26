// Narrow highlights follow the actual lenses and medical insignia, never a
// screen-space stencil. The small grooves between parts stay dark.
function glint(i,u,v,x,y,z){
  return 18+230*Math.max(0,-.47*x+.55*y+.69*z)**9
}
function accent(mesh){
  const name=mesh.name,material=mesh.material.name
  if(name==='RescueShield_pale')return ()=>204
  if(name==='RescueShield_ivory')return ()=>94
  if(name==='RescueShield_teal')return ()=>29
  if(name==='Helmet_Eyes'||material==='visor')return ()=>173
  if(name.startsWith('helmet_')&&material==='gold')return (...args)=>glint(...args)+17
  if(name.startsWith('shield_')&&material==='steel')return ()=>105
  if(name.startsWith('pauldron')&&material==='white')return ()=>120
  if(name==='Live_Bone_HEAD_amber'||name==='Live_Bone_HEAD_light')return ()=>168
  if(name.startsWith('Live_Pod_')&&material==='white')return ()=>88
  const {_coat,_panel}=mesh.geometry.attributes
  if(_coat&&name==='GhostSkin')return i=>_coat.getZ(i)>1.5?183:0
  if(_panel){
    if(name==='Marauder04A'){
      const nose=mesh.userData.bindings.map(b=>b.startsWith('Nose'))
      const bind=mesh.geometry.attributes._bind
      return i=>_panel.getZ(i)===3?137:nose[bind.getX(i)]?-62:0
    }
    return (i,u,v,x,y,z)=>_panel.getZ(i)===3?glint(i,u,v,x,y,z)+21:0
  }
}

// The shared framing unit is the 96 px status slot. Native PNG sizes
// correspond to the stock actor art used for the comparison.
export const units=[
  {id:'ghost',label:'幽灵',tag:'01A',path:'sc2_ghost/01/Ghost-01A',
    clip:'Walk',time:.19,elevation:6,turn:41,tilt:36,span:85,detail:.82,fill:21},
  {id:'marine',label:'机枪兵',tag:'12 B2',path:'marine/12/Marine-12-B2',model:'marine/12/Marine-12-B2.glb',
    clip:'Stand',time:1.3,turn:-22,tilt:48,span:71,detail:.91},
  {id:'firebat',label:'火蝠',tag:'07',path:'firebat/07/Firebat-07',
    clip:'Push',time:.38,turn:-15,tilt:45,span:84,detail:.98,fill:30},
  {id:'medic',label:'医疗兵',tag:'01C',path:'medic/01/Medic-01C',
    clip:'Stand',time:.01,turn:-5,tilt:28,span:72,size:140,detail:.91,fill:38},
  {id:'reaper',label:'死神',tag:'01M · 收翼',path:'sc2_reaper/01/Reaper-01M',
    model:'sc2_reaper/01/Reaper-01M-Field.glb',clip:'Stand',time:.62,turn:6,tilt:50,roll:17,span:79,detail:.49,fill:5},
  {id:'woodpecker',label:'啄木鸟',tag:'04A',path:'sc2_marauder/04/Marauder-04A',
    original:'marauder',turn:11,tilt:21,span:84,detail:.72},
  {id:'marineShield',label:'机枪兵',tag:'12 B2 · 持盾',path:'marine/12/Marine-12-B2-Shield',
    model:'marine/12/Marine-12-B2.glb',original:'marine_shield',clip:'Walk',time:.18,turn:-50,tilt:32,span:72,size:140,detail:.94},
  {id:'reaperAir',label:'死神',tag:'01M · 展翼',path:'sc2_reaper/01/Reaper-01M-Air',
    model:'sc2_reaper/01/Reaper-01M-Air.bin',original:'reaper',clip:'hover',turn:16,tilt:36,span:87,detail:.42,rim:.72},
  {id:'marauder',label:'劫掠者',tag:'02D',path:'sc2_marauder/02/Marauder-02D',
    turn:-32,tilt:32,span:76,detail:.86},
  {id:'anvil',label:'铁卫',tag:'03 · 历史试装',path:'sc2_marauder/03/Marauder-03',
    original:'marauder',turn:21,tilt:26,span:78,detail:.78},
].map(u=>({size:96,accent,model:u.path+'-Low.glb',original:u.id,...u,output:'assets/units/'+u.path+'-Wire-'+(u.size??96)+'.png'}))
