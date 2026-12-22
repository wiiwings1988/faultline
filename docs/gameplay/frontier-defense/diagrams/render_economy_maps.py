"""Generate the two editable economy relationship maps for the design documents."""
from pathlib import Path
from html import escape

OUT = Path(__file__).resolve().parent
W, H = 2200, 2250
COLORS = {
    "nature": ("#E7F1E3", "#69945F", "#2A5836"),
    "building": ("#E6EFF7", "#7B9DB4", "#254E6B"),
    "goods": ("#FFF1D3", "#CEA35B", "#74490E"),
    "warehouse": ("#FDE2B0", "#B88632", "#67440F"),
    "state": ("#EAE3F5", "#9A83BC", "#523D7C"),
    "use": ("#F8E2D6", "#C78F71", "#824326"),
    "future": ("#F0F2F4", "#A6B1B8", "#52616B"),
}
INK = "#233544"
MUTED = "#536675"
FLOW = "#647D8C"
FEEDBACK = "#8869AB"
CROSS = "#B87833"


class Map:
    def __init__(self, title, subtitle, metrics, height=H):
        self.parts = []
        self.edges = []
        self.nodes = []
        self.notes = []
        self.boxes = {}
        self.height = height
        self.parts.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{height}" viewBox="0 0 {W} {height}" role="img" aria-label="{escape(title)}">')
        self.parts.append('''<defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#647D8C"/></marker>
          <marker id="arr-f" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#8869AB"/></marker>
          <marker id="arr-c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#B87833"/></marker>
        </defs>''')
        self.parts.append(f'<rect width="{W}" height="{height}" fill="#F3F6F5"/>')
        self.parts.append('<g font-family="PingFang SC, Noto Sans CJK SC, Heiti SC, Arial, sans-serif">')
        self.text(self.parts, 60, 67, title, 52, INK, weight=700)
        self.text(self.parts, 63, 111, subtitle, 23, MUTED)
        metric_width = 270
        for i, (number, label) in enumerate(metrics):
            x = 1300 + i * 278
            self.rect(self.parts, x, 25, metric_width, 104, "#FFFFFF", "#DDE5E5", 16)
            self.text(self.parts, x + 18, 72, number, 38, INK, weight=700)
            self.text(self.parts, x + 18, 105, label, 19, MUTED)
        self.panels()

    def text(self, target, x, y, label, size=23, fill=INK, weight=500, anchor="start"):
        target.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}">{escape(label)}</text>')

    def rect(self, target, x, y, w, h, fill, stroke, radius=10, dash=False, stroke_width=1.8):
        dash_attr = ' stroke-dasharray="8 6"' if dash else ''
        target.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="{stroke_width}"{dash_attr}/>')

    def panels(self):
        for y, h, title, sub in [
            (150, 665, "01  食物与生活供给", "自然来源 → 设施 → 中间品及成品 → 消费与人口"),
            (834, 785, "02  基础工业、军工与城防", "原料 → 加工 → 军备／建设；同名物料共享同一库存"),
            (1638, 550, "03  人口、运营调节与战争反馈", "消费、人口、劳动力与军事投入驱动产业循环"),
        ]:
            self.rect(self.parts, 40, y, 2120, h, "#FFFFFF", "#D8E2E3", 22, stroke_width=2)
            self.text(self.parts, 68, y + 47, title, 32, weight=700)
            self.text(self.parts, 2128, y + 45, sub, 21, MUTED, anchor="end")
            self.parts.append(f'<path d="M68 {y+65}H2132" stroke="#DFE6E6" stroke-width="1.6"/>')
        self.text(self.parts, 63, 2223, "图例", 19, MUTED, weight=700)
        for i, (kind, label) in enumerate([("nature", "资源来源"), ("building", "生产／服务建筑"), ("goods", "实体物料"), ("warehouse", "仓储"), ("state", "人口／能力"), ("use", "消费／战争用途"), ("future", "未来候选")]):
            x = 130 + 200 * i
            fill, stroke, _ = COLORS[kind]
            self.rect(self.parts, x, 2200, 30, 24, fill, stroke, 5, dash=(kind == "future"))
            self.text(self.parts, x+41, 2220, label, 17, MUTED)
        self.line([(1555, 2212), (1608, 2212)], kind="flow", layer=self.parts)
        self.text(self.parts, 1621, 2220, "物流／生产", 17, MUTED)
        self.line([(1745, 2212), (1798, 2212)], kind="feedback", layer=self.parts)
        self.text(self.parts, 1810, 2220, "能力／反馈", 17, MUTED)
        self.line([(1946, 2212), (1999, 2212)], kind="cross", layer=self.parts)
        self.text(self.parts, 2010, 2220, "资源竞争", 17, MUTED)

    def node(self, key, x, y, w, h, kind, title, sub=None, size=24):
        self.boxes[key] = (x, y, w, h)
        fill, stroke, color = COLORS[kind]
        self.rect(self.nodes, x, y, w, h, fill, stroke, 11, dash=(kind == "future"), stroke_width=2)
        lines = title.split("\n")
        subtitles = sub.split("\n") if sub else []
        title_height = size + 3
        sub_height = 19
        total = len(lines)*title_height + len(subtitles)*sub_height
        start = y + (h-total)/2 + size - 1
        for i, line in enumerate(lines):
            self.text(self.nodes, x + w/2, start + i*title_height, line, size, color, weight=650, anchor="middle")
        if subtitles:
            base = start + len(lines)*title_height - 4
            for i, line in enumerate(subtitles):
                self.text(self.nodes, x+w/2, base+i*sub_height, line, 17, MUTED, anchor="middle")
        return key

    def port(self, key, side):
        x, y, w, h = self.boxes[key]
        return {"l": (x, y+h/2), "r": (x+w, y+h/2), "t": (x+w/2, y), "b": (x+w/2, y+h)}[side]

    def line(self, points, kind="flow", arrow=True, layer=None, bidir=False):
        if layer is None:
            layer = self.edges
        color, marker, width, dash = {
            "flow": (FLOW, "arr", 3.2, ""),
            "feedback": (FEEDBACK, "arr-f", 3, ' stroke-dasharray="8 6"'),
            "cross": (CROSS, "arr-c", 3.4, ""),
        }[kind]
        coordinates = " ".join(f"{x},{y}" for x,y in points)
        start = f' marker-start="url(#{marker})"' if bidir else ""
        end = f' marker-end="url(#{marker})"' if arrow else ""
        layer.append(f'<polyline points="{coordinates}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"{dash}{start}{end}/>')

    def edge(self, start, end, kind="flow", a="r", b="l", via=None, bidir=False):
        p, q = self.port(start,a), self.port(end,b)
        if via is None and p[0] != q[0] and p[1] != q[1]:
            mid = (p[0]+q[0])/2
            via = [(mid,p[1]),(mid,q[1])]
        self.line([p, *(via or []), q], kind, bidir=bidir)

    def chain(self, *keys, kind="flow"):
        for start,end in zip(keys, keys[1:]):
            self.edge(start,end,kind)

    def bus(self, sources, target, x, kind="flow"):
        ys = []
        for key in sources:
            p = self.port(key,"r")
            self.line([p,(x,p[1])],kind,False)
            ys.append(p[1])
        q = self.port(target,"l")
        self.line([(x,min(*ys,q[1])),(x,max(*ys,q[1]))],kind,False)
        self.line([(x,q[1]),q],kind)
        for y in set(ys):
            color = {"flow": FLOW, "cross": CROSS, "feedback": FEEDBACK}[kind]
            self.notes.append(f'<circle cx="{x}" cy="{y}" r="4" fill="{color}"/>')

    def label(self, x, y, text, size=20, color=MUTED, weight=500, anchor="start"):
        self.text(self.notes,x,y,text,size,color,weight,anchor)

    def annotation(self, x, y, w, h, text, color="#F7F9F8"):
        self.rect(self.notes,x,y,w,h,color,"#DDE5E5",12,stroke_width=1.5)
        lines = text.split("\n")
        for i,line in enumerate(lines):
            self.text(self.notes,x+16,y+26+i*23,line,18,MUTED,weight=550)

    def row(self, y, prefix, pairs, xs=None, widths=None, h=60):
        if xs is None:
            xs = [70, 260, 450, 640, 830, 1020, 1210]
        if widths is None:
            widths = [160, 160, 160, 160, 160, 160, 160]
        result=[]
        for i, (kind,title,*sub) in enumerate(pairs):
            result.append(self.node(prefix+str(i),xs[i],y,widths[i],h,kind,title,sub[0] if sub else None))
        self.chain(*result)
        return result

    def save(self, name, note):
        self.text(self.notes,2129,self.height-75,note,16,MUTED,anchor="end")
        path=OUT/(name+".svg")
        path.write_text("\n".join(self.parts+self.edges+self.nodes+self.notes+["</g>","</svg>"]),encoding="utf-8")
        return path


def stronghold():
    m = Map("Stronghold  初代生产经营关系图",
            "经典经营规则 • 实物、人口、财政与守城的相互依赖",
            [("20", "类实际库存商品"),("4", "条独立食品来源"),("3", "类仓储")])
    m.label(70,249,"食物路线",21,INK,650)
    m.label(451,249,"实际产出",20)
    m.label(1605,249,"消费与声望",20)
    meat=m.row(270,"meat",[("nature","野生猎物"),("building","猎人小屋"),("goods","肉")])[-1]
    apple=m.row(350,"apple",[("nature","可耕作地"),("building","苹果园"),("goods","苹果")])[-1]
    cheese=m.row(430,"dairy",[("nature","牧地与牛群"),("building","奶牛场"),("goods","奶酪")])[-1]
    m.node("cow",480,496,160,50,"nature","活体奶牛",size=22)
    m.node("tanner",680,496,160,50,"building","鞣革坊",size=22)
    m.node("leather",880,496,145,50,"goods","皮甲",size=22)
    m.node("skinport",1065,496,164,50,"warehouse","军械库 ↓",size=22)
    m.edge("dairy1","cow","cross",a="b",via=[(340,521)])
    m.chain("cow","tanner","leather","skinport",kind="cross")
    m.label(1248,526,"牛群竞争",18,CROSS,650)
    bread=m.row(568,"bread",[("nature","肥沃土地"),("building","麦田"),("goods","小麦"),("building","磨坊"),("goods","面粉"),("building","面包房"),("goods","面包")])[-1]
    m.node("foodstore",1600,382,218,102,"warehouse","粮仓","4种食品实际库存")
    m.bus([meat,apple,cheese,bread],"foodstore",1558)
    m.node("eating",1855,382,260,75,"use","居民日常配给","消费实际存量")
    m.node("popularity",1855,500,260,75,"state","声望","配给水平＋食品种类")
    m.edge("foodstore","eating")
    m.edge("eating","popularity","feedback",a="b",b="t")
    beer=m.row(685,"beer",[("nature","可耕作地"),("building","酒花田"),("goods","啤酒花"),("building","酿酒坊"),("goods","啤酒"),("building","酒馆")])[-1]
    m.node("ale",1600,685,218,60,"state","酒馆服务","酒及服务覆盖")
    m.edge(beer,"ale")
    m.edge("ale","popularity","feedback",a="r",b="b",via=[(1985,715)])
    m.label(70,785,"猎取、果园、畜牧和粮食加工各有独立资源和地形条件；啤酒经酒馆改进生活。",21,INK,600)

    m.label(70,933,"自然资源",20,INK,650)
    m.label(450,933,"堆料场物资",20)
    m.label(755,933,"军械工坊及转化",20)
    m.label(1490,933,"军械储备与招募",20)
    m.row(1000,"wood",[("nature","森林"),("building","伐木屋"),("goods","木材")])
    m.node("fletcher",755,965,180,60,"building","制弓坊")
    m.node("pole",755,1040,180,60,"building","车木坊")
    m.node("bows",1100,965,200,60,"goods","弓 / 弩")
    m.node("spears",1100,1040,200,60,"goods","矛 / 长枪")
    m.edge("wood2","fletcher",via=[(680,1030),(680,995)])
    m.edge("wood2","pole",via=[(680,1030),(680,1070)])
    m.chain("fletcher","bows")
    m.chain("pole","spears")
    m.row(1132,"stone",[("nature","石料地"),("building","采石场"),("goods","采出石材"),("building","拴牛桩"),("goods","石材"),("use","城墙、塔楼","公共设施")],widths=[160,160,160,160,160,255])
    m.row(1250,"iron",[("nature","铁矿地"),("building","铁矿"),("goods","铁")])
    m.node("smith",755,1210,180,60,"building","铁匠坊")
    m.node("armor",755,1285,180,60,"building","制甲坊")
    m.node("sword",1100,1210,200,60,"goods","钉头锤 / 剑")
    m.node("metalarmor",1100,1285,200,60,"goods","金属甲")
    m.edge("iron2","smith",via=[(680,1280),(680,1240)])
    m.edge("iron2","armor",via=[(680,1280),(680,1315)])
    m.chain("smith","sword")
    m.chain("armor","metalarmor")
    m.node("skinref",1100,1354,200,56,"goods","皮甲","上方鞣革链")
    m.node("armory",1490,1080,218,100,"warehouse","军械库","8种武器和护具")
    m.bus(["bows","spears","sword","metalarmor","skinref"],"armory",1440)
    m.node("recruitreq",1745,965,365,58,"state","待业居民 ＋ 金币")
    m.node("barracks",1755,1090,175,80,"building","兵营","对应军械")
    m.node("troops",1965,1090,150,80,"use","军队","守城 / 出征")
    m.edge("armory","barracks")
    m.edge("barracks","troops")
    m.edge("recruitreq","barracks","feedback",a="b",b="t",via=[(1927.5,1055),(1842.5,1055)])
    m.node("stable",1510,1250,170,60,"building","马厩")
    m.node("horse",1730,1250,155,60,"nature","战马")
    m.node("knight",1935,1250,180,60,"use","骑士","剑＋金属甲")
    m.chain("stable","horse","knight")
    m.edge("knight","troops",a="t",b="b",via=[(2025,1205),(2040,1205)])
    m.row(1420,"pitch",[("nature","沼泽沥青"),("building","沥青采集器"),("goods","沥青"),("use","沥青沟 / 热油","油炉需铁＋金币")],widths=[160,160,160,310])
    m.node("transport",1030,1420,310,60,"state","工程师与守城器械","行会、金币及材料")
    m.node("castle",1510,1420,605,60,"use","火坑、热油、守城器械及特殊防御")
    m.edge("pitch3","castle","cross",a="b",b="b",via=[(795,1495),(1812.5,1495)])
    m.edge("transport","castle")
    m.node("stockpile",70,1510,790,76,"warehouse","堆料场","木、石、铁、沥青、小麦、面粉、酒花、啤酒")
    m.node("build",935,1510,430,76,"use","基础建筑与城防","木材＋石材；部分设施还需金币")
    m.node("defense",1440,1510,675,76,"use","工程部署与防线组织","军械、军队、守城材料共同兑现经济成果")
    m.edge("stockpile","build","cross")
    m.edge("build","defense")

    m.node("foodservice",70,1740,326,90,"use","生活与公共服务","配给、品类、宗教、酒馆\n防疫、拥挤及事件")
    m.node("reputation",455,1740,182,90,"state","声望","≥50吸引移民")
    m.node("housing",455,1847,182,70,"building","住宅","每栋＋8容量")
    m.node("migration",705,1750,183,70,"state","迁入居民","受容量及声望限制")
    m.node("idle",945,1750,202,70,"state","待业居民","营火 ≤24人")
    m.node("jobs",1220,1708,222,68,"state","自动就业","各产业岗位")
    m.node("soldier",1220,1835,222,82,"use","募兵及服役","退出民用粮食／住房")
    m.node("allwork",1500,1708,285,68,"building","各农业、工业、军工","劳工自主投入生产")
    m.node("guard",1500,1835,285,82,"use","守军与工事","保护资源及运输")
    m.node("growth",1845,1835,270,82,"state","安全空间及发展","重新扩张和生产")
    m.edge("foodservice","reputation","feedback")
    m.edge("housing","migration","feedback",via=[(668,1882),(668,1785)])
    m.edge("reputation","migration","feedback")
    m.edge("migration","foodservice","feedback",a="t",b="t",via=[(796.5,1720),(233,1720)])
    m.label(330,1715,"人口扩大 → 食品需求增长",17,FEEDBACK,600)
    m.chain("migration","idle",kind="feedback")
    m.edge("idle","jobs","feedback",via=[(1180,1785),(1180,1742)])
    m.edge("idle","soldier","feedback",via=[(1180,1785),(1180,1876)])
    m.edge("jobs","allwork","feedback")
    m.edge("soldier","guard")
    m.edge("guard","growth","feedback")
    m.edge("growth","allwork","feedback",a="t",b="r",via=[(1980,1742)])
    m.label(71,1968,"财政与调节",21,INK,650)
    m.node("goodsall",70,1985,326,74,"warehouse","三类商品库存","盈余出售 / 短缺购入")
    m.node("market",455,1985,182,74,"building","市场")
    m.node("gold",705,1985,183,74,"goods","金币","非实体账户")
    m.node("spend",945,1985,305,74,"use","建造 / 招募 / 补贴","与其他支出竞争")
    m.node("tax",1300,1985,285,74,"state","居民税收 / 补贴","金币、声望双向调节")
    m.node("fear",1640,1985,475,74,"state","善政 / 恐惧设施","声望、效率和军队攻击力联动")
    m.edge("goodsall","market",bidir=True)
    m.edge("market","gold",bidir=True)
    m.edge("gold","spend","cross")
    m.edge("tax","gold","feedback",a="b",b="b",via=[(1442.5,2080),(796.5,2080)])
    m.label(70,2140,"关键交叉依赖：奶牛→奶酪或皮甲；木材→扩产或基础军械；金币→补贴、设施、贸易或军队。",22,CROSS,650)
    return m.save("stronghold-economy","初代／HD 手册口径，DE 便利功能及实机观察见 Stronghold-Production-System.md")


def frontier():
    m = Map("Frontier Defense  生产经营关系图",
            "v0.2 讨论方案 • 科幻殖民地、机械化工业、人口和防线",
            [("10", "类实际库存商品"),("2", "条食品生产路径"),("3", "类仓储")])
    m.label(70,249,"资源来源",21,INK,650)
    m.label(450,249,"共同原料",20)
    m.label(1605,249,"消费与人口",20)
    m.row(390,"water",[("nature","水源","地下水／冰"),("building","净化取水站"),("goods","净水")],h=70)
    m.node("hydro",640,275,180,72,"building","水培温室","低电耗、占地")
    m.node("fresh",860,275,182,72,"goods","鲜食","生活品质")
    m.chain("hydro","fresh")
    m.node("algae",640,490,180,72,"building","生物培养站","高投入")
    m.node("biomass",860,490,182,72,"goods","生物质")
    m.node("synth",1084,490,190,72,"building","营养合成站","高电耗、高产")
    m.node("ration",1312,490,196,72,"goods","标准口粮")
    m.chain("algae","biomass","synth","ration")
    m.edge("water2","hydro",via=[(618,425),(618,311)])
    m.edge("water2","algae",via=[(618,425),(618,526)])
    m.node("life",1600,382,218,102,"warehouse","生活储备库","鲜食及标准口粮")
    m.bus(["fresh","ration"],"life",1558)
    m.node("eat",1855,382,260,75,"use","居民日常消费","包括普通服役人员")
    m.node("attraction",1855,500,260,75,"state","殖民地吸引力","储备及鲜食比例")
    m.edge("life","eat")
    m.edge("eat","attraction","feedback",a="b",b="t")
    m.annotation(70,624,1440,105,"当前方案的食品产业共用净水这一入口。\n水培投入小、低电耗；合成产线较高产，需生物培养、更多设备及能源。\n独立野外食物、动物与植物资源尚待讨论。")
    m.node("hq",1600,624,515,95,"building","殖民指挥中心","起始住房、仓储、供电与货车")
    m.edge("hq","life","feedback",a="t",b="b",via=[(1857.5,601),(1709,601)])
    m.label(70,785,"现有两路食品都在工业设施内制造；多样性主要来自设备、电力、土地和产能取舍。",21,INK,600)

    m.label(70,933,"矿物来源",20,INK,650)
    m.label(450,933,"中间物料",20)
    m.label(830,933,"工业商品",20)
    m.label(1490,933,"军备订单、整备与用途",20)
    m.row(990,"rock",[("nature","岩矿区"),("building","岩矿采掘站"),("goods","建筑岩矿"),("building","建材加工厂"),("goods","结构建材")],widths=[160,160,160,160,180],h=66)
    m.row(1140,"metal",[("nature","金属矿脉"),("building","金属采掘站"),("goods","金属矿"),("building","合金冶炼厂"),("goods","工业合金")],widths=[160,160,160,160,180],h=66)
    m.node("factory",1110,1065,190,80,"building","军工坊","自动订单调度")
    m.edge("rock4","factory","cross",via=[(1060,1023),(1060,1105)])
    m.edge("metal4","factory","cross",via=[(1060,1173),(1060,1105)])
    m.node("kit",1370,990,180,66,"goods","步兵装具")
    m.node("parts",1370,1140,180,66,"goods","重型部件")
    m.edge("factory","kit",via=[(1335,1105),(1335,1023)])
    m.edge("factory","parts",via=[(1335,1105),(1335,1173)])
    m.node("arm",1600,990,218,66,"warehouse","整备库 · 装具")
    m.node("heavyarm",1600,1140,218,66,"warehouse","整备库 · 重件")
    m.node("soldier",1865,978,250,90,"use","兵营：守军／小队","1装具＋1待业居民")
    m.node("heavy",1865,1128,250,90,"use","重炮／工事／机械","重型部件＋建材")
    m.chain("kit","arm","soldier")
    m.chain("parts","heavyarm","heavy")
    m.node("bmat",70,1270,230,68,"goods","结构建材","同一库存")
    m.node("civil",350,1270,440,68,"use","住宅、基础设施、墙体及维修")
    m.edge("bmat","civil","cross")
    m.node("amat",830,1270,230,68,"goods","工业合金","同一库存")
    m.node("advanced",1110,1270,480,68,"use","进阶民生、重工设备、武装改造")
    m.edge("amat","advanced","cross")
    m.node("reserve",1640,1270,475,68,"use","设施/军备竞争材料","影响可用兵力、工事与人口")
    m.edge("advanced","reserve","cross")
    m.edge("civil","reserve","cross",a="b",b="b",via=[(570,1360),(1877.5,1360)])
    m.node("material",70,1400,230,68,"goods","建材 ＋ 合金")
    m.node("powerstation",350,1380,245,64,"building","发电站")
    m.node("truckstation",350,1460,245,64,"building","自动货运站")
    m.node("power",675,1380,235,64,"state","供电容量","自动连接")
    m.node("freight",675,1460,235,64,"state","运输容量","车辆、装卸、缓存")
    m.node("roads",1000,1460,285,64,"building","道路／桥梁及仓储","距离、通路、储位")
    m.node("production",1380,1388,735,104,"building","各食品与工业生产设施","劳动力＋供电＋实际到货才能运转")
    m.edge("material","powerstation","cross",via=[(325,1434),(325,1412)])
    m.edge("material","truckstation","cross",via=[(325,1434),(325,1492)])
    m.edge("powerstation","power")
    m.edge("truckstation","freight")
    m.edge("power","production","feedback",via=[(1330,1412),(1330,1440)])
    m.edge("roads","freight","feedback",a="l",b="r")
    m.edge("freight","production","feedback",a="b",b="b",via=[(792.5,1545),(1747.5,1545)])
    m.rect(m.notes,70,1550,872,48,"#FDE2B0","#B88632",9,stroke_width=1.8)
    m.text(m.notes,86,1581,"工业货场：岩矿、金属矿、净水、生物质、建材、合金",20,"#67440F",weight=600)
    m.label(980,1582,"同名节点共享库存；生产中的局部缓存与在途物资实际计量。",19,MUTED)

    m.node("supply",70,1740,326,90,"use","生活消费及配给","安全库存、鲜食比例\n标准／充裕配给")
    m.node("reputation",455,1740,182,90,"state","吸引力","影响迁入周期")
    m.node("housing",455,1847,182,70,"building","住宅","每栋＋8容量")
    m.node("migration",705,1750,183,70,"state","新居民迁入","居住及生活保障")
    m.node("idle",945,1750,202,70,"state","待业居民","统一常住人口账")
    m.node("jobs",1220,1708,222,68,"state","自动就业","生产／物流岗位")
    m.node("soldiers",1220,1835,222,82,"use","募兵及服役","仍占常住人口及补给")
    m.node("allwork",1500,1708,285,68,"building","生活、工业、军工","供电、劳工、到货")
    m.node("guard",1500,1835,285,82,"use","守军与工程防线","战后回收、修复")
    m.node("growth",1845,1835,270,82,"state","安全空间及发展","扩大可开采区域")
    m.edge("supply","reputation","feedback")
    m.edge("housing","migration","feedback",via=[(668,1882),(668,1785)])
    m.edge("reputation","migration","feedback")
    m.edge("migration","supply","feedback",a="t",b="t",via=[(796.5,1720),(233,1720)])
    m.label(330,1715,"人口扩大 → 食品需求增长",17,FEEDBACK,600)
    m.chain("migration","idle",kind="feedback")
    m.edge("idle","jobs","feedback",via=[(1180,1785),(1180,1742)])
    m.edge("idle","soldiers","feedback",via=[(1180,1785),(1180,1876)])
    m.edge("jobs","allwork","feedback")
    m.edge("soldiers","guard")
    m.edge("guard","growth","feedback")
    m.edge("growth","allwork","feedback",a="t",b="r",via=[(1980,1742)])
    m.label(70,1968,"探索与后续经营机制",21,INK,650)
    m.node("expedition",70,1985,326,74,"use","英雄小队远征","清剿、探索、侦察、回收")
    m.node("discover",455,1985,280,74,"goods","蓝图 / 设备 / 稀有物","及敌情")
    m.node("upgrade",795,1985,372,74,"building","新产业与工程方案","改变装备、工事与生产")
    m.node("spacefuture",1220,1985,366,74,"future","社区服务 / 轨道交换","后续候选，非首轮必需")
    m.node("effects",1640,1985,475,74,"future","改善人口 / 供给缓冲","盈余与外部补给调剂")
    m.edge("expedition","discover")
    m.edge("discover","upgrade","cross")
    m.edge("spacefuture","effects","feedback")
    m.label(70,2140,"目前主要资源竞争集中于结构建材、工业合金和电力；未形成奶牛→食品／军工一类的跨产业生物资源分支。",21,CROSS,650)
    return m.save("frontier-defense-economy","据 Production-Economy.md v0.2 候选绘制；虚线灰框为后续扩展方向")


if __name__ == "__main__":
    print(stronghold())
    print(frontier())
