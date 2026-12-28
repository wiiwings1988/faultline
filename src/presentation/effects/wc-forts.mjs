// The field converter emits one primitive per geoset under node zero.
// Choose the visible tier's original geoset, not its position in a filtered
// mesh list. Triangle sampling follows the same skin as the rendered surface.
const face = (node,triangle,corner) => ({kind:'triangle',node,mesh:node-1,primitive:0,triangle,corner})
const site = (period,...fixtures) => ({period,fixtures})
const candle = 0xffc061, hearth = 0xff872e, ember = 0xff5917
const lamp = (anchor,color,width,height,range,axis,reach) =>
  ({anchor,mode:'window',color,width,height,range,axis,reach})
const brazier = (anchor,color,width,height,range) =>
  ({anchor,mode:'fire',color,width,height,range})
const sigil = (anchor,color,width,height,range) =>
  ({anchor,mode:'rune',color,width,height,range})
const porch = [-.5,.866]
const eastWindow = [.91,.41]

// MDX braziers are not glTF node IDs. Retain their converted pivot in
// rig space or in the original parent joint's frame. The actor applies
// fieldModelScale to the anchor once; light dimensions are world units.
const hearthPair = (node,a,b) => [
  brazier({node,local:a},hearth,6,9,45),
  brazier({node,local:b},ember,6,9),
]

export const wcForts = {
  // Alliance. The hcas pack swaps geosets 1/3/5 on each hall upgrade.
  // Each level has its own glowing panes and a different TH_WorkGlow.
  wc3_htow:site(4.3,
    lamp(face(1,1854,1),candle,4.5,5,45,eastWindow),
    lamp(face(1,372,1),candle,4.5,5,undefined,eastWindow),
    {...lamp({node:19,local:[-1.46,17.32,7.08]},0xffd489,8,5,undefined,[-.41,.91],26),workOnly:true}),
  wc3_hkee:site(4.15,
    lamp(face(3,14994,1),candle,5,5,48,eastWindow),
    lamp(face(3,3090,1),0xffd28c,4,7,undefined,eastWindow),
    {...lamp({node:19,local:[-.13,18.62,16.16]},0xffd489,8,5,undefined,[-.38,.92],28),workOnly:true}),
  wc3_hcas:site(4.65,
    lamp(face(5,5158,1),candle,5,6,51,eastWindow),
    lamp(face(5,16530,1),0xffda89,5,8,undefined,[.85,.52]),
    {...lamp({node:19,local:[-21.52,16.60,49.23]},0xffc169,10,6,undefined,porch,28),workOnly:true}),
  // Fire_Brazier / Fire_Brazier1 on the altar, below the statue.
  wc3_halt:site(3.72,
    brazier({node:4,local:[5.98,32.19,38.38]},hearth,6,9,42),
    brazier({node:4,local:[-32.23,32.19,19.13]},hearth,6,9)),
  // A narrow band under the barracks lintel, then the interior work glow.
  wc3_hbar:site(3.85,
    lamp(face(1,12622,0),candle,5,1.7,36,porch,16),
    {...lamp({local:[-15.78,16.20,23.52]},0xffaf46,10,6,undefined,porch,24),workOnly:true}),
  wc3_hhou:site(4.48,
    {...lamp([3],candle,2.8,3.4,25,[0,1],12),offset:[0,0,1]}), // lamp_bind_jnt
  wc3_harm:site(3.27,
    lamp(face(1,12473,0),0xffae4c,6,4,36,[.54,.84],17),
    {...brazier(face(1,2560,1),hearth,4,5),workOnly:true}), // flue
  wc3_hbla:site(3.16,
    brazier({local:[27.01,10.23,36.45]},0xff7024,8,9,48)),
  // Recess between the saw support and the timber feed. Keep the static
  // light off the spinning blade and the moving lumber.
  wc3_hlum:site(4.06,
    lamp({local:[-13,21,23.5]},0xffb951,3.8,2.4,35,[-.21,.98],16)),
  // Two front cups of the four hearths on the aviary's landing platform.
  wc3_hgra:site(3.67,
    brazier({local:[-20.02,31.46,20.30]},hearth,3.2,5,30),
    brazier({local:[-7.47,31.46,13.90]},hearth,3.2,5),
    brazier({local:[-30.73,31.46,4.08]},hearth,3.2,5)),
  wc3_hars:site(4.7,
    sigil(face(1,6012,0),0x75caff,5,7,40),
    sigil(face(1,5061,0),0x8ddaff,4,6),
    {...sigil({local:[0,104.31,0]},0x99e2ff,9,9),workOnly:true}),
  wc3_hvlt:site(4.92,
    sigil([4],0x85dcff,7,7,45), // AV_Stand, cube_bind_jnt
    sigil(face(1,13582,0),0x9fdcff,7,2)),
  // Four different tower geosets share hatw.glb. The scout and guard
  // lights sit within the open lookout, and never track a weapon joint.
  wc3_hwtw:site(4.14,lamp({local:[3.8,65.3,16.4]},candle,2.5,3,23,[0,1])),
  wc3_hgtw:site(4.02,lamp({local:[3.3,75,10]},candle,3.4,3,26,[0,1])),
  wc3_hctw:site(3.51,lamp(face(5,5766,0),hearth,2.1,2.9,23,[-.42,.91])),
  wc3_hatw:site(3.86,
    sigil([21],0x7bdfff,7,8,37),
    sigil(face(6,6820,2),0x85e2ff,3,4)),

  // Horde. The first Great Hall has a hide doorway, not the upgraded
  // towers' bowls. Both upper levels use their own emitter pair on bone 7.
  wc3_ogre:site(3.41,
    lamp({local:[-22,11,35]},hearth,6,2.5,41,porch,19),
    {...brazier({local:[-23.83,37.38,40.68]},ember,8,8),workOnly:true}),
  wc3_ostr:site(3.5,...hearthPair(7,[-20.71,48.95,78.23],[-55.85,48.95,57.52])),
  wc3_ofrt:site(3.62,...hearthPair(7,[-22.92,46.82,71.08],[-55.06,47.82,51.04])),
  wc3_oalt:site(3.32,
    brazier({local:[30.13,57.37,-13.75]},ember,7,10,48),
    brazier({local:[-17.76,57.37,-28.77]},hearth,7,10),
    sigil(face(1,7403,2),0xff6e23,3.5,4.5)),
  wc3_obar:site(3.03,
    lamp({local:[-23,10,29]},hearth,5,2.8,36,[-.64,.77],17),
    {...lamp({local:[-21.8,13.41,25.09]},ember,8,7,undefined,[-.64,.77],22),workOnly:true}),
  wc3_obea:site(3.34,
    lamp({local:[11,20,41]},0xff832c,6,5,38,[.45,.89],15)), // inside the cage bars
  wc3_ofor:site(2.94,
    brazier({local:[29.51,3.59,14.31]},ember,7,8,39),
    lamp(face(1,4695,0),0xff932d,4,5,undefined,[-.29,.96])),
  wc3_osld:site(4.33,
    {...lamp(face(1,4411,1),hearth,4,2,29,[1,0],16),offset:[.5,-2,0]}), // opening beneath east hide
  wc3_otrb:site(3.64,
    lamp({local:[10,19,19]},0xff732b,3.6,2.4,24,[.45,.89],11)), // gap between the burrow tusks
  wc3_otto:site(3.18,
    brazier({local:[8.56,10.01,34.52]},hearth,5,8,37),
    brazier({local:[-36.26,10.01,-2.08]},ember,5,8)),
  wc3_ovln:site(4.2,
    sigil(face(1,17572,2),0xd66fff,3,4,27),
    sigil(face(1,17690,1),0xb9ef62,3,3)),
  wc3_owtw:site(3.77,
    lamp({local:[13,61,16]},hearth,3.1,3.4,28,[.63,.78])), // between raised timber rails
}
