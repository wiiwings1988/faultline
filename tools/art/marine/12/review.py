"""Local art review book. PLACEHOLDER_SC2 source plates stay outside the release tree."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader

root=Path(__file__).resolve().parents[4]
folder=root/'.work/marine12'
output=root/'output/pdf/Marine-12.pdf'
output.parent.mkdir(parents=True,exist_ok=True)
art=root/'docs/units/marine'
A=art/'Marine-12-Concept-A.png'
B=art/'Marine-12-Concept-B.png'
turns=art/'Marine-12-Concept-B-Views.png'
ref=folder/'poses/Marine-12-Reference-Stand.png'
for tag,style in [('Body','Light'),('Heavy','Medium')]:
    pdfmetrics.registerFont(TTFont(tag,'/System/Library/Fonts/STHeiti '+style+'.ttc',subfontIndex=1))
W,H=1300,910
paper='#F1F2EF'; ink='#142D41';blue='#1E579E';dark='#3D5669';rust='#A45416'
file=canvas.Canvas(str(output),pagesize=(W,H),pageCompression=1)
file.setAuthor('断层前线 · 角色设计')
file.setTitle('机枪兵 12  /  结构底图与高清原画')
def rect(x,y,w,h,c):
    file.setFillColor(HexColor(c))
    file.rect(x,H-y-h,w,h,fill=1,stroke=0)
def tx(x,y,s,size=18,c=ink,font='Body',end=False):
    file.setFont(font,size);file.setFillColor(HexColor(c))
    (file.drawRightString if end else file.drawString)(x,H-y,s)
def pic(path,x,y,w,h):
    path=str(path)
    iw,ih=ImageReader(path).getSize()
    k=min(w/iw,h/ih)
    file.drawImage(path,x+(w-k*iw)/2,H-y-h+(h-k*ih)/2,iw*k,ih*k,mask='auto')
def page(title):
    rect(0,0,W,H,paper)
    file.bookmarkPage('p'+str(file.getPageNumber()))
    file.addOutlineEntry(title,'p'+str(file.getPageNumber()))
def head(title,desc):
    page(title)
    rect(42,33,6,60,blue)
    tx(65,58,title,32,ink,'Heavy')
    tx(66,91,desc,16,dark)
    tx(1258,52,'FAULTLINE     /     M 12',17,blue,'Helvetica-Bold',True)
    tx(1258,86,'人族     机枪兵     /     方向评审',15,dark,'Body',True)
    rect(42,115,1216,1.5,ink)
def foot():
    rect(42,854,1216,1,ink)
    tx(43,884,'断层前线    /    机枪兵高清化试点       ·       内部审阅       ·       2026.12.18',13,dark)
    tx(1256,884,'%02d    /    05'%file.getPageNumber(),14,blue,'Helvetica-Bold',True)
    file.showPage()
def duo(a,b):
    for x in [42,664]:rect(x,176,594,550,'#DFE4E6')
    pic(a,42,161,594,578)
    pic(b,664,176,594,550)
def note(x,y,s):tx(x,y,s,17,dark)
head('机枪兵 12    /    从结构到原画','先看头盔能否从肩线中露出，再看双臂能否以自然的弯曲角度托住枪。')
tx(43,154,'01   原模型  ·  待机结构',21,ink,'Heavy')
tx(635,153,'SC2    /    STAND   1.30 s',14,blue,'Helvetica-Bold',True)
tx(665,154,'02   本作原画  ·  B 版',21,ink,'Heavy')
tx(1257,153,'推荐方向',16,blue,'Heavy',True)
duo(ref,B)
note(43,765,'从本地原生骨架取姿，按部件分色。头盔露出肩峰，双肘弯曲，')
note(43,793,'枪身横过腰前。高盾随左肩链运动。')
note(665,765,'降低背包、收肩冠，保留右肩双耐磨片和左肩人族徽记。')
note(665,793,'手盾缩为前臂短板。朝向与握点仍需在装配图里校准。')
tx(43,833,'结构图来自网格投影。原画以该帧为构图参照，尚未做逐点配准。',14,rust)
foot()
for title,pth in [('原模型 · 绑定姿势',folder/'bind/Marine-12-Reference-Bind.png'),('原模型 · 动作与战场视角',folder/'poses/Marine-12-Reference-Poses.png')]:
    page(title)
    pic(pth,18,6,W-36,845)
    foot()
head('A 与 B    /    保留哪种重甲轮廓','两张都是本作设计。比较背包高度、头肩间距、枪身高度和膝上方的空间。')
tx(43,154,'A   高背包  ·  低位横枪',21,ink,'Heavy')
tx(665,154,'B   低背包  ·  屈肘托枪',21,ink,'Heavy')
tx(1257,153,'推荐方向',16,blue,'Heavy',True)
for x,img in [(42,A),(664,B)]:
    rect(x,176,594,558,'#DFE4E6')
    pic(img,x,176,594,558)
note(43,776,'顶部格栅高出头盔，背部体积更重。枪身贴近大腿，')
note(43,805,'双臂显长，留作对照。')
note(665,776,'背桥降到盔顶附近，枪托向腰侧收，腿部轮廓更完整。')
note(665,805,'保留重甲厚度，同时让面罩和肩甲各有清楚的轮廓。')
foot()
head('B 版    /    侧面、背面与战场斜俯','原画补视图。左右均以角色自身为准。侧面核对盔缘，背面看双格栅，俯视看队色与短盾。')
pic(turns,42,135,1216,608)
for x,t,s in [(43,'右侧','两块耐磨片留在右肩，前缘给头盔让位。'),(455,'背面','双格栅分列于背桥下，短盾在左臂外侧。'),(861,'左前斜俯','肩徽露在盾上方，枪和左手保持可辨。')]:
    tx(x,779,t,20,ink,'Heavy')
    tx(x,811,s,16,dark)
tx(43,838,'待补确认    /    左臂内侧、盾座截面、枪与双手的顶视图。护片紧固件数和徽记细线以分件定稿为准。',14,rust)
foot()
file.save()
print(output)
