"""Compose the local 01J review book without resizing the source illustrations."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics as fonts
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader

root=Path(__file__).resolve().parents[4]
art=root/'docs/units/sc2_reaper'
out=root/'output/pdf/Reaper-01J.pdf'
out.parent.mkdir(exist_ok=True,parents=True)
for name,file in [('Body','STHeiti Light.ttc'),('Head','STHeiti Medium.ttc'),('DIN','Supplemental/DIN Alternate Bold.ttf')]:
    fonts.registerFont(TTFont(name,'/System/Library/Fonts/'+file,subfontIndex=1 if name!='DIN' else 0))
w,h=1200,825
p=canvas.Canvas(str(out),pagesize=(w,h),pageCompression=1)
p.setTitle('断层前线  /  死神 01J  ·  四翼猎鹰')
p.setAuthor('断层前线  /  人族单位设定')
p.setCreator('断层前线')
p.setSubject('地面与飞行形态、武器机构和同尺度装配图')
bg='#0e1723'
white='#edf4fb'
aqua='#5bdece'
fog='#abc1d1'
gold='#ffc074'
rule='#374e63'
def typ(t,x,y,size,face='Body',color=white,align='left'):
    p.setFont(face,size)
    p.setFillColor(HexColor(color))
    (p.drawString if align=='left' else p.drawRightString)(x,h-y,t)
def rect(x,y,dx,dy,color):
    p.setFillColor(HexColor(color))
    p.rect(x,h-y-dy,dx,dy,fill=1,stroke=0)
def img(name,x,y,dx,dy):
    file=art/(('Reaper-01H-Rear-Soft' if name=='Master' else 'Reaper-01J-'+name)+'.png')
    im=ImageReader(str(file))
    iw,ih=im.getSize()
    f=min(dx/iw,dy/ih)
    p.drawImage(im,x+(dx-iw*f)/2,h-y-(dy+ih*f)/2,iw*f,ih*f)
def new(title,tag=None):
    no=p.getPageNumber()
    key='p%d'%no
    p.bookmarkPage(key)
    p.addOutlineEntry('%02d  %s'%(no,title),key)
    rect(0,0,w,h,bg)
    if tag:
        rect(42,32,30,4,aqua)
        typ('断层前线    /    人族    /    死神    +    01J',88,40,15,'Body',fog)
        typ(tag,1158,40,17,'DIN',gold,'right')
        typ(title,41,104,41,'Head')
        rect(42,763,1116,1,rule)
        typ('2026.12.19     /     检查点 3     /     造型与装配提案',42,795,15,'Body',fog)
        typ('%02d'%no,1158,796,19,'DIN',aqua,'right')
def spread(title,tag,name,a,b):
    new(title,tag)
    img(name,42,130,1116,558)
    typ(a,42,721,19,'Head')
    typ(b,42,748,16,'Body',fog)
    p.showPage()
def scene(title,tag,name,points):
    new(title,tag)
    img(name,42,142,845,583)
    for i,(cap,lines) in enumerate(points):
        y=160+i*189
        rect(917,y-11,240,1,rule)
        typ('0'+str(i+1),917,y+24,20,'DIN',aqua)
        typ(cap,956,y+24,21,'Head')
        for n,t in enumerate(lines):
            typ(t,917,y+65+n*26,16.8,'Body',fog)
    p.showPage()
def drawing(title,name):
    new(title)
    img(name,0,0,w,h)
    p.showPage()
spread('死神    /    四翼猎鹰','01J     /     FLIGHT STUDY','Modes',
       '前期收翼越崖。完成飞羽研究后，整队升空，双枪对地，浮游炮对空。',
       '本轮看地面与空中的轮廓。双形态原画用于判断姿态，实际装配比例见后半册图纸。')
scene('从背架看四翼','01H     /     APPROVED SPAN','Master',[
    ('翼展基准',['沿用选定的 01H 第二稿。','下翼左右最外羽尖的间距，','约为上翼的 82%。']),
    ('队色位置',['主羽、环框与胸甲保留灰铁。','短副羽和叶轮随队伍换色，','琥珀目镜与铜轴颜色固定。']),
    ('右下空环',['此图用一侧离舱说明结构。','外框和主羽仍连着翼臂。','日常巡航时四台涡轮齐全。'])])
scene('地面    /    四台涡轮贴背收拢','G 01     /     GROUND','Folded',[
    ('越崖侦察',['从高地切入矿线。双枪打工人，','用 KD8 错开围堵，','借地形撤出。']),
    ('上下错层',['两大环贴肩，两小环靠腰。','主羽向后收，沿外侧叠放，','给枪手留出摆臂空间。']),
    ('先看肘后',['两边各有上下两条翼臂。','高举右手投弹时，右肘与','上翼折臂的距离需试装。'])])
scene('空对地    /    双枪俯射','A 01     /     STRAFE','Strafe',[
    ('持续升力',['上环绕横轴转平，扇面朝上。','主羽仍向外展开。','下翼保持挂载，辅助变向。']),
    ('瞄准方向',['身体前倾，手腕与枪口朝下。','双膝向后收，靴底离地。','右髋爆破筒在身体远侧。']),
    ('红队识别',['红色只落在扇叶与短副羽。','不靠火焰或选圈辨认阵营。','橙色枪焰只提示这一发开火。'])])
scene('空对空    /    下翼双炮离舱','A 02     /     INTERCEPT','Intercept',[
    ('两个空环',['两枚下翼叶轮筒已移出。','上翼独立承载，手枪下压。','下翼的环座和羽片保持展开。']),
    ('绕开翼尖',['叶轮筒先沿轴退出，再转平。','从翼后绕到外侧后伸出双炮，','两台各走本侧。']),
    ('射程与比例',['建议按本体视野和射程判定。','图中放大了浮游炮以看清炮管。','装配按 R 图的收拢外径。'])])
scene('撤退    /    停火后随行回收','A 03     /     RECALL','Return',[
    ('先移动',['建议移动命令生效即停火。','死神直接转向，浮游炮追随，','无需等它们入环。']),
    ('分侧归位',['此刻左侧已合锁。','右侧缩回炮管，转正扇面，','瞄准正在移动的环心。']),
    ('中途改令',['若重新指定空中目标，','建议原炮直接恢复展开，','保留已消耗的攻击冷却。'])])
spread('卸装    /    背轨与四个承力点','B 01     /     PILOT','Suit',
       '从左到右依次为正面、角色右侧、背面和角色左侧。右髋只有一枚爆破筒，两手各持一把枪。',
       '此页看装甲和安装面。挂点高度、杆长和左右关系按图纸核对，手枪和腕部的精确握点仍须沿原动作复核。')
for title,name in [('同族尺度与投弹空间','Guide'),('本体与关节','Unrigged'),('地面收翼','Ground'),('展开与装配','Open'),('上翼折臂','Hinge'),('下翼剖面','Section'),('离舱与回收','Travel'),('战场斜俯对照','Field')]:
    drawing(title,name)
new('试装前    /    确认范围','01J     /     REVIEW')
for i,(cap,t1,t2) in enumerate([
    ('已经确认','沿用 01H 展翼比例与队色区域。一次研究完成后永久升空，保留双枪对地，增加浮游炮对空。','研究设在兵营科技实验室，前置为星港。KD8 与脱战恢复保留。'),
    ('本轮看图','建议采用贴背收翼、上环转平、下环竖置的组合。地面先认双枪步兵，升空后看见完整的四翼轮廓。','原画说明形态。图纸统一挂点和尺寸，图中关节角与间隙仍是提案。'),
    ('优先试装','先做右侧翼臂、上下环与叶轮筒，带上右肩、手枪和爆破筒，核对从收翼到展开再到出炮的整条路径。','重点看投弹高点、转平扫掠和急转回收。确认单侧后，再做对侧和带动作的基础模型。'),
    ('另行定数','对空射程与伤害、研究费用与时长待定。建议空地共用攻击冷却，后撤时随行收炮。','还需确认研究完成时的驻舱处理、升空后的治疗限制，以及成群升空给矿线防守留下的反应时间。')
]):
    y=164+143*i
    rect(42,y-10,1116,1,rule)
    typ('0'+str(i+1),42,y+43,26,'DIN',aqua)
    typ(cap,96,y+42,24,'Head')
    typ(t1,262,y+39,18)
    typ(t2,262,y+78,17,'Body',fog)
typ('当前为设定集审阅。整局仍使用原有地面死神，模型、动作与玩法尚未接入。',42,742,18,'Head',gold)
p.showPage()
p.save()
print(out)
