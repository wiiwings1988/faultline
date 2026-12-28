// PLACEHOLDER_WC3. The tree, necropolis and ziggurat upgrades each share a
// pack, but Stand / Upgrade First / Upgrade Second expose different geosets.
// These GLBs store one primitive per mesh, with node N referencing mesh N-1.
// Offsets on emitter joints are in the joint's own space, before field scale.
const facet=(node,triangle,corner)=>({kind:'triangle',node,mesh:node-1,primitive:0,triangle,corner})
const joint=(node,x,y,z)=>({node,local:[x,y,z]})
const source=(x,y,z)=>({local:[x,y,z]})
const moon=0x81dfff,leaf=0x91ffc5,iris=0xffd978
const soul=0x7cf684,frost=0x72dfff,grave=0x7fc1ff

function lamp(anchor,color,width,height,mode,range,power){
  return {anchor,color,width,height,mode,range,power}
}
const eye=(anchor,color,range)=>lamp(anchor,color,3.3,2.1,'moon',range,1.8)
const working=(anchor,color,width=6,height=8)=>({
  ...lamp(anchor,color,width,height,'moon'),workOnly:true,
})
const ghost=(anchor,color,range,power=2.1)=>lamp(anchor,color,5,8,'spirit',range,power)
const mark=(anchor,color,range,power=1.7)=>lamp(anchor,color,4,4,'rune',range,power)

function tree(period,mesh,left,right,color,hand){
  const fixtures=[eye(facet(mesh,...left),color,54),eye(facet(mesh,...right),color)]
  if(hand)fixtures.push(working(hand,leaf))
  return {period,fixtures}
}
function necropolis(period,mesh,window,second,color){
  return {period,fixtures:[
    // Float with the lit facade itself, rather than the rig centre inside it.
    {...lamp(facet(mesh,window,1),color,5.2,9,'rune',65,2.45),axis:[-.55,.84]},
    second,
  ]}
}

export const wcGroves={
  // Eye surfaces change with each tier. The mature trees also have a
  // working mote attached to the animated left hand.
  wc3_etol:tree(4.7,1,[10250,0],[10437,0],iris),
  wc3_etoa:tree(5.1,17,[13737,2],[13434,2],0xffcd71,joint(60,5.994,-8.362,1.013)),
  wc3_etoe:tree(5.6,34,[4329,2],[4617,2],0xffb975,joint(60,5.994,-8.362,1.013)),
  // Ancient of Lore lanterns swing independently. The small eye catches
  // light even when a bough covers one of the hanging lanterns.
  wc3_eaoe:{period:4.6,fixtures:[
    lamp(joint(96,0,-9.768,0),0xffce72,5,7,'moon',48,2.05),
    lamp(joint(99,0,-9.768,0),0xffce72,5,7,'moon'),
    eye(facet(1,6102,2),moon),
  ]},
  wc3_eaom:{period:3.65,fixtures:[
    eye(facet(2,372,1),iris,47),eye(facet(2,251,1),iris),
    working(joint(69,8.83,-12.965,1.229),0xffce7b),
  ]},
  wc3_eaow:{period:4.05,fixtures:[
    eye(facet(2,149,2),iris,45),eye(facet(2,301,1),iris),
    working(joint(40,11.295,-15.114,7.626),moon),
  ]},
  wc3_etrp:{period:3.8,fixtures:[
    eye(facet(1,8354,0),iris,45),eye(facet(1,10115,1),iris),
  ]},
  wc3_eden:{period:4.3,fixtures:[
    // The luminous crown is outside the central trunk's buried pivot.
    lamp(facet(1,442,0),moon,6,9,'moon',48,2.15),
    eye(facet(3,11950,1),leaf),eye(facet(3,9615,2),leaf),
  ]},
  wc3_emow:{period:5.5,fixtures:[
    // The bowl opens at Y=9. The lantern hangs high on the right.
    lamp(source(0,9,0),moon,18,4.8,'moon',53,2.8),
    lamp(facet(1,2203,0),0xccefff,3.5,5,'moon'),
    mark(facet(1,3918,2),moon),
  ]},
  wc3_eate:{period:4.4,fixtures:[
    // AOE_Glow in the open span of the Altar of Elders.
    lamp(source(-7.732,35.102,18.396),0xabbeff,8,12,'moon',59,2.5),
    mark(facet(1,10146,1),moon),
  ]},
  wc3_edob:{period:4.15,fixtures:[
    lamp(facet(1,4694,0),leaf,5,6,'moon',40,1.95),
    working(source(-.232,71.581,22.508),leaf,4,6),
    working(source(29.115,100.085,-19.855),moon,4,6),
  ]},
  wc3_edos:{period:4.9,fixtures:[
    // Lit nest below the eggs, moving upper shells and CR_Working.
    mark(facet(1,3489,1),leaf,40,1.95),
    lamp(facet(2,782,0),moon,6,5,'moon'),
    working(source(0,119.394,0),0x75beff,9,11),
  ]},
  wc3_egol:{period:4.55,fixtures:[
    // Gold glints under the roots. Worker sockets are owned by EntangledMine.
    lamp(facet(1,1600,0),0xffcf77,4,5,'rune',42,1.85),
    lamp(facet(1,1067,1),leaf,4,5,'moon'),
  ]},

  // Necropolis facade, then the added upper channels in both upgraded forms.
  wc3_unpl:necropolis(4.55,1,2824,mark(facet(1,3079,2),soul),0xafff68),
  wc3_unp1:necropolis(4.15,4,10069,ghost(facet(6,329,0),soul),0x9fff65),
  wc3_unp2:necropolis(3.85,7,14530,ghost(facet(9,329,0),soul),0x89ff66),
  wc3_uzig:{period:4.35,fixtures:[
    // Base form has no active tower crystal. Use its frontal crest.
    mark(facet(2,839,1),soul,33,1.45),
  ]},
  wc3_uzg1:{period:3.45,fixtures:[
    lamp(facet(4,35,0),grave,7,11,'spirit',49,2.55),
  ]},
  wc3_uzg2:{period:3.9,fixtures:[
    lamp(facet(7,82,0),frost,8,9,'spirit',49,2.45),
    mark(facet(5,5189,0),frost),
  ]},
  wc3_uaod:{period:3.8,fixtures:[
    // The two original AOD_Fires bowls flank the altar.
    ghost(joint(3,15.336,45.905,4.011),frost,54,2.55),
    ghost(joint(3,-18.294,45.905,-4.997),frost),
  ]},
  wc3_ubon:{period:4.8,fixtures:[
    // Front and camera-right BoneYard_Fires at the summoning ring.
    ghost(joint(3,-.434,28.569,37.356),frost,49,2.4),
    ghost(joint(3,37.086,28.569,.089),frost),
    mark(facet(1,6191,0),grave),
  ]},
  wc3_ugol:{period:3.75,fixtures:[
    // Haunted mine: suspended green bands and the lower ore glint.
    ghost(facet(1,8938,0),soul,55,2.25),
    ghost(facet(2,785,0),soul),
    mark(facet(3,1595,2),0xffcd58),
  ]},
  wc3_usap:{period:4.25,fixtures:[
    {...ghost(source(1.605,15.59,-6.58),soul,49),idleOnly:true},
    {...ghost(source(1.605,18.723,-6.58),soul,49),workOnly:true},
    mark(facet(1,1619,1),0xbefb66),
  ]},
  wc3_usep:{period:3.65,fixtures:[
    // Existing violet emissive insets on the crypt's outer ring.
    mark(facet(1,7082,0),0x97b0ff,43,2),
    mark(facet(1,8537,2),grave),mark(facet(1,9722,0),grave),
  ]},
  wc3_utod:{period:4.65,fixtures:[
    mark(facet(1,14532,0),soul,45,2.2),
    {...ghost(source(6.824,30.872,12.167),frost),workOnly:true},
  ]},
  wc3_utom:{period:4.1,fixtures:[
    // Three green inlays along the relic plinth, facing its diagonal.
    {...mark(facet(1,521,0),soul,34),axis:[.71,.71]},
    mark(facet(1,1504,0),soul),mark(facet(1,396,0),soul),
  ]},
  wc3_ugrv:{period:5.3,fixtures:[
    // The Graveyard_Work source is at ground zero. Use the front memorial
    // and its side skull, not a free-floating light at the world origin.
    mark(facet(1,4437,2),0x96ffc7,42,1.65),
    {...ghost(facet(1,4055,2),soul),workOnly:true},
  ]},
  wc3_uslh:{period:3.25,fixtures:[
    // SH_Work lies under the mill. Project the low processing recess only.
    {...lamp(facet(1,1189,0),0x90e76a,5,2.6,'vent',37,1.8),axis:[0,1],reach:18},
  ]},
}
