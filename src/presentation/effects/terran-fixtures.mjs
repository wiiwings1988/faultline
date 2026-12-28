// Fixture anchors belong to the model actually loaded by the field pack.
// Socket arrays are glTF node indices. Faces use the skinned primitive's
// local triangle order, including displacement during work and deployment.
const face=(primitive,triangle,corner)=>({kind:'triangle',node:1,mesh:0,primitive,triangle,corner})
const red=0xff4821, amber=0xffab42, ivory=0xffcf78
const beacon=(node,width=3)=>({anchor:[node],color:red,width,height:width,signal:true})

// Main opening: [centre, height, depth, width, gap, sill, reach].
// All three headquarters use the same moving ramp on command_center.glb.
const headquarters={tint:0xffb75a,main:[0,24,62,23,10,80,52],segments:3,ramp:[15],period:3.9}
const corners=[
  {anchor:face(1,1,2),color:red,width:2.5,height:2,signal:true,range:27},
  {anchor:face(1,5,2),color:red,width:2.5,height:2,signal:true},
]

// In fixture arrays the first active emitter with a range can request a
// pooled point light. A reach is only specified for a real opening or
// downlight. Enclosed cores and warning lamps have no projected beam.
export const terranFixtures={
  sc2_command_center:headquarters,
  sc2_orbital_command:headquarters,
  sc2_planetary_fortress:headquarters,
  sc2_barracks:{tint:0xffa544,main:[0,10,32,23,9,36,45],segments:2,lintel:[49],period:3.15},
  sc2_factory:{tint:0xff9036,main:[0,28,40,27,12,62,55],segments:4,ramp:[31],period:3.55,
    side:[-1,28,40,20,12,62,36],sideRamp:[29]},

  sc2_starport:{period:3.65,fixtures:[
    // Recess beneath Star2Omni04. The upper landing lights are separate.
    {anchor:[24],offset:[-.4,-9,3.7],color:ivory,width:14,height:5,sill:6,reach:32,range:54},
    {anchor:face(2,592,0),color:ivory,width:4,height:1.8,axis:[.6,.8]},
    {anchor:face(2,595,2),color:ivory,width:4,height:1.8,axis:[.8,.6]},
    beacon(53,2.8),
  ]},
  sc2_refinery:{period:4.1,fixtures:[
    // Clear lower vent beneath the pipe clamp, not the solid upper plate.
    {anchor:[45],offset:[-.2,-1.4,-10.9],color:amber,width:16,height:6,sill:8,reach:26,range:49},
    {anchor:[28],offset:[0,-1,0],color:ivory,width:4,height:2},
  ]},
  sc2_supply_depot:{period:3.35,fixtures:[
    {anchor:[24],color:amber,width:8,height:5,sill:6,reach:20,range:41,minY:19},
    ...corners,
  ]},
  // The raised lamp retracts below ground. Only the two fixed markers stay.
  sc2_supply_depot_lowered:{period:3.35,fixtures:corners},
  sc2_bunker:{period:4.3,fixtures:[
    {anchor:face(0,319,0),offset:[-6.6,.9,-1.5],color:amber,width:14,height:1.1,sill:16,reach:18,range:45},
    {anchor:face(0,273,2),color:ivory,width:4,height:1.8,occupied:true},
  ]},
  sc2_engineering_bay:{period:3.8,fixtures:[
    {anchor:face(0,1710,0),offset:[-4.5,-5,1.1],color:ivory,width:6,height:2,range:39},
    {anchor:face(0,7,2),color:amber,width:4,height:1.5,reach:15},
    beacon(27,2.6),
  ]},
  sc2_armory:{period:3.45,fixtures:[
    {anchor:face(0,6,2),offset:[0,.4,0],color:amber,width:3.6,height:1.6,reach:17,range:33},
    {anchor:face(0,2024,2),offset:[0,.4,0],color:0xbade71,width:2.1,height:1.7},
  ]},
  sc2_ghost_academy:{period:4.45,fixtures:[
    {anchor:face(2,2560,2),axis:[.6,.8],color:amber,width:4,height:2,reach:18,range:38},
    {anchor:face(2,1221,2),axis:[.9,.4],color:amber,width:3,height:2,reach:14},
    beacon(7,2.8),
  ]},
  sc2_fusion_core:{period:3.2,fixtures:[
    // The actual liquid tubes move vertically with the production clip.
    {anchor:face(0,36,1),color:0xff8a28,width:4,height:6,range:50},
    {anchor:face(0,60,2),color:0xff9827,width:4,height:6},
  ]},
  sc2_tech_lab:{period:3.7,fixtures:[
    {anchor:[24],color:0x99e7ff,width:5,height:5,range:35},
  ]},
  sc2_reactor:{period:3.05,fixtures:[
    {anchor:face(0,720,1),axis:[.707,.707],color:0xff9236,width:3,height:5,range:34},
    {anchor:[21],color:ivory,width:4,height:3},
  ]},
  sc2_sensor_tower:{period:3.6,fixtures:[
    {...beacon(29),range:31},beacon(24),beacon(17,3.6),
  ]},
  sc2_missile_turret:{period:3.25,fixtures:[
    // Panel and side indicators ride the turret. Leave muzzle light to VFX.
    {...beacon(11,3.4),range:24},
    {anchor:face(0,56,2),color:0xa4df64,width:2,height:2,radial:true},
    {anchor:face(0,726,0),color:0xa4df64,width:2,height:2,radial:true},
  ]},
}
