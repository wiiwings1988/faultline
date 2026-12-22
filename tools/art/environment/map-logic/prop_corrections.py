"""Scenery crosswalk corrections from the eight-map field review.

Keys are (tileset, editor doodad number), never world positions. The integer
values use the same D group * 100 + variant convention as source_table.py.
Repeated bases identify matching motifs on other ground or elevation levels.

Representative changes (source code: old variant -> replacement):
  Destination       91/212: D35-02/D35-01 scrap -> D37-03 round fan
  Andromeda            114: D39-03 spire -> D39-01 lattice tower
  The Great Evil     43–46: D36-01/02 crates -> D37-02 recessed grille
  Ash Rose          42/103: D11-02 cold crater -> D11-03 hot vent
  Lost Temple       36–38: D17-01/02 craters -> D07-01 grass
  Desert Rat        38/162: D32-02 factory -> D48-01 collapsed metal
                    39/163: D32-03 comms building -> D35-02 wreckage
                   208/217: D17-01 crater -> D14-03 ribcage
  Avant Garde II   118/119: D13-03/02 icebergs -> D18-03 cracks
  Neo Bifrost          67: D16-03 mushroom -> D18-02 cold fissure
                      127: D15-01 burrow -> D16-02 aquatic coral
"""


def apply(props):
    def put(era, codes, model):
        for code in codes:
            if code in props[era]:
                props[era][code] = model

    # Destination and Lost Temple. These two families reuse the same dry
    # ground art. Grass and flowering tufts were creating impact craters;
    # small scattered bones were being expanded into complete vertebrae.
    for era, bases in [(0, (97, 223)), (4, (32, 98))]:
        for base in bases:
            put(era, range(base, base+7), 701)
            put(era, range(base+7, base+11), 702)
            put(era, range(base+11, base+23), 1404)
            put(era, [base+16], 1401)  # jaw
        # Hollow colonies with numerous open rims, not tentacle pits.
        start = 217 if era == 0 else 92
        put(era, range(start, start+6), 1503)
        # Stump hollows are not rusty pipe debris.
        start = 247 if era == 0 else 122
        put(era, range(start, start+4), 401)
    put(0, [91, 212], 3703)  # two matching round fan housings
    put(0, [92, 93], 1003)   # weathered rock stacks, not broken machines
    put(0, [150, 151, 180, 181], 801)  # squat stone stumps
    put(0, [254], 402)
    put(4, [127], 402)  # bare branched tree
    put(4, [6, 7], 2502)  # recessed industrial entrance in the cliff
    put(4, [205, 231], 2702)  # square stepped plinth

    # Andromeda. The taller of each pair of communications towers is still
    # open steelwork. Both signs stand on two feet; neither is wall mounted.
    put(1, [10, 34, 73, 114], 3901)
    put(1, [129], 3101)
    put(1, [121, 122], 5103)  # paired short pipes
    put(1, [123, 124, 125, 126], 2201)  # exposed ducts
    put(1, [138], 4203)
    put(1, [140], 3401)  # canisters
    put(1, [154], 3001)  # lit storefront rather than an upright hatch

    # The Great Evil. Grille slots and the open service recesses are flush.
    put(2, [43, 44, 45, 46], 3702)
    put(2, [75, 76], 3702)
    put(2, [50, 51], 4501)

    # Ash Rose. The red spires are hot, including the matched high layer.
    for base in (0, 61):
        put(3, range(base, base+4), 1001)
        put(3, [base+22], 1702)
        put(3, [base+23, base+24, base+25], 1701)
        put(3, [base+42], 1103)
    put(3, [139, 140], 2501)
    put(3, [141, 142], 2502)

    # Desert Rat. The factory and communications profiles are wreckage,
    # and the smaller rusty panels are machine fragments, not bones or pits.
    for base in (0, 124):
        put(5, [base+30, base+35], 3502)
        put(5, [base+37], 3501)
        put(5, [base+38], 4801)
        put(5, [base+39], 3502)
    for base in (206, 215):
        put(5, [base], 1501)  # ring of teeth at sand level
        put(5, [base+1, base+3], 1404)
        put(5, [base+2, base+5, base+6], 1403)
        put(5, [base+4], 1402)  # long exposed spine

    # Avant Garde. Broken ice, exposed gear and collapsed plant.
    put(6, [8, 9], 2501)
    put(6, [28], 5102)
    put(6, [80, 118, 119], 1803)
    put(6, [94, 95], 4801)
    put(6, [128, 129], 1303)
    put(6, [136, 137], 3501)
    put(6, [142, 143, 192, 193], 3501)
    put(6, [144, 194], 1801)
    put(6, [157, 182], 903)
    put(6, [158, 183], 901)
    put(6, [161, 186], 302)  # living broad tree, not a bare branch

    # Neo Bifrost. Cold cracks and low reefs do not sprout mushroom crowns
    # or breathing pits. The low scatter on settled earth stays low.
    put(7, [6, 7, 134, 135], 2502)
    put(7, [8, 9, 138], 2103)
    put(7, [11, 13, 129, 130], 1402)
    put(7, [16, 17], 2002)
    put(7, [24], 1401)
    put(7, [30, 31, 67], 1802)
    put(7, [65], 804)
    put(7, [92, 93, 94, 95, 96], 803)
    put(7, [126, 127], 1602)
    put(7, [171], 901)
    put(7, [172], 903)
    put(7, [180, 151], 1801)
