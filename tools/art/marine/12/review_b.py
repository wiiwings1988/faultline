"""Assemble the approved B concept and the unapproved fitting proposals, without a game build."""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[4]
ART = ROOT / 'docs/units/marine'
OUTPUT = ROOT / 'output/pdf/Marine-12-B.pdf'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
for tag, style in [('Body', 'Light'), ('Heavy', 'Medium')]:
    pdfmetrics.registerFont(TTFont(tag, f'/System/Library/Fonts/STHeiti {style}.ttc', subfontIndex=1))

W, H = 1300, 910
paper, ink, blue, dark, amber, line = '#F1F2EF', '#142D41', '#1E579E', '#3D5669', '#A45416', '#B9C5CC'
book = canvas.Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1)
book.setAuthor('断层前线 · 角色设计')
book.setTitle('机枪兵 12 B | 多视图与装配提案')


def bar(x, y, width, height, color):
    book.setFillColor(HexColor(color))
    book.rect(x, H-y-height, width, height, stroke=0, fill=1)


def text(x, y, words, size=17, color=dark, font='Body', align='left'):
    book.setFillColor(HexColor(color))
    book.setFont(font, size)
    {'left': book.drawString, 'right': book.drawRightString,
     'center': book.drawCentredString}[align](x, H-y, words)


def plate(tag, x, y, width, height):
    path = str(ART / f'Marine-12-{tag}.png')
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
    text(1258, 52, 'FAULTLINE    /    M 12 B', 17, blue, 'Helvetica-Bold', 'right')
    text(1258, 86, '人族    机枪兵    /    角色设定', 15, dark, 'Body', 'right')
    bar(42, 115, 1216, 1.5, ink)


def finish():
    bar(42, 854, 1216, 1, ink)
    text(43, 884, '断层前线    /    机枪兵高清化试点       ·       内部审阅       ·       2026.12.18', 13)
    text(1256, 884, f'{book.getPageNumber():02d}    /    06', 14, blue, 'Helvetica-Bold', 'right')
    book.showPage()


def note(x, y, n, title, *lines):
    text(x, y, n, 16, blue, 'Helvetica-Bold')
    text(x+42, y, title, 22, ink, 'Heavy')
    for i, words in enumerate(lines):
        text(x+42, y+38+28*i, words)


start('机枪兵 12 B    /    低背包与屈肘持枪', '已选主原画。以下补图用来确认外壳和装备的装配方式，左右均以角色自身为准。')
plate('Concept-B', 42, 139, 692, 692)
text(773, 174, '造型基准', 26, blue, 'Heavy')
bar(773, 194, 485, 1, line)
note(773, 241, '01', '让头盔露出肩线', '背包压低，肩甲向外下斜。侧面要能看清金色', '面罩的下缘，以及盔座和领口之间的空隙。')
note(773, 385, '02', '把枪托收回腰侧', '右手握后把，左手从下方托住护木。双肘保留', '弯曲，枪身横过腰前，露出膝上腿甲。')
note(773, 529, '03', '把短盾固定在左前臂', '盾座跟随前臂。左手仍可托枪，肩甲也能独立', '转动。先看第 6 页的安装提案。')
bar(773, 657, 485, 1, line)
text(773, 700, '材质分区', 20, ink, 'Heavy')
for x, c, label in [(773, '#234E9D', '队色漆'), (891, '#DBA138', '面罩'), (997, '#E8DFCB', '骨白漆'), (1111, '#918778', '暖灰铸钢')]:
    bar(x, 722, 24, 24, c)
    text(x+34, 741, label, 16)
text(773, 797, '色块仅示意分区。玩家换色范围以肩壳、短盾和靴面为主。', 15, amber)
finish()

start('四向轮廓    /    装备齐全', '前后看肩宽、腿长和背包高度。左右对照两只手的分工和盾板的位置。')
plate('B-Elevations', 42, 143, 1216, 406)
for x, title in [(241, '正面'), (519, '角色右侧'), (792, '角色左侧'), (1058, '背面')]:
    text(x, 583, title, 19, blue, 'Heavy', 'center')
bar(42, 613, 1216, 1, line)
note(43, 661, '01', '右肩耐磨片', '两块骨白护片上下排列。按主稿，', '每片保留一枚深色主螺栓。')
note(450, 661, '02', '左肩徽与短盾', '肩徽沿用本作人族矢量图。短盾保留', '金属包边与一条竖槽，固定点见第 6 页。')
note(865, 661, '03', '低位散热背包', '两道浅色护梁压在格栅上方，中央脊', '分隔左右散热窗，盔顶仍然可见。')
text(43, 820, '侧视补图中多出的护片螺栓、盾缘铆钉以及肩徽细线不作为零件数量的依据。', 15, amber)
finish()

start('上下视角    /    战场辨识', '顶向看装备占用的空间。斜俯方向接近战场观察角度，用来判断面罩、肩壳和背部的辨识度。')
plate('B-Angles', 42, 139, 692, 692)
for i, words in enumerate([
        ('左上    顶向', '观察枪身相对胸甲的前伸量。左臂外侧的短盾', '要给肩甲前缘留出活动空间。'),
        ('右上    仰视', '沿枪底找到弹匣、护木和左掌。检查前臂甲的', '下沿是否允许手腕托起护木。'),
        ('左下    前方斜俯', '金面罩位于两片蓝肩之间。即使缩小轮廓，', '枪口方向和短盾也要容易区分。'),
        ('右下    后方斜俯', '两道骨白护梁和双格栅标出背向。左右肩的', '漆面要能连成清楚的队色区域。')]):
    note(773, 192+i*148, f'{i+1:02d}', *words)
    bar(773, 305+i*148, 485, 1, line)
text(773, 794, '这些视角为绘制参考，未做正交配准或局内缩放验证。', 15, amber)
finish()

start('卸枪卸盾    /    腰髋与前臂', '卸下武器和盾板，露出胸甲下缘、腰封、髋甲与前臂外侧。保持同一套身体比例。')
plate('B-Bare', 42, 132, 1216, 570)
note(54, 742, '01', '正面    腰部弯折', '胸甲和髋甲分开，之间露出软腰封。抬腿时要给大腿甲', '上沿留出空间，避免用长前臂盖住髋部。')
note(673, 742, '02', '左前方    盾座接口', '左前臂硬甲留两个安装位，盾座不跨腕环或肘窝。', '本页是放松姿势，持枪时的肘角和握点另见第 6 页。')
finish()

for title, tag in [('头肩剖面与装配关系', 'B-Head'), ('双手握枪与左臂短盾安装', 'B-Grip')]:
    start(title)
    plate(tag, 10, 11, 1280, 827)
    finish()
book.save()
print(OUTPUT)
