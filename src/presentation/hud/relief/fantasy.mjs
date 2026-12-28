// The tall crests reach into the empty space between the top ribbons.
// The baker separates the two rows so even a mirrored strip stays in its row.
export const gap = 128

function frame({deck,radar,radio,skills,...rest}) {
  const lower=([l,t,r,b])=>[l,t+gap,r,b+gap]
  return {
    ...rest,height:724+gap,deck:[deck[0],deck[1],deck[2]+gap,deck[3]+gap],
    radar:lower(radar),radio:lower(radio),skills:lower(skills),
  }
}

export const fantasyFrames = {
  wc_human: frame({
    header:[40,174,838,1030,14,62,126,154], rail:[274,793], gauge:.37,
    deck:[27,2145,128,714],pitch:.603,insert:[641,894],joins:[[506,1726],[723,1710]],
    radar:[61,321,353,627],unit:[396,574],squad:[601,1077],
    radio:[1113,312,1300,590],skills:[1337,350,1797,624],orders:[1824,2107],
  }),
  wc_orc: frame({
    header:[26,182,822,1032,6,60,124,156],rail:[279,766],gauge:.36,
    deck:[35,2137,154,717],pitch:.608,insert:[731,890],joins:[[521,1692],[711,1692]],
    radar:[75,342,356,623],unit:[403,581],squad:[605,1072],
    radio:[1110,309,1295,591],skills:[1332,347,1784,620],orders:[1815,2088],
  }),
  wc_undead: frame({
    header:[29,187,836,1038,0,64,124,171],rail:[285,771],gauge:.34,
    deck:[37,2135,74,720],pitch:.61,insert:[661,850],joins:[[510,1706],[686,1692]],
    radar:[80,328,353,618],unit:[405,558],squad:[582,1054],
    radio:[1112,289,1291,590],skills:[1344,350,1803,618],orders:[1826,2089],
  }),
  wc_nightelf: frame({
    header:[20,174,828,1042,9,61,124,152],rail:[297,774],gauge:.38,
    deck:[29,2143,152,703],pitch:.605,insert:[650,923],joins:[[521,1715],[730,1722]],
    radar:[65,326,354,617],unit:[402,587],squad:[608,1078],
    radio:[1111,305,1303,585],skills:[1336,347,1801,621],orders:[1822,2113],
  }),
}
