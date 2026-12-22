"""Render the v0.3 economy network with the same visual grammar as the prior comparison."""
from render_economy_maps import Map, COLORS, INK, MUTED, CROSS, FEEDBACK

HEIGHT = 3775


class FrontierV3(Map):
    def panels(self):
        panels = [
            (150, 842, "01  生态、水资源、生活与生物工业", "独立资源来源汇入共同库存；生物质流向四大产业"),
            (1012, 702, "02  矿产、原位建造、回收与精密制造", "长期矿产与有限遗址资源产生可替代供给"),
            (1734, 632, "03  多源能源、燃料与储能", "地形、投入与时间条件不同；供能与战备竞争燃料"),
            (2386, 692, "04  军工、工程与民用产业的材料竞争", "实物军备长期服务守城、小队、工程和工业升级"),
            (3098, 618, "05  人口、物流、探索与战争反馈", "居民、产业和小队共同开拓新的生产地点"),
        ]
        for y,h,title,sub in panels:
            self.rect(self.parts,40,y,2120,h,"#FFFFFF","#D8E2E3",22,stroke_width=2)
            self.text(self.parts,68,y+47,title,32,weight=700)
            self.text(self.parts,2128,y+45,sub,21,MUTED,anchor="end")
            self.parts.append(f'<path d="M68 {y+65}H2132" stroke="#DFE6E6" stroke-width="1.6"/>')
        self.text(self.parts,63,HEIGHT-27,"图例",19,MUTED,weight=700)
        for i,(kind,label) in enumerate([
            ("nature","资源来源"),("building","生产／服务建筑"),("goods","实体物料"),
            ("warehouse","仓储"),("state","人口／能力"),("use","消费／战争用途"),("future","未来候选"),
        ]):
            x=130+200*i
            fill,stroke,_=COLORS[kind]
            self.rect(self.parts,x,HEIGHT-50,30,24,fill,stroke,5,dash=kind=="future")
            self.text(self.parts,x+41,HEIGHT-30,label,17,MUTED)
        for x,kind,label in [(1555,"flow","物流／生产"),(1745,"feedback","能力／反馈"),(1946,"cross","资源竞争")]:
            self.line([(x,HEIGHT-38),(x+53,HEIGHT-38)],kind=kind,layer=self.parts)
            self.text(self.parts,x+66,HEIGHT-30,label,17,MUTED)

def draw_industry(m):
    # 02. Mining and recycling.
    m.label(70,1112,"矿产与旧工业地点",20,INK,650)
    m.label(550,1112,"工业原料",20)
    m.label(1080,1112,"材料成品",20)
    m.label(1660,1112,"共享仓储与设施选择",20)
    rows2=[
        (1140,"rock",[("nature","岩矿区"),("building","岩矿采掘站"),("goods","建筑岩矿"),("building","建材加工厂"),("goods","结构建材")]),
        (1220,"metal",[("nature","金属矿脉"),("building","金属采掘站"),("goods","金属矿"),("building","合金冶炼厂","可选净水提效"),("goods","工业合金")]),
        (1300,"crystal",[("nature","晶质矿脉"),("building","晶矿采掘站"),("goods","晶质矿"),("building","精密装配工坊","＋工业合金"),("goods","精密元件")]),
    ]
    for y,prefix,items in rows2:
        m.row(y,prefix,items,xs=[70,310,550,790,1080],widths=[200,200,200,235,205],h=64)
    m.node("soil",70,1380,200,64,"nature","可利用局地岩土")
    m.node("print",310,1380,200,64,"building","原位打印站","高电耗、就地制造")
    m.node("localmaterial",550,1380,200,64,"goods","结构建材")
    m.chain("soil","print","localmaterial")
    m.node("salvagesource",70,1460,200,64,"nature","废墟／机械残骸","有限物料")
    m.node("salvage",310,1460,200,64,"building","回收拆解站")
    m.node("salvagematerial",550,1460,200,64,"goods","回收料","记录实际材质")
    m.node("sort",790,1460,235,64,"building","分拣回收工坊")
    m.node("recover",1080,1460,330,64,"goods","建材／合金／精密元件","按残骸材质产出")
    m.chain("salvagesource","salvage","salvagematerial","sort","recover")
    m.node("stock",1680,1190,435,230,"warehouse","工业货场","净水、建筑岩矿、金属矿、晶质矿\n挥发原料、回收料、生物质\n结构建材、工业合金、生物复材\n精密元件、燃料（12类）",size=27)
    m.bus(["rock4","metal4","crystal4","recover"],"stock",1600)
    m.edge("localmaterial","stock","cross",via=[(1530,1412),(1530,1305)])
    m.label(790,1400,"地貌与能耗换取前线运输缩短",18,CROSS,600)
    m.node("found",70,1560,410,86,"nature","完整旧设备或工业设施","小队发现后确定可修复性及回收量")
    m.node("decision",535,1560,230,86,"state","工程选择","同一设施一次占用")
    m.node("repair",830,1545,340,62,"building","投入建材／合金／元件修复")
    m.node("dismantle",830,1625,340,62,"building","拆解设备")
    m.node("repairresult",1225,1545,380,62,"use","原址生产或模块化迁移部署")
    m.node("salvaged",1225,1625,380,62,"goods","回收料／精密元件")
    m.node("choicecost",1680,1545,435,142,"use","持续工业能力 / 当前库存","保留生产点需保护及供料\n拆解使设备失去原功能")
    m.edge("found","decision","feedback")
    m.edge("decision","repair","cross",via=[(790,1603),(790,1576)])
    m.edge("decision","dismantle","cross",via=[(790,1603),(790,1656)])
    m.chain("repair","repairresult")
    m.chain("dismantle","salvaged")
    m.bus(["repairresult","salvaged"],"choicecost",1642,"cross")
    m.label(70,1700,"稳定开采、就地打印、有限回收共同供应工业建设。",20,CROSS,650)


def draw_power(m):
    # 03. Power, fuel and storage.
    m.label(70,1830,"能源资源与发电设施",20,INK,650)
    m.label(1165,1830,"燃料库存与供能调节",20)
    powerrows=[
        (1860,"basepower",[("building","殖民指挥中心"),("building","基础独立电源"),("state","小规模稳定电力")]),
        (1938,"renew",[("nature","日照／适宜风场"),("building","风光发电设施"),("state","低用工、波动电力")]),
        (2016,"geo",[("nature","地热断层"),("building","地热站"),("state","点位稳定电力")]),
    ]
    for y,prefix,items in powerrows:
        m.row(y,prefix,items,xs=[70,310,550],widths=[200,200,250],h=64)
    m.node("powernet",1200,1879,300,150,"state","基地供电容量","自动接入常态电源\n必要时储能及燃料调峰",size=28)
    m.bus(["basepower2","renew2","geo2"],"powernet",1130,"feedback")
    m.node("powered",1560,1879,555,150,"building","全部生活、物流、工业与防御设施","优先保障生活及基础物流\n高耗电产业及特殊防御按目标分配",size=26)
    m.edge("powernet","powered","feedback")
    m.row(2105,"volatile",[("nature","挥发物矿床","碳氢／气田"),("building","挥发物采集站"),("goods","挥发原料"),("building","燃料炼制站")],xs=[70,310,550,810],widths=[200,200,200,205],h=64)
    m.node("biomassfuel",70,2185,200,64,"goods","生物质")
    m.node("biofactory",310,2185,200,64,"building","生物炼制站")
    m.node("fuel",1060,2134,195,86,"goods","燃料","两种原料路线")
    m.chain("biomassfuel","biofactory")
    m.edge("biofactory","fuel","cross",via=[(1025,2217),(1025,2177)])
    m.edge("volatile3","fuel",via=[(1036,2137),(1036,2177)])
    m.node("dispatch",1305,2105,220,64,"building","燃料发电机组")
    m.node("battlefuel",1305,2190,220,64,"use","燃烧防御／工程","批次战备整备")
    m.node("fuelresult",1575,2138,540,116,"use","能源保障与特殊战备","燃料的储备、分配与消耗相互竞争\n普通车辆保持简化自动保障")
    m.edge("fuel","dispatch","cross",via=[(1280,2177),(1280,2137)])
    m.edge("fuel","battlefuel","cross",via=[(1280,2177),(1280,2222)])
    m.edge("dispatch","powernet","feedback",a="t",b="b",via=[(1415,2065),(1350,2065)])
    m.bus(["dispatch","battlefuel"],"fuelresult",1548,"cross")
    m.node("batteryinput",70,2280,420,62,"goods","合金＋精密元件＋指定重型部件")
    m.node("battery",550,2280,520,62,"building","储能设施 / 移动电源","实际蓄能及有限放电")
    m.node("peak",1130,2280,395,62,"state","补峰与前线临时供电")
    m.node("overwork",1585,2280,530,62,"use","高耗能生产及预警期重型设施")
    m.chain("batteryinput","battery","peak","overwork",kind="cross")
    m.label(80,2356,"储能和燃料调峰采用自动调度，合成／发电存在真实能量损耗。",17,MUTED,550)


def draw_military(m):
    # 04. Material allocation, military equipment and engineering.
    m.label(70,2485,"共有物料与加工",20,INK,650)
    m.label(1230,2485,"两类军备成品及真实用途",20)
    m.node("bmat",70,2510,230,62,"goods","结构建材")
    m.node("amat",70,2590,230,62,"goods","工业合金")
    m.node("common",355,2510,430,62,"use","住宅、工厂、道路、墙体及维修")
    m.node("heavycivil",355,2590,430,62,"use","重工业、发电、精密制造")
    m.edge("bmat","common","cross")
    m.edge("amat","heavycivil","cross")
    m.node("milreq",850,2545,270,74,"goods","建材 ＋ 合金","同一库存")
    m.node("factory",1180,2545,190,74,"building","军工坊","自动订单")
    m.node("kit",1430,2510,205,62,"goods","步兵装具")
    m.node("heavy",1430,2590,205,62,"goods","重型部件")
    m.node("armkit",1680,2510,220,62,"warehouse","整备库 · 装具")
    m.node("armheavy",1680,2590,220,62,"warehouse","整备库 · 重件")
    m.node("troops",1945,2488,170,86,"use","守军／小队","兵营：装具\n＋待业居民",size=23)
    m.node("heavycivilout",1945,2583,170,54,"use","民用重工","机组／运输",size=20)
    m.node("heavydefense",1945,2645,170,54,"use","重型防御","重炮／工事",size=20)
    m.edge("milreq","factory","cross")
    m.edge("factory","kit",via=[(1400,2582),(1400,2541)])
    m.edge("factory","heavy",via=[(1400,2582),(1400,2621)])
    m.chain("kit","armkit","troops")
    m.chain("heavy","armheavy")
    m.edge("armheavy","heavycivilout","cross",via=[(1922,2621),(1922,2610)])
    m.edge("armheavy","heavydefense","cross",via=[(1922,2621),(1922,2672)])
    m.label(70,2698,"高级材料产生的生活、工业与军事分流",20,INK,650)
    # Three explicit branching use cases with shared labels instead of duplicate production.
    def split(y,key,material,civil,military,facility_civil=None,facility_military=None):
        m.node(key,70,y,230,76,"goods",material)
        m.node(key+"c",380,y,790,76,"use",civil,facility_civil)
        m.node(key+"m",1270,y,845,76,"use",military,facility_military)
        m.edge(key,key+"c","cross")
        m.edge(key,key+"m","cross",a="b",b="b",via=[(185,y+91),(1692.5,y+91)])
    split(2720,"composite","生物复材","民生与工业：耐候／耐蚀结构","防守与探索：轻质工程板／护具",
          "合适环境和部署场景的工程选择","轻型移动工事、特殊环境适配")
    split(2825,"precision","精密元件","产业与能源：自动化、储能及效率升级","防御与探索：感测、预警及先进装备",
          "与工业合金共同投入高端设施","与军工及工程需求竞争")
    split(2930,"medical","医疗物资","社区医务：居民健康与吸引力","小队与守军：自动休整时加速恢复",
          "医务站使用实际库存提供服务","伤员恢复、远征连续性")
    m.label(70,3050,"整备物资库：医疗物资、步兵装具、重型部件；燃料与精密件等保存在工业货场。",19,MUTED)


def render():
    m=FrontierV3("Frontier Defense  经营关系图 v0.3",
                 "多样化异星资源与生产分支 • 科幻殖民地讨论稿",
                 [("18","类实际库存商品"),("5","条食品获取路径"),("4","类供电方式")],
                 height=HEIGHT)
    # 01. Lifestyle and biological material routes.
    m.label(70,250,"自然资源入口",20,INK,650)
    m.label(550,250,"产物与原料",20)
    m.label(1095,250,"跨产业分流",20,INK,650)
    widths=[200,200,210]
    xs=[70,310,550]
    m.node("waterground",70,272,200,62,"nature","地下水／冰层")
    m.node("watertreat",310,272,200,62,"building","净化取水站")
    m.node("air",70,350,200,62,"nature","潮湿大气")
    m.node("condenser",310,350,200,62,"building","大气冷凝站","较高电耗")
    m.node("water",550,301,210,82,"goods","净水","同一库存")
    m.edge("waterground","watertreat")
    m.edge("air","condenser")
    m.edge("watertreat","water",via=[(531,303),(531,342)])
    m.edge("condenser","water",via=[(531,381),(531,342)])
    rows=[
        (444,"gather",("nature","可食植株／菌群"),("building","采集站"),("goods","鲜食","副产：生物质")),
        (521,"hunt",("nature","可食野生兽群"),("building","狩猎站"),("goods","蛋白食物","副产：生物质")),
        (598,"hydro",("goods","净水"),("building","水培温室"),("goods","鲜食","低耗、稳定")),
        (675,"breed",("nature","驯养种群＋补给","净水＋生物质"),("building","养殖舱"),("goods","蛋白食物","稳定、喂养投入")),
        (752,"culture",("goods","净水＋电力"),("building","生物培养站"),("goods","生物质","工业培养")),
    ]
    for y,prefix,a,b,c in rows: m.row(y,prefix,[a,b,c],xs=xs,widths=widths,h=65)
    m.node("foodstore",840,475,220,145,"warehouse","生活储备库","鲜食、蛋白食物\n标准口粮")
    m.bus(["gather2","hunt2","hydro2","breed2"],"foodstore",800)
    m.node("eating",1130,272,415,84,"use","常住人口日常消费","食品储备、品类与生活品质")
    m.node("attraction",1625,272,490,84,"state","吸引力与人口迁入","更多生产岗位和军备人员")
    m.line([(900,475),(900,314),m.port("eating","l")],"feedback")
    m.edge("eating","attraction","feedback")
    m.node("bio",1040,667,225,105,"goods","生物质","采集、狩猎副产\n及工业培养")
    m.edge("culture2","bio","cross",via=[(1000,784.5),(1000,719.5)])
    m.node("wildbio",825,641,170,64,"goods","生物质","采集／狩猎副产",size=21)
    m.edge("wildbio","bio","cross",via=[(1020,673),(1020,719.5)])
    # Each processor converts the shared biomass stock into a differentiated output.
    outputs=[
        (430,"ration","营养合成站","标准口粮","食品储备与人口"),
        (533,"med","制药工坊","医疗物资","社区诊疗与伤员恢复"),
        (636,"composite","复材加工厂","生物复材","护具、耐蚀及轻型工程"),
        (739,"biofuel","生物炼制站","燃料","机组、特殊工程及防御"),
    ]
    for y,key,facility,goods,use in outputs:
        m.node(key+"f",1355,y,220,72,"building",facility,
               "＋少量净水" if key=="med" else "＋结构建材" if key=="composite" else None)
        m.node(key+"g",1620,y,205,72,"goods",goods)
        m.node(key+"u",1870,y,245,72,"use",use,size=22)
        m.edge("bio",key+"f","cross",via=[(1305,719.5),(1305,y+36)])
        m.chain(key+"f",key+"g",key+"u")
    m.edge("rationg","foodstore","cross",a="t",b="t",via=[(1722.5,399),(950,399)])
    m.annotation(70,850,2045,86,
        "不同入口：野外获取快、受生态分布与安全条件限制；种植／养殖稳定；工业合成高投入、高能耗、高密度。\n"
        "净水来源可替代；生物质是共用库存，在人口、医药、复合材料与燃料之间形成实际竞争。")
    m.label(70,963,"同名商品共用库存；采集和狩猎的副产量来自实际资源消耗。",21,CROSS,650)

    draw_industry(m)
    draw_power(m)
    draw_military(m)

    # 05. Population, trade, exploration and combat.
    m.node("food",70,3205,350,88,"use","生活消费、医务","食品库存、多品类及品质\n医疗及社区服务")
    m.node("attract",475,3205,195,88,"state","吸引力","供给充足时迁入")
    m.node("housing",475,3310,195,62,"building","住宅","居住容量")
    m.node("settle",735,3214,190,70,"state","新居民")
    m.node("available",980,3214,195,70,"state","待业人员")
    m.node("labor",1235,3173,210,70,"state","自动就业","民用／物流")
    m.node("soldier",1235,3300,210,78,"use","募兵及服役","常住人口与补给")
    m.node("industries",1500,3173,285,70,"building","各产业及物流","劳工、电力与物料")
    m.node("defense",1500,3300,285,78,"use","守军与工事","保全资源与交通")
    m.node("safe",1845,3300,270,78,"state","新的安全空间","开放生产区域")
    m.edge("food","attract","feedback")
    m.edge("housing","settle","feedback",via=[(702,3341),(702,3249)])
    m.edge("attract","settle","feedback")
    m.edge("settle","food","feedback",a="t",b="t",via=[(830,3190),(245,3190)])
    m.label(362,3184,"人口增长 → 更高消费",17,FEEDBACK,600)
    m.edge("settle","available","feedback")
    m.edge("available","labor","feedback",via=[(1205,3249),(1205,3208)])
    m.edge("available","soldier","feedback",via=[(1205,3249),(1205,3339)])
    m.edge("labor","industries","feedback")
    m.edge("soldier","defense")
    m.edge("defense","safe","feedback")
    m.edge("safe","industries","feedback",a="t",b="r",via=[(1980,3208)])
    m.node("squad",70,3425,350,78,"use","英雄小队探索＋战后回收","发现资源点、设备、蓝图与敌情")
    m.node("discover",475,3425,330,78,"state","新的可利用资源与设施","开发、修复、拆解或迁移")
    m.node("unlock",860,3425,335,78,"building","产业与工程方案","改变经营路线和防线")
    m.node("anomaly",1250,3425,425,78,"future","第四文明衍生有限装置","异常样本＋合金／精密元件")
    m.node("field",1730,3425,385,78,"future","局部工程／感知／防御能力","可部署、关机中止")
    m.edge("squad","discover")
    m.edge("discover","unlock","cross")
    m.edge("unlock","anomaly","feedback")
    m.edge("anomaly","field","feedback")
    m.node("logmat",70,3535,350,67,"goods","建材／合金／重型部件")
    m.node("loginfra",475,3535,520,67,"building","道路、桥梁、自动货运站及机组升级")
    m.node("logistics",1050,3535,455,67,"state","实际运输与仓储周转","车队、装卸、通路及距离")
    m.node("loguses",1560,3535,555,67,"use","各产业供料与远端工程","保护通路、提高建设效率")
    m.chain("logmat","loginfra","logistics","loguses",kind="cross")
    m.label(70,3640,"图中实物均对应共享库存。小队发现、旧设备、稀有异常样品为地点或有限发现项，不是通用商品。",20,CROSS,650)
    m.label(70,3680,"地貌差异：湿地—生态工业　　冰原矿带—地热重工　　荒漠—风光及原位打印　　旧港口—回收与设施修复",20,MUTED,550)
    return m.save("frontier-defense-economy-v0.3","完整讨论方案；初轮验证只选少数新路径，图例同上一版")

if __name__ == "__main__":
    print(render())
