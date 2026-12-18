"""Common assembly, motion contacts and local fitting studies. Local-only PLACEHOLDER_SC2 measurements stay in output/."""
import json
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[4]
ART = ROOT / 'docs/units/marine'
OUTPUT = ROOT / 'output/pdf/Marine-12-B2-CP5.pdf'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
for tag, style in [('Body', 'Light'), ('Heavy', 'Medium')]:
    pdfmetrics.registerFont(TTFont(tag, f'/System/Library/Fonts/STHeiti {style}.ttc', subfontIndex=1))

W, H = 1300, 910
paper, ink, blue, dark, amber, line = '#F1F2EF', '#142D41', '#1E579E', '#3D5669', '#A45416', '#B9C5CC'
book = canvas.Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1)
book.setAuthor('断层前线 · 角色设计')
book.setTitle('机枪兵 12 B2 | 共用结构审阅')


def bar(x, y, width, height, color):
    book.setFillColor(HexColor(color))
    book.rect(x, H-y-height, width, height, stroke=0, fill=1)


def text(x, y, words, size=17, color=dark, font='Body', align='left'):
    book.setFillColor(HexColor(color))
    book.setFont(font, size)
    {'left': book.drawString, 'right': book.drawRightString,
     'center': book.drawCentredString}[align](x, H-y, words)


def plate(tag, x, y, width, height):
    path = str(tag if isinstance(tag,Path) else ART / f'Marine-12-{tag}.png')
    iw, ih = ImageReader(path).getSize()
    factor = min(width/iw, height/ih)
    book.drawImage(path, x+(width-iw*factor)/2, H-y-(height+ih*factor)/2,
                   iw*factor, ih*factor, mask='auto')


def start(title, lead=None):
    bar(0, 0, W, H, paper)
    anchor = f'p{book.getPageNumber()}'
    book.bookmarkPage(anchor)
    book.addOutlineEntry(title, anchor)
    if lead is None:
        return
    bar(42, 33, 6, 60, blue)
    text(65, 58, title, 32, ink, 'Heavy')
    text(66, 91, lead, 16)
    text(1258, 52, 'FAULTLINE    /    M 12 B2', 17, blue, 'Helvetica-Bold', 'right')
    text(1258, 86, '人族    机枪兵    /    结构审阅', 15, dark, 'Body', 'right')
    bar(42, 115, 1216, 1.5, ink)


def finish():
    bar(42, 854, 1216, 1, ink)
    text(43, 884, '断层前线    /    机枪兵高清化试点       ·       内部审阅       ·       2026.12.18', 13)
    text(1256, 884, f'{book.getPageNumber():02d}    /    06', 14, blue, 'Helvetica-Bold', 'right')
    book.showPage()


DATA = ROOT / 'output/Marine-12/CP5'
structure = json.loads((DATA/'structure.json').read_text())
green = '#136B63'
red = '#A93923'


def block(x, number, heading, lines, color):
    bar(x, 641, 384, 2, line)
    text(x, 684, number, 16, color, 'Helvetica-Bold')
    text(x+34, 684, heading, 21, ink, 'Heavy')
    for i, words in enumerate(lines):
        text(x, 723+30*i, words, 16)


start('共用结构审阅    /    保留 B2 体量，先处理活动空间',
      '检查点 5     ·     结构候选稿。当前游戏仍使用原来的 B2，以下试算均未写回模型或动作。')
plate('B2-Poses', 42, 129, 1216, 485)
block(42, '01', '保留骨架和外形', [
      '真实模型共 21 个关节、25 个分件。', '沿用原骨长与膝踝轴，保留小腿五道截面', '作为后续高低模的体量参照。'], green)
block(456, '02', '膝后与靴口需要让位', [
      '跨步时后甲与大腿相交，抬脚时前甲下缘', '也会碰到靴面。建议先试膝后开口和靴口', '内侧切角，深屈膝处另看后盖分件。'], red)
block(872, '03', '短盾与枪身需要分开', [
      '跑动时短盾碰枪。换安装方向可缓解，', '但盾面会偏向后下方，倒地时还会碰腿。', '建议保留朝向，先试盾边和支座的局部调整。'], amber)
text(42, 835, '图为 B2 离线渲染。后页的交线只定位几何重叠，不能直接推断正常战场视距下的可见程度。', 14, dark)
finish()
for title, file in [
        ('全身比例与关节', 'body/body.png'),
        ('膝踝活动空间', 'legs/legs.png'),
        ('枪盾与手腕', 'upper/upper.png'),
        ('盾座转角试算', 'shield-study.png')]:
    start(title)
    plate(DATA/file, 12, 9, W-24, 830)
    finish()

start('共用挂点    /    两档模型沿用同一份定位',
      '装配参考取 Stand 1.30 秒。下表为世界坐标，单位毫米，X 指向角色左侧，Y 向上，Z 向前。')
labels = {'Muzzle':'枪口轴心','RearGrip':'后握把中心','Trigger':'扳机','Foregrip':'护木承托点',
          'Palm_R':'右掌心','Palm_L':'左掌心','Wrist_R':'右腕轴','Wrist_L':'左腕轴',
          'ShieldUpper':'肘侧座孔','ShieldLower':'腕侧座孔','ShieldSeat':'盾座中点',
          'Heel_R':'右脚跟','Toe_R':'右前掌','Sole_R':'右足底中点',
          'Heel_L':'左脚跟','Toe_L':'左前掌','Sole_L':'左足底中点',
          'HelmetTop':'盔顶','ShoulderTop_L':'左肩顶','ShoulderTop_R':'右肩顶'}
for x,rows in [(42,list(labels)[:10]),(665,list(labels)[10:])]:
    bar(x,147,593,44,ink)
    text(x+12,176,'定位点',16,paper,'Heavy')
    text(x+141,176,'节点名称',16,paper,'Heavy')
    for i,axis in enumerate('XYZ'):
        text(x+391+i*92,176,axis,15,paper,'Helvetica-Bold','right')
    for idx,name in enumerate(rows):
        point=structure['slots'][name]
        y=221+idx*42
        if idx%2==0:
            bar(x,y-27,593,41,'#E3E9EA')
        text(x+12,y,labels[name],16,ink)
        text(x+141,y,name,14,blue,'Helvetica-Bold')
        for j,value in enumerate(point['stand']):
            text(x+391+j*92,y,f'{value*1000:.1f}',15,ink,'Helvetica','right')
bar(42,630,1216,1.5,line)
text(43,676,'手腕与武器',20,green,'Heavy')
text(43,717,'右腕轴至后握把约 296 mm，左腕轴至护木托点约 250 mm。',16)
text(43,747,'这是装配姿势的空间距离。动画中双手各自随原骨运动。',16)
text(43,777,'盾座双孔中心距 84 mm。枪口和两个握点均随右手骨。',16)
text(665,676,'足底与上缘',20,green,'Heavy')
text(665,717,'足底用最低 1 mm 内的外缘估算，沿鞋底中线定位前掌和后跟。',16)
text(665,747,'盔顶和肩顶记录装配姿势的最高点，转动后最高点可能改变。',16)
text(665,777,'局部坐标、轴向、骨骼层级与逆绑定矩阵见结构数据文件。',16)
text(43,826,'带挂点的 GLB 保留 B2 的原网格和蒙皮。新增节点仅作装配定位，未增加变形骨或内嵌动作。',15,amber)
finish()
book.save()
print(OUTPUT)
