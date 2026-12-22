"""Rebuild the illustrated terrain catalogue from the native Cycles sheets.

From the project root:
    .work/atlas-01/venv/bin/python -B tools/art/environment/atlas/book.py
Inputs are the editorial catalogue and the manifests produced by studio.py.
The sheet JPEGs are embedded directly and clipped in PDF coordinates.
"""
from __future__ import annotations

from pathlib import Path
import json

from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT=Path(__file__).resolve().parents[4]
ART=ROOT/'docs/maps/terrain-art'
DIR=ART/'atlas-01'
RENDERS=DIR/'renders'
OUT=DIR/'地貌资产图册.pdf'
W,H=1200,882
M,GAP=48,18
INNER=W-2*M
CW=(INNER-2*GAP)/3
CH=CW*420/512
INK='#182F36'
TEXT='#4E6165'
LINE='#CED6D4'
PAPER='#FBFAF6'
NIGHT='#102326'
GOLD='#D99D60'
WHITE='#FFFFFF'
COLORS={'G':'#006A60','E':'#A14A24','D':'#305679'}
TITLES={'G':'地表','E':'过渡','D':'装饰'}
SCENES=[
    ('badlands','荒原','G01-01   /   D01-01   /   D14-03','比较浅色骨骸、枯枝与灰褐砾土的明度。'),
    ('orbital','太空平台','G09-01   /   D38-02   /   D41-01','工作室试拼舰体板和外沿护栏。普通图只用冷色风化地面。'),
    ('facility','室内设施','G06-02   /   D32-02   /   D34-03','工作室试拼室内面板、机房和罐群。普通图保留原通路。'),
    ('volcanic','熔岩','G15-01   /   G16-01   /   D11-03','看凝壳、喷口与低处热流的亮度次序。'),
    ('jungle','丛林','G18-01   /   D52-02   /   D02-01','看偏冠、阔叶树和地被之间的遮挡关系。'),
    ('desert','沙漠','G22-01   /   G24-01   /   D10-03','比较风蚀岩柱、干泥和暗色焦油边界。'),
    ('glacier','冰原','G26-01   /   G25-01   /   D03-01','比较常年底雪、冰面反光和树枝积雪。'),
    ('twilight','暮光','G28-01   /   G27-01   /   D29-01','检查弧门剪影、石面沉降与裂隙冷光。'),
]
FOLDER=Path('/System/Library/Fonts')
for name,path in [('ZH','STHeiti Medium.ttc'),('Body','STHeiti Light.ttc'),('Index','Supplemental/DIN Alternate Bold.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(FOLDER/path)))

# Every chapter follows catalogue order. The subject lines refer to what the
# reader should compare, not a pass/fail result or a claim of in-game fidelity.
FOCUS={
 'G':[
  ('裸土、湿泥与水面','比较颗粒、含水感和波纹方向。晴天下的湿泥仍需与裸土分开。'),
  ('从岩片到舰体甲板','看锐角碎片的轮廓和结构板的分缝。太空背景另看星点与暗部层次。'),
  ('工业覆板与检修结构','辨认排水槽、装甲边缘与检修口。栈道透空和井深还要结合支撑件看。'),
  ('熔岩、地被与遗迹铺石','对照熔流和凝壳的发光范围，再看页岩剥落、叶片覆盖与铺石缺口。'),
  ('石刻、干泥与风沙','刻槽和嵌线要能区分。风脊看长线走向，沉积盆底看细颗粒的堆积。'),
  ('焦油、冰雪与裂隙','比较焦油涌泡和冰下裂纹。雪原与雪包保留常年底雪，另叠天气积雪。'),
 ],
 'E':[
  ('地表交界与断崖','从软边过渡到整片岩面。看碎屑的疏密，以及直段转向凸角时的层高。'),
  ('凹角、坡口与岸线','先认坡口，再沿岸线看岩面与泥岸。铺装件需另对照边界和通行宽度。'),
  ('台基、板缝与平台','先看入口留空和墙角衔接，再对照平接、凹槽在斜俯视下的深度。'),
  ('高差、井口与外缘','检查井口、坡道和外露舰体的轮廓。外缘护边不能盖住可通行入口。'),
  ('栈道支座与特殊岸缘','观察支座落脚面、熔缘冷壳与焦油黏附带，区分洼地下切和地表抬升。'),
  ('冰雪交界','比较碎冰断面与积雪前沿的软硬差异。'),
 ],
 'D':[
  ('疏冠与热带阔叶树','对照偏冠、直干与低伏轮廓。阔叶树另看宽冠和扇形叶簇的负空间。'),
  ('寒地树、枯干与剑叶','比较针叶受雪面积和细枝疏密，检查断干与歪枝的重心。'),
  ('荒漠植株与低灌木','看柱形、地刺和蕨叶在地面留下的空隙，留意贴地叶片的展开方向。'),
  ('草簇与成组岩块','以草簇对照稀密变化，再看岩块能否凭外轮廓区分单峰、双峰和低簇。'),
  ('崩积碎石与风蚀柱','碎石看落脚和堆积方向。石柱看顶面、分叉与柱脚的比例。'),
  ('热岩、礁石与冰片','比较热脉与喷口，留意水中礁石的出水线。冰片需再与水位配合。'),
  ('浮冰与骨骸','看浮冰的碎裂边和尖冰的投影，再检查骨骼朝向与骨节连接。'),
  ('异生物巢穴与植群','巢口、触须和管道要有不同剪影。囊泡与珊瑚的发光范围需避开技能色。'),
  ('陨坑、地裂与渗光','区分冲击、塌陷和旋涡形态。裂纹的视觉深度不能代替地图通行规则。'),
  ('地面修补与崖面洞窟','看补丁与原表面的接触边，再比较洞口深浅和台阶的切面。'),
  ('崖缘、排水与桥面','看落石、凿口和管口在崖面上的连接。桥面需要地图另行指定位置。'),
  ('桥头、阶梯与闸口','看端接件与踏板的落差，检查封堵面和闸口能否清楚表达边界。'),
  ('断柱、古墙与祭坛','辨认倾倒与残断的受力方向。比较祭坛圆台、方阶和破口的轮廓。'),
  ('雕塑、遗构与棚屋','看石翼与金属弧面的剪影，检查炮座状遗构会不会被误认成可操作设施。'),
  ('商铺、标牌与气站','比较门面尺度、棚下留空和灯箱亮度，避免标识压过可选建筑。'),
  ('机房、工棚与储罐','看棚顶与房体的区分度，再比较圆柱罐和球罐的支撑方式。'),
  ('罐群与机械残骸','观察罐群间距、断管朝向和废料疏密。单箱留作小型工业物参照。'),
  ('货堆、通风口与雷达','看层叠高度、格栅开孔和扇叶方向，分清通风盘与雷达盘。'),
  ('通信装置与能源罩','比较塔架高度、阵列方向，以及球罩与底座或吊挂件的连接。'),
  ('光伏支架、基桩与舱门','看展开和折叠的体量差异，复核支架、端子及竖门的接口。'),
  ('舱盖、指示灯与起重设备','核对舱盖开口、灯带朝向和吊臂悬挑长度。动作另行评审。'),
  ('传动、采掘与建筑碎骸','看齿轮啮合面、钻头和采掘臂的工作方向，比较两种废墟材质。'),
  ('工业墙段与管线','看护栏高度与管道接头，地面机关只展示外壳。'),
  ('地埋管与岩脊附生树','根抱石沿用盘根抱石第三版的战场中央件。看树冠、主根与岩面的相互遮挡。'),
 ],
}


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def sources():
    groups=read_json(ART/'production/catalog.json')
    names={k:(g['name'],v) for g in groups for k,v in g['variants'].items()}
    plates={}
    for batch in ['surfaces','edges','nature','structures']:
        for i,k in enumerate(read_json(RENDERS/(batch+'.json'))):
            if k in plates:raise ValueError('重复样件 '+k)
            plates[k]=(batch,i//12+1,i%12)
    if set(names)!=set(plates) or len(plates)!=209 or len(groups)!=94:
        raise ValueError(('目录和离线渲染清单不一致',set(names)^set(plates)))
    pages=[]
    for s,count in zip('GED',[36,32,141]):
        ids=sorted(k for k in plates if k.startswith(s))
        if len(ids)!=count:raise ValueError('数量与图册不符 '+s)
        for i in range(0,len(ids),6):
            keys=ids[i:i+6]
            block={'s':s,'id':i//6+1,'keys':keys,'page':len(pages)+5,'title':FOCUS[s][i//6]}
            pages.append(block)
    clay=[b for b in pages if b['s']!='G' and len(b['keys'])==6]
    for i,block in enumerate(clay):block['clay']=len(pages)+5+i
    return groups,names,plates,pages,clay


def ink(c):return HexColor(c)


class Book:
    def __init__(self):
        self.groups,self.names,self.plates,self.pages,self.clay=sources()
        self.loc={k:p['page'] for p in self.pages for k in p['keys']}
        self.first_scene=5+len(self.pages)+len(self.clay)
        self.total=self.first_scene-1+len(SCENES)
        self.pdf=Canvas(str(OUT),pagesize=(W,H),pageCompression=1)
        self.pdf.setTitle('地貌资产图册 01 · 94 组 209 款')
        self.pdf.setSubject('场景概念、离线材质样件与同机位灰模')
        self.pdf.setAuthor('《断层前线》环境美术')
        self.pdf.setCreator('Blender Cycles / ReportLab')
        self.pdf.showOutline()
        self.dims={}

    def label(self,x,y,s,size=16,face='ZH',color=INK,align='left',limit=None):
        c=self.pdf
        if limit:size=min(size,size*limit/max(1.,pdfmetrics.stringWidth(s,face,size)))
        c.setFont(face,size)
        c.setFillColor(ink(color))
        {'left':c.drawString,'center':c.drawCentredString,'right':c.drawRightString}[align](x,H-y,s)

    def line(self,x,y,w,tone=LINE,width=.8):
        self.pdf.setLineWidth(width)
        self.pdf.setStrokeColor(ink(tone))
        self.pdf.line(x,H-y,x+w,H-y)

    def rect(self,x,y,w,h,color):
        self.pdf.setFillColor(ink(color))
        self.pdf.rect(x,H-y-h,w,h,fill=1,stroke=0)

    def link(self,x,y,w,h,p):
        self.pdf.linkRect('',f'p{p}',(x,H-y-h,x+w,H-y),relative=0,thickness=0)

    def start(self,n,title,depth=0,dark=False):
        self.n=n
        self.pdf.bookmarkPage(f'p{n}')
        self.pdf.addOutlineEntry(title,f'p{n}',depth,closed=True)
        self.rect(0,0,W,H,NIGHT if dark else PAPER)

    def image(self,path,x,y,w,h,col=0,row=0,cols=4,rows=3,trim=0):
        if path not in self.dims:
            with Image.open(path) as im:self.dims[path]=im.size
        iw,ih=self.dims[path]
        if cols==4 and rows==3 and (iw,ih)!=(2048,1260):
            raise ValueError(f'离线样片网格尺寸已变更 {path}')
        cw,ch=iw/cols,ih/rows
        scale=max(w/(cw-2*trim),h/(ch-2*trim))
        c=self.pdf
        c.saveState()
        clip=c.beginPath()
        clip.rect(x,H-y-h,w,h)
        c.clipPath(clip,stroke=0)
        cx=x+w/2-(col+.5)*cw*scale
        cy=H-y-h/2-(ih-(row+.5)*ch)*scale
        c.drawImage(str(path),cx,cy,iw*scale,ih*scale)
        c.restoreState()

    def plate(self,key,x,y,w,mode='pbr'):
        batch,sheet,cell=self.plates[key]
        path=RENDERS/f'{batch}-{sheet:02d}-{mode}.jpg'
        self.image(path,x,y,w,w*420/512,cell%4,cell//4)

    def finish(self,dark=False):
        dim='#AEC0BE' if dark else TEXT
        strong=WHITE if dark else INK
        self.line(M,820,INNER,'#375051' if dark else LINE)
        self.label(M,852,'地貌资产图册    /    01',13,'ZH',strong)
        if self.n==1:
            self.label(375,852,'点击进入图册导览',14,'ZH',GOLD)
            self.link(359,828,175,38,2)
        else:
            for x,p,caption in [(360,2,'导览'),(468,3,'地表与过渡索引'),(656,4,'装饰索引')]:
                self.label(x,852,caption,13,'ZH',strong if p==self.n else dim)
                self.link(x-8,829,120 if p==3 else 85,36,p)
        self.label(W-M-53,854,f'{self.n:02d}',21,'Index',strong,'right')
        self.label(W-M,853,f'/   {self.total:02d}',16,'Index',dim,'right')
        self.pdf.showPage()

    def header(self,tag,title,note,color=INK):
        self.rect(M,31,17,4,color)
        self.label(M+28,38,tag,14,'ZH',color)
        self.label(M,89,title,32,'ZH',INK,limit=406)
        self.label(W-M,86,note,15.3,'Body',TEXT,'right',limit=675)

    def cover(self):
        self.start(1,'封面 · 八类地貌概念',dark=True)
        self.label(M,86,'地貌资产图册',53,'ZH',WHITE)
        self.label(M+347,84,'01',60,'Index',GOLD)
        self.label(W-M,52,'94 组    /    209 款',21,'ZH',WHITE,'right')
        self.label(W-M,86,'地表 36 款      过渡 32 款      装饰 141 款',15,'Body','#BFD0CF','right')
        names=['荒原','太空平台','室内设施','熔岩','丛林','沙漠','冰原','暮光']
        self.line(M,115,INNER,'#425752')
        self.label(M,148,'八类地貌的场景概念',18,'ZH',GOLD)
        self.label(W-M,148,'对比同一视角下的地表色调、崖壁层次与地标体量。后页展示实际样件的离线渲染。',15,'Body','#D7E0DD','right')
        width=(INNER-3*12)/4
        for i,name in enumerate(names):
            x=M+(i%4)*(width+12)
            y=169+(i//4)*321
            self.image(DIR/'concept.png',x,y,width,width,i%4,i//4,4,2,3)
            self.label(x,y+292,f'{i+1:02d}',15,'Index',GOLD)
            self.label(x+29,y+292,name,16,'ZH',WHITE)
            self.label(x+width,y+292,f'三维试拼   {self.first_scene+i}   >',13,'ZH',GOLD,'right')
            self.link(x,y,width,303,self.first_scene+i)
        self.finish(dark=True)

    def guide(self):
        self.start(2,'图册导览')
        self.header('阅图说明','按用途找样件','点击图片进入分区。过渡与装饰可按款号对照灰模。')
        for i,(s,k,caption) in enumerate([('G','G18-01','对照材质颗粒、叶片和干湿差异。'),
                                           ('E','E03-04','沿相邻表面检查断面、拼缝和坡口。'),
                                           ('D','D52-02','检查剪影、落脚点和部件遮挡。')]):
            x=M+i*(CW+GAP)
            p=next(b['page'] for b in self.pages if b['s']==s)
            count=sum(len(g['variants']) for g in self.groups if g['group'][0]==s)
            number=sum(g['group'][0]==s for g in self.groups)
            self.plate(k,x,119,CW)
            self.label(x,441,s+'   /   '+TITLES[s],21,'ZH',COLORS[s])
            self.label(x+CW,441,f'第 {p} 页',15,'ZH',COLORS[s],'right')
            self.label(x,473,f'{number} 组，{count} 款。'+caption,14.4,'Body',TEXT,limit=CW)
            self.link(x,119,CW,364,p)
        self.line(M,511,INNER)
        self.label(M,559,'如何对照',23,'ZH')
        self.label(M+555,559,'使用范围',23,'ZH')
        for i,line in enumerate([
            '材质图使用 Blender Cycles 离线渲染，采用约 40° 正交俯视。',
            '每件独立缩放以看清细节。请勿据此比较不同物件的实战尺寸。',
            '地表使用铺样平板。过渡与装饰另有同机位灰模，可点击图片',
            '切换对照。冰雪交界与最后一页装饰直接上下对照。',
        ]):self.label(M,599+i*28,line,15.7,'Body',TEXT,limit=517)
        for i,line in enumerate([
            '普通地图切换风貌时不自动铺路、铺设连续金属板或架桥。',
            '工业干道仅在双区测试图的工业区展示。桥、台阶与井口需由',
            '地图明确安排。盘根抱石 D52-02 复用已制作的战场中央件。',
            '样件仍在制作中。画面可读性、通行、遮挡与性能待局内验收。',
        ]):self.label(M+555,599+i*28,line,15.7,'Body',TEXT,limit=547)
        for i,(txt,target) in enumerate([('查地表与过渡组号',3),('查装饰组号',4),('查看灰模附录',self.clay[0]['clay'])]):
            x=M+i*(CW+GAP)
            self.line(x,757,CW,COLORS['GED'[i]],1.6)
            self.label(x,788,txt,17,'ZH',COLORS['GED'[i]])
            self.label(x+CW,788,f'{target:02d}   >',19,'Index',COLORS['GED'[i]],'right')
            self.link(x,750,CW,54,target)
        self.finish()

    def index(self,decoration=False):
        title='装饰索引' if decoration else '地表与过渡索引'
        self.start(4 if decoration else 3,title)
        rows=[g for g in self.groups if (g['group'][0]=='D')==decoration]
        self.header('按组查找',title,'点击行内组名或页码进入样件页。款名按编号排列。')
        width=(INNER-45)/2
        for col in (0,1):
            base=M+col*(width+45)
            for dx,tag in [(0,'组号'),(65,'组名'),(241,'款名'),(width,'页码')]:
                self.label(base+dx,135,tag,13,'ZH',TEXT,'right' if dx==width else 'left')
            self.line(base,146,width,INK,1.1)
            half=len(rows)//2
            interval=654/half
            for i,group in enumerate(rows[col*half:col*half+half]):
                y=146+i*interval
                line=y+interval/2+4.9
                k=group['group']
                tone=COLORS[k[0]]
                p=sorted({self.loc[v] for v in group['variants']})
                self.label(base,line,k,15,'Index',tone)
                self.label(base+65,line,group['name'],14.7,'ZH',INK,limit=165)
                names='、'.join(group['variants'].values())
                self.label(base+241,line,names,13.6,'Body',TEXT,limit=width-308)
                self.link(base,y,width-56,interval,p[0])
                for j,page in enumerate(p):
                    x=base+width-(len(p)-1-j)*28
                    self.label(x,line,f'{page:02d}',15,'Index',tone,'right')
                    self.link(x-24,y,26,interval,page)
                self.line(base,y+interval,width,LINE,.55)
        self.finish()

    def caption(self,x,y,k,width,mode=None):
        family,name=self.names[k]
        self.label(x,y,k,18,'Index',COLORS[k[0]])
        self.label(x+78,y,name,17.6,'ZH',INK)
        right=family if family!=name else ''
        if k=='D52-02':right='岩脊附生树 · 复用'
        if mode:right=mode+('  /  '+right if right else '')
        self.label(x+width,y,right,13.5,'Body',TEXT,'right',limit=width-91-18*len(name))

    def plate_page(self,b,mode='pbr'):
        s=b['s']
        clay=mode=='clay'
        inline=len(b['keys'])<6
        n=b['clay'] if clay else b['page']
        target=b['page'] if clay else b.get('clay')
        title,note=b['title']
        cat='灰模附录' if clay else '材质样件'
        series=TITLES[s]+('灰模' if clay else '')
        code=b['keys'][0]+' 至 '+b['keys'][-1]
        if b['id']==1:
            self.start(n,f'{series}  /  {title}')
        else:
            self.start(n,f'{code}   {title}',1)
        tone=COLORS[s]
        self.header(f'{series}     /     {cat}     /     {code}',title,note,tone)
        if target:
            switch='回到材质图' if clay else '查看同机位灰模'
            self.label(W-M-54,38,switch,14.3,'ZH',tone,'right')
            self.label(W-M,38,f'{target:02d}   >',17,'Index',tone,'right')
            self.link(W-M-171,16,177,37,target)
        else:
            self.label(W-M,38,'上排材质图     /     下排同机位灰模' if inline else '地表材质铺样    /    约 40° 俯视',14,'ZH',tone,'right')
        for i,k in enumerate(b['keys']):
            x=M+(i%3)*(CW+GAP)
            y=112+(i//3)*351
            self.plate(k,x,y,CW,mode)
            self.caption(x,y+CH+27,k,CW,'材质' if inline else None)
            if inline:
                self.plate(k,x,y+351,CW,'clay')
                self.caption(x,y+CH+378,k,CW,'灰模')
            elif target:
                self.link(x,y,CW,CH+33,target)
        if len(b['keys'])==2:
            x=M+2*(CW+GAP)
            self.image(DIR/'concept.png',x,112,CW,CW,2,1,4,2,3)
            self.label(x,497,'场景概念    /    冰原',16,'ZH',tone)
            self.line(x,529,CW)
            self.label(x,573,'岸线怎么接',23,'ZH')
            for i,line in enumerate([
                '碎冰过渡用独立冰块打断水边的硬线，',
                '积雪前沿则沿岸面延伸，形成连续的软边。',
                '两款都需要在地图水位下复看接触位置。',
            ]):
                self.label(x,615+29*i,line,16,'Body',TEXT,limit=CW)
            p=self.loc['G25-01']
            self.line(x,739,CW,LINE)
            self.label(x,779,'对照冰面与常年积雪',16,'ZH',tone)
            self.label(x+CW,779,f'{p:02d}   >',18,'Index',tone,'right')
            self.link(x,745,CW,49,p)
        self.finish()

    def landscape(self,i,scene):
        key,name,items,caption=scene
        self.start(self.first_scene+i,'场景试拼  /  '+name)
        self.header(f'三维试拼    /    {i+1:02d}     BLENDER CYCLES',name,'实际资产离线编排 · 不代表游戏实景或关卡布局',COLORS['G'])
        self.image(DIR/'landscapes'/(key+'.jpg'),M,110,INNER,INNER*848/1440,cols=1,rows=1)
        self.label(M,796,items,16,'Index',INK)
        self.label(W-M-168,796,caption,15,'Body',TEXT,'right',limit=580)
        self.label(W-M,796,'返回场景概念   >',15,'ZH',COLORS['G'],'right')
        self.link(W-M-150,769,150,42,1)
        self.finish()

    def run(self):
        self.cover()
        self.guide()
        self.index()
        self.index(decoration=True)
        for b in self.pages:self.plate_page(b)
        for b in self.clay:self.plate_page(b,'clay')
        for i,scene in enumerate(SCENES):self.landscape(i,scene)
        self.pdf.save()
        print(OUT,self.total,'页',len(self.plates),'款')


if __name__=='__main__':
    Book().run()
