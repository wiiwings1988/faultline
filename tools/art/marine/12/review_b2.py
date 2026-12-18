"""Marine B2 design review. Local-only PLACEHOLDER_SC2 measurements stay in output/."""
import json
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[4]
ART = ROOT / 'docs/units/marine'
OUTPUT = ROOT / 'output/pdf/Marine-12-B2.pdf'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
for tag, style in [('Body', 'Light'), ('Heavy', 'Medium')]:
    pdfmetrics.registerFont(TTFont(tag, f'/System/Library/Fonts/STHeiti {style}.ttc', subfontIndex=1))

W, H = 1300, 910
paper, ink, blue, dark, amber, line = '#F1F2EF', '#142D41', '#1E579E', '#3D5669', '#A45416', '#B9C5CC'
book = canvas.Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1)
book.setAuthor('断层前线 · 角色设计')
book.setTitle('机枪兵 12 B2 | 小腿甲体量与原画复审')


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
    text(1258, 86, '人族    机枪兵    /    体量复审', 15, dark, 'Body', 'right')
    bar(42, 115, 1216, 1.5, ink)


def finish():
    bar(42, 854, 1216, 1, ink)
    text(43, 884, '断层前线    /    机枪兵高清化试点       ·       内部审阅       ·       2026.12.18', 13)
    text(1256, 884, f'{book.getPageNumber():02d}    /    08', 14, blue, 'Helvetica-Bold', 'right')
    book.showPage()


DATA = ROOT / 'output/Marine-12/B2'
read = lambda name: json.loads((DATA / (name+'.json')).read_text())
art = read('art')['records']
models = read('projections')['frames']
reference = [models[key]['SC2']['mean'] for key in ('front','side')]
old_model = [models[key]['B']['mean'] for key in ('front','side')]
target = art[-2]['pairs']


def board(title, src):
    start(title)
    plate(src, 12, 9, W-24, 830)
    finish()


def label(x,y,s):
    text(x,y,s,20,ink,'Heavy')


def miniature(x,y,view,col):
    # Present a drawing at small scale. Keep the underlying image unmodified.
    book.saveState()
    crop=book.beginPath()
    crop.rect(x,H-y-72,72,72)
    book.clipPath(crop,stroke=0,fill=0)
    plate(view,x+4-col*64,y-55,128,128)
    book.restoreState()


start('机枪兵 12 B2    /    把小腿甲的厚度补回来',
      '本轮只审膝盖到靴口。头肩、臂展、枪盾和站姿沿用 B，现有游戏资产保持原样。')
for x, name, tag, desc, n in [
        (42,'B    /    上一版原画','Concept-B','侧护板收得早，踝部上方留下窄腰。',1),
        (663,'B2    /    本轮推荐稿','B2-Hero','后护板向后撑开，前甲下缘压住靴口。',-1)]:
    label(x,158,name)
    text(x+592,156,f"小腿宽度估读   {art[n]['pairs'][0]:.2f}% H",15,blue,'Body','right')
    plate(tag,x,177,592,558)
    text(x,771,desc,18,ink)
text(42,823,'看图重点    /    护膝下方是否还有支撑感，膝盖弯折处是否依然清楚。图中为绘画提案，装配依据见第 4 页。',16,amber)
finish()

start('战场视距    /    先看缩小后的腿甲',
      '左侧是 B2 俯仰原画，右上是制作人提供的 12 B 局内截图。两者光照、视角和选择状态不同。')
plate('B2-Angles',42,138,690,690)
label(766,164,'12 B    /    制作人反馈')
plate('B-Feedback',799,181,402,278)
text(766,499,'“没有装甲的厚重感了”',23,ink,'Heavy')
text(766,531,'四人画面里，肩甲很醒目，膝下却容易看成一条暗带。',16)
bar(766,560,492,1,line)
label(766,597,'斜俯原画的缩小对照')
for row, (name,tag) in enumerate([('B','B-Angles'),('B2','B2-Angles')]):
    y=618+row*80
    text(766,y+43,name,17,blue,'Helvetica-Bold')
    for col in range(6):
        miniature(810+col*73,y,tag,int(col>=3))
text(766,808,'左三为前斜俯，右三为后斜俯。小图仅作轮廓参考。',15,amber)
finish()

start('四向复量    /    正面宽度与侧面厚度分开看',
      '膝到踝的投影连线上取 50% 至 66%，垂直量单腿外廓，按脚底到盔顶的高度 H 换算。')
plate('B2-Elevations',42,136,1216,405)
for cx,name in [(242,'正面'),(521,'角色右侧'),(794,'角色左侧'),(1056,'背面')]:
    text(cx,568,name,17,blue,'Heavy','center')
for x,title,index in [(42,'正面宽度',0),(663,'侧面厚度',1)]:
    label(x,614,title)
    text(x+590,612,'占 H 的比例',15,dark,'Body','right')
    for i,(key,data,col) in enumerate([('SC2 原模',reference,blue),('B 原画',art[0]['pairs'],'#9E785A'),
                                      ('12 B 模型',old_model,'#BD6724'),('B2 原画',target,'#13776E')]):
        y=647+i*39
        text(x,y,key,16,ink,'Heavy' if i==3 else 'Body')
        bar(x+120,y-12,392,12,'#DFE4E5')
        bar(x+120,y-12,data[index]*392/24,12,col)
        text(x+590,y,f'{data[index]:.2f}%',17,col,'Helvetica-Bold','right')
text(42,829,'原模与 12 B 取同帧正交投影，原画按关节位置估读。B2 正面略窄、侧面略厚，试装以实测截面为准。',16,amber)
finish()

board('04   B2 小腿甲装配提案','B2-Greave')
board('05   检查点 2    /    全身原模与 12 B',DATA/'body.png')
board('06   检查点 2    /    小腿六处截面',DATA/'sections.png')
board('07   检查点 2    /    动作与遮挡',DATA/'field.png')
board('08   检查点 2    /    常用视距',DATA/'field-1x.png')
book.save()
print(OUTPUT)
