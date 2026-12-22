"""Generate the updated population/livability economy map, preserving the v0.3 visual grammar."""
from render_economy_maps import Map, COLORS, INK, MUTED, CROSS, FEEDBACK
from render_frontier_v03 import draw_industry, draw_power, draw_military

HEIGHT = 4130


class FrontierV4(Map):
    def panels(self):
        panels = [
            (150, 930, "01  宜居住区、公共服务与实际移民", "居住与环境容量 → 人口意愿 → 航班接驳 → 真实入住"),
            (1100, 490, "02  净水、异星生态与生物工业", "多条原料来源汇入共有库存，再分流至民生、工程与能源"),
            (1610, 702, "03  矿产、原位建造、回收与精密制造", "长期矿产与有限遗址资源产生可替代供给"),
            (2332, 682, "04  多源能源、天气窗口、燃料与储能", "可预测的风光生产机会；电力与战备竞争燃料"),
            (3034, 692, "05  军工、工程与民用产业的材料竞争", "实物军备长期服务守城、小队、工程和工业升级"),
            (3746, 320, "06  人力、交通、探索与战争反馈", "人口发展和小队开拓新增生产能力、资源及安全空间"),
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

    def translated_panel(self, draw, y_offset):
        layers=(self.edges,self.nodes,self.notes)
        starts=tuple(len(layer) for layer in layers)
        draw(self)
        for layer,start in zip(layers,starts):
            panel=layer[start:]
            layer[start:]=[f'<g transform="translate(0,{y_offset})">',*panel,'</g>']


def render():
    m=FrontierV4("Frontier Defense  经营关系图 v0.4",
                 "宜居殖民地、人口增长与跨产业发展 • 科幻殖民地讨论稿",
                 [("15","类实际库存商品"),("3","种住区发展层级候选"),("4","类供电方式")],
                 height=HEIGHT)
    # 01. Living space, services, population and orbital landing.
    m.label(70,249,"住区扩容与进阶（当前入住不重置）",20,INK,650)
    m.label(1640,249,"可安置能力",20,INK,650)
    m.node("v4_build",70,270,200,80,"goods","结构建材","基础建设")
    m.node("v4_h1",310,270,290,80,"building","标准居住舱","8床位（起调候选）")
    m.node("v4_h2",660,270,320,80,"building","居住社区","12床位；建材／合金＋服务")
    m.node("v4_h3",1040,270,405,80,"building","高密／耐候住区","16床位；复材／合金／精密件")
    m.node("v4_beds",1520,270,270,80,"state","物理床位容量","每种住区实际提供")
    m.node("v4_capacity",1848,270,267,80,"state","可新增安置名额","取床位／环控较低值再扣除")
    m.chain("v4_build","v4_h1")
    m.edge("v4_h1","v4_h2","cross")
    m.edge("v4_h2","v4_h3","cross")
    m.edge("v4_h3","v4_beds","feedback")
    m.edge("v4_beds","v4_capacity","feedback")
    for key in ["v4_h1","v4_h2"]:
        point=m.port(key,"b")
        m.line([point,(point[0],367)],"feedback",False)
    m.line([(455,367),(1655,367),m.port("v4_beds","b")],"feedback")
    m.label(70,392,"初始中枢内置基础生活设备、初始人口与基本环控；新增住区需要对应环境服务。",18,MUTED)
    m.node("v4_waterpower",70,410,245,67,"goods","净水 ＋ 电力","实际运行投入")
    m.node("v4_env",360,410,260,67,"building","环境保障站","接入住区")
    m.node("v4_envcap",675,410,345,67,"state","环控覆盖与服务名额","耐候住区可降低负荷")
    m.chain("v4_waterpower","v4_env","v4_envcap")
    m.edge("v4_envcap","v4_capacity","feedback",a="r",b="b",via=[(1981.5,443.5)])
    m.node("v4_climate",1080,470,1035,63,"use","环境适配：冰原地热余热，风沙／腐蚀环境耐候复材","保护/环控能力决定新增安全入住空间；供电与用水的实际效率有所差别",size=24)
    # Optional services, each creates a tangible benefit.
    m.label(70,509,"可发展公共服务",20,INK,650)
    rows=[
        (535,"med",("goods","医疗物资"),("building","医务站"),("state","社区医护","与小队／守军伤员竞争")),
        (619,"community",("goods","精密元件＋电力","服务人员"),("building","社区与技术中心"),("state","社区／技术服务","通讯、训练与公共生活")),
        (703,"access",("use","道路、守军、工事"),("building","交通及安全布局"),("state","岗位可达与安全","有实际空岗可加速迁入")),
    ]
    suff=[]
    for y,key,a,b,c in rows:
        suff.append(m.row(y,"v4_"+key,[a,b,c],xs=[70,360,675],widths=[245,260,345],h=68)[-1])
    m.node("v4_affinity",1090,568,310,110,"state","殖民地吸引力","有效服务、岗位与安全\n各自提供实际附加回报",size=26)
    m.bus(suff,"v4_affinity",1051,"feedback")
    m.node("v4_waiters",1460,585,300,80,"state","候船居民","随宜居度累积")
    m.edge("v4_affinity","v4_waiters","feedback")
    m.node("v4_skillcap",1810,585,305,80,"state","专业资格","训练／招募；人口子集")
    m.edge("v4_community2","v4_skillcap","feedback",a="b",b="b",
           via=[(847.5,695),(1962.5,695)])
    m.label(70,794,"轨道接驳：共享运力与真实人口入驻",20,INK,650)
    m.node("v4_portmaterials",70,820,260,68,"goods","建材＋合金／精密件")
    m.node("v4_port",375,820,230,68,"building","轨道接驳港","可扩建或修复旧港")
    m.node("v4_transportcap",650,820,230,68,"state","每班共享运力","按策略自动分配")
    m.chain("v4_portmaterials","v4_port","v4_transportcap")
    m.node("v4_passenger",930,802,220,68,"state","本班客运位")
    m.node("v4_cargo",930,890,220,64,"state","本班货运位")
    m.edge("v4_transportcap","v4_passenger","feedback",via=[(903,854),(903,836)])
    m.edge("v4_transportcap","v4_cargo","feedback",via=[(903,854),(903,922)])
    m.node("v4_arrivalplan",1210,802,395,68,"state","空位、候船、客运位","取三者最低，预留安置名额",size=23)
    m.edge("v4_passenger","v4_arrivalplan","feedback")
    m.edge("v4_waiters","v4_arrivalplan","feedback",a="b",b="t",via=[(1610,780),(1407.5,780)])
    m.edge("v4_capacity","v4_arrivalplan","feedback",a="r",b="t",via=[(2130,310),(2130,780),(1407.5,780)])
    m.node("v4_landing",1660,802,220,68,"building","实际航班抵达","接驳、入住")
    m.node("v4_population",1918,802,197,68,"state","常住人口")
    m.chain("v4_arrivalplan","v4_landing","v4_population",kind="feedback")
    m.node("v4_contract",1210,890,395,64,"use","有限货物合同／盈余交换","与移民争夺本班运力")
    m.node("v4_stocks",1660,890,455,64,"warehouse","工业／整备物资库存","实际卸货；不重复结算")
    m.edge("v4_cargo","v4_contract","feedback")
    m.edge("v4_contract","v4_stocks")
    m.node("v4_rescue",70,925,535,66,"use","小队救援 / 护送 → 安全接收与安置","实际抵达且可入驻的人员才计入人口")
    m.edge("v4_rescue","v4_population","feedback",a="b",b="r",
           via=[(337.5,1016),(2145,1016),(2145,836)])
    m.label(70,1055,"人口增量来自实际抵达；待业、在岗与服役共用同一人口账，专业资格属于该人口的子集。",21,CROSS,650)

    # 02. Biological and water industrial routes, without a food economy.
    m.label(70,1195,"自然环境与多源原料",20,INK,650)
    m.label(1160,1195,"生物质的三种工业去向",20,INK,650)
    m.node("b_water_src",70,1218,200,54,"nature","地下水／冰层")
    m.node("b_waterplant",310,1218,200,54,"building","净化取水站")
    m.node("b_air",70,1288,200,54,"nature","潮湿大气")
    m.node("b_cond",310,1288,200,54,"building","大气冷凝站")
    m.node("b_waterstock",550,1248,205,64,"goods","净水","共享库存")
    m.chain("b_water_src","b_waterplant")
    m.chain("b_air","b_cond")
    m.edge("b_waterplant","b_waterstock",via=[(530,1245),(530,1280)])
    m.edge("b_cond","b_waterstock",via=[(530,1315),(530,1280)])
    m.node("b_wateruse",810,1248,305,64,"use","环控、药品及高效冶炼","共享净水与电力")
    m.edge("b_waterstock","b_wateruse","cross")
    paths=[
        (1360,"plants",[("nature","异星植株／菌丝"),("building","生物采集站"),("goods","生物质")]),
        (1430,"org",[("nature","适宜生物组织"),("building","生物资源站"),("goods","生物质")]),
        (1500,"culture",[("goods","净水＋电力"),("building","生物培养站"),("goods","生物质")]),
    ]
    for y,key,pairs in paths:
        m.row(y,"b_"+key,pairs,xs=[70,310,550],widths=[200,200,205],h=54)
    m.node("b_biomass",845,1408,225,95,"goods","生物质","三类来源共享库存")
    m.bus(["b_plants2","b_org2","b_culture2"],"b_biomass",800,"cross")
    for y,k,title,resource,outcome,sub in [
        (1328,"med","制药工坊","医疗物资","居民医务／伤员恢复","＋净水"),
        (1410,"comp","复材加工厂","生物复材","居住防护、耐候与轻型工程","＋结构建材"),
        (1492,"fuel","生物炼制站","燃料","发电机组与特殊战备",None),
    ]:
        m.node("b_f_"+k,1190,y,275,65,"building",title,sub)
        m.node("b_g_"+k,1507,y,240,65,"goods",resource)
        m.node("b_u_"+k,1790,y,325,65,"use",outcome,size=23)
        m.edge("b_biomass","b_f_"+k,"cross",via=[(1132,1455.5),(1132,y+32.5)])
        m.chain("b_f_"+k,"b_g_"+k,"b_u_"+k)
    m.label(70,1578,"生态的生产价值体现为工业材料、公共服务、能源及战备的竞争，基础供给由居住系统承担。",19,CROSS,650)

    # Preserve the fully documented industrial / energy / military graph and its node grammar.
    m.translated_panel(draw_industry,598)
    m.translated_panel(draw_power,598)
    m.node("v4_weather",70,2968,630,39,"state","天气预测：日照／持续风势／风暴保护",size=21)
    m.node("v4_weatherout",760,2968,765,39,"use","富余电力优先增产、储能或战备",size=21)
    m.edge("v4_weather","v4_weatherout","feedback")
    m.node("v4_weatherfuture",1585,2968,530,39,"state","储能与备用电源自动调峰",size=21)
    m.edge("v4_weatherout","v4_weatherfuture","feedback")
    m.translated_panel(draw_military,648)

    # 06. Include the closed population / resources / exploration loops.
    m.node("loop_pop",70,3842,260,62,"state","常住人口")
    m.node("loop_jobs",375,3818,280,66,"state","待业／在岗／资格","技术人员为实际人口子集")
    m.node("loop_troops",375,3894,280,66,"use","待业＋装具→服役","普通士兵继续占常住名额")
    m.node("loop_goods",715,3818,380,66,"building","自动产业与高级工艺","一般劳力、资格、能源、物流")
    m.node("loop_defense",715,3894,380,66,"use","守军、工程及安全空间","保护港口和资源点")
    m.node("loop_settle",1155,3818,960,66,"use","真实工业产出 → 住区、环控、医疗、培训、接驳及新产能",
           "更多安全宜居空间与就业机会推动新一轮人口和工业增长",size=23)
    m.node("loop_discovery",1155,3894,960,66,"use","英雄探索、救援、遗址修复、战后回收",
           "发现新资源点、设备、人员；有限异常样品可开启二代装置候选",size=23)
    m.edge("loop_pop","loop_jobs","feedback",via=[(350,3873),(350,3851)])
    m.edge("loop_pop","loop_troops","feedback",via=[(350,3873),(350,3927)])
    m.edge("loop_jobs","loop_goods","feedback")
    m.edge("loop_troops","loop_defense")
    m.edge("loop_goods","loop_settle","cross")
    m.edge("loop_defense","loop_discovery","feedback")
    m.edge("loop_discovery","loop_settle","feedback",a="r",b="r",
           via=[(2135,3927),(2135,3851)])
    m.node("loop_transmat",70,3975,450,64,"goods","建材／合金／重型部件")
    m.node("loop_trans",575,3975,620,64,"building","道路、桥梁、自动货运站、接驳设备")
    m.node("loop_transport",1250,3975,865,64,"state","可靠物流与实际仓储吞吐 → 产业、港口及远端工程")
    m.chain("loop_transmat","loop_trans","loop_transport",kind="cross")
    return m.save("frontier-defense-economy-v0.4","15类商品完整讨论方案；住区床位与相关投入为纸面起调候选")

if __name__=="__main__":
    print(render())
