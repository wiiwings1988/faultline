// Industrial paving, road seams and walkways belong to the two-zone lab.
// Margins and ruined stonework have separate, site-aware placement rules.
export const BIOMES=Object.freeze({
  jungle:{
    feature:'D23-02',
    name:'丛林·雨林遗址',land:['G02-01','G18-01','G05-02'],water:'G03-01',
    major:['D02-01','D02-02','D02-03','D52-01','D06-03','D20-01','D21-03','D26-02'],
    minor:['D06-01','D06-02','D06-03','D07-01','D07-02','D09-03','D18-01'],plants:true,
  },
  badlands:{
    name:'荒原·砾风台地',land:['G01-01','G04-01','G05-01'],water:'G03-02',
    major:['D01-01','D01-02','D01-03','D04-01','D04-02','D08-01','D08-02','D14-03','D33-01','D35-03','D20-01','D21-02'],
    minor:['D07-03','D09-02','D14-04','D07-01','D09-03','D06-01','D07-02','D17-01'],plants:true,
  },
  orbital:{
    feature:'D41-01',
    name:'太空平台·轨道前哨',land:['G10-01','G05-02','G17-01'],water:'G08-01',
    major:['D41-01','D41-02','D38-02','D39-01','D39-03','D40-01','D42-02','D45-02','D40-02','D35-01'],
    minor:['D42-03','D36-01','D35-02','D48-01','D51-03'],
  },
  facility:{
    feature:'D37-03',
    name:'室内设施·深井机库',land:['G10-01','G01-01','G05-02'],water:'G14-01',
    major:['D32-01','D32-02','D32-03','D34-03','D37-01','D38-01','D45-01','D47-01','D36-03','D31-03',
      'D34-01','D37-03','D46-01','D46-02','D22-01','D22-02'],
    minor:['D36-02','D35-03','D51-01','D37-02','D42-01','D51-02'],
  },
  volcanic:{
    feature:'D11-03',
    name:'熔岩·黑曜裂谷',land:['G16-01','G17-01','G05-02'],water:'G15-01',
    major:['D11-01','D11-02','D11-03','D08-02','D15-02','D10-01','D20-02','D08-03','D21-03'],
    minor:['D09-01','D09-02','D08-04','D11-01','D18-01','D17-02'],
  },
  desert:{
    deposits:'G22-02',
    name:'沙漠·赤砂油沼',land:['G22-01','G21-01','G23-01'],water:'G24-01',
    major:['D10-03','D10-02','D10-01','D05-02','D04-02','D14-01','D14-03','D30-03','D33-02','D47-02','D21-01','D30-01','D34-02','D30-02'],
    minor:['D05-01','D05-03','D07-03','D09-03','D14-02','D14-04','D17-03'],
  },
  glacier:{
    name:'冰原·霜脊冻湾',land:['G26-01','G26-02','G05-01'],water:'G25-01',
    major:['D03-01','D03-02','D03-03','D13-02','D13-03','D08-02','D35-04','D39-02','D21-02'],
    minor:['D13-01','D13-02','D04-01','D08-04','D09-03','D18-03'],
  },
  twilight:{
    feature:'D16-03',
    name:'暮光·星痕遗迹',land:['G27-01','G28-01','G17-01'],water:'G27-01',
    major:['D16-01','D16-02','D16-03','D26-01','D26-02','D27-03','D28-01','D28-02','D29-01','D29-03','D15-03','D15-01','D48-02'],
    minor:['D16-01','D16-03','D26-03','D09-01','D18-02','D07-02'],
  },
})
export const atlasStyles=Object.keys(BIOMES)
export function isAtlasStyle(id){return Object.hasOwn(BIOMES,id)}

export const shorePalette={
  glacier:['D13-02','D13-03'],volcanic:['D11-01','D11-03'],
  desert:['D10-01','D08-04'],badlands:['D12-01','D12-02'],
  twilight:['D16-02','D12-02'],jungle:['D12-01','D12-02'],
}

// The palettes are also the complete prefetch set for each biome. A shore
// requires real water and a ramp requires an existing traversable cut.
const grass=['E01-01','E01-02'],talus=['E02-01','E02-02']
const cliff=['E03-01','E03-02','E03-03','E03-04'],bank=['E04-01','E04-02']
const lava=['E11-01','E11-02'],fold=['E12-01','E12-02'],oil=['E13-01'],ice=['E14-01','E14-02']
export const marginGroups={
  badlands:{grass,talus,cliff,shore:bank},
  jungle:{grass,talus,cliff,shore:bank},
  twilight:{grass,cliff},
  desert:{
    deposits:'G22-02',talus,fold,shore:oil},
  glacier:{cliff,shore:ice},
  volcanic:{talus,shore:lava},
  orbital:{},facility:{},
}
export const marginPalette=Object.freeze(Object.fromEntries(
  Object.entries(marginGroups).map(([style,collection])=>[style,Object.values(collection).flat()])
))

export const kioskSign='D31-01'
export function biomeModels(style){
  const {major,minor}=BIOMES[style]
  return [...major,...minor,...(major.includes('D30-02')?[kioskSign]:[]),
    ...(shorePalette[style]??[]),...marginPalette[style]]
}
