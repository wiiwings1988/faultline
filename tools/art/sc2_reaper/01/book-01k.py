"""Right-hand component review. Use direct, uncropped Blender shots."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics as fonts
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
root=Path(__file__).resolve().parents[4]
art=root/'docs/units/sc2_reaper'
out=root/'output/pdf/Reaper-01K.pdf'
out.parent.mkdir(exist_ok=True,parents=True)
for name,file in [('Body','STHeiti Light.ttc'),('Head','STHeiti Medium.ttc'),('DIN','Supplemental/DIN Alternate Bold.ttf')]:
    fonts.registerFont(TTFont(name,'/System/Library/Fonts/'+file,subfontIndex=1 if name!='DIN' else 0))
w,h=1200,825
p=canvas.Canvas(str(out),pagesize=(w,h),pageCompression=1)
p.setTitle('断层前线  /  死神 01K  ·  右侧翼组')
p.setAuthor('断层前线  /  人族单位设定')
p.setCreator('断层前线')
p.setSubject('右侧翼组装配、肩甲与浮游炮机构')
bg='#0e1723'
white='#edf4fb'
aqua='#5bdece'
fog='#abc1d1'
gold='#ffc074'
rule='#374e63'
def text(t,x,y,size=16,face='Body',color=white,align='left'):
    p.setFont(face,size)
    p.setFillColor(HexColor(color))
    (p.drawString if align=='left' else p.drawRightString)(x,h-y,t)
def rect(x,y,dx,dy,color):
    p.setFillColor(HexColor(color))
    p.rect(x,h-y-dy,dx,dy,fill=1,stroke=0)
def img(name,x,y,dx,dy):
    im=ImageReader(str(art/('Reaper-01K-'+name+'.png')))
    iw,ih=im.getSize()
    f=min(dx/iw,dy/ih)
    p.drawImage(im,x+(dx-iw*f)/2,h-y-(dy+ih*f)/2,iw*f,ih*f)
def page(title,tag):
    no=p.getPageNumber()
    key='p%d'%no
    p.bookmarkPage(key);p.addOutlineEntry('%02d  %s'%(no,title),key)
    rect(0,0,w,h,bg)
    rect(42,32,30,4,aqua)
    text('断层前线    /    人族    /    死神    +    01K',88,40,15,'Body',fog)
    text(tag,1158,40,17,'DIN',gold,'right')
    text(title,41,104,41,'Head')
    rect(42,763,1116,1,rule)
    text('2026.12.19     /     右侧部件试装     /     Blender 离线返图',42,795,15,'Body',fog)
    text('%02d'%no,1158,796,19,'DIN',aqua,'right')
def finish(line):
    text(line,42,737,18,'Body',fog);p.showPage()
def cap(x,y,k,t):
    text(k,x,y,17,'DIN',aqua);text(t,x+35,y,18,'Head')
page('死神    /    右侧翼组试装','01K    /    ASSEMBLY')
img('Fold',42,131,448,541)
img('Deploy',508,131,650,541)
cap(42,695,'01','收翼时，肩甲外侧露出人族徽记')
cap(508,695,'02','展翼时，上环转平，下环留下，叶轮筒飞到翼外')
finish('沿用 01J。只装配背轨、右半身护甲、持枪手和一组上下翼，先判断收放后的体量与相互遮挡。')
page('肩甲与主羽    /    共用人族徽记','02     /     ARMOR')
img('Crest',42,133,506,424)
img('Stamp',563,133,595,424)
cap(42,602,'A','右肩外甲')
cap(563,602,'B','上翼第二片主羽')
for x,a,b in [(42,'深色底板和浅色浮雕跟随上臂转动。','铸铁外壳、裸钢护边、风琴式护套分层制作。'),(563,'徽记沿用项目六片式铸件，主羽两面各装一组。','队色只覆盖短副羽和转子弯叶，灯具和铜轴保持原色。')]:
    text(a,x,648,17);text(b,x,679,17)
finish('高光沿斜切棱边移动。表面细纹来自离线材质，GLB 仅保留分件、铸件和基础金属材质。')
page('收翼    /    四向装配','03     /     STOWAGE')
for i,(name,caption) in enumerate([('Parked','后视'),('Side','右侧'),('Plate','正视'),('Inside','内侧')]):
    x=42+i*282
    img(name,x,139,270,420)
    cap(x,596,'0'+str(i+1),caption)
text('H 为站直盔顶到靴底。收拢时，右上环心距背部中线 0.159 H，右下环心距中线 0.135 H。',42,663,18)
finish('上翼羽轴增加了背向错层。向背后伸出的厚度仍需与左侧、头盔和整身姿态一起复核。')
page('投弹抬臂    /    观察肩背间隙','04     /     REACH')
for i,(name,caption) in enumerate([('Outer','低持枪'),('Arc','参考 0.171 秒'),('Reach','参考 0.198 秒')]):
    x=42+i*376
    img(name,x,127,364,410)
    cap(x,574,'0'+str(i+1),caption)
text('肩甲跟随上臂，翼根固定在背轨上。腰侧保留一枚橙色 KD8，便于判断握枪手和爆破筒的相对位置。',42,648,18)
text('取原投弹动作的肩肘、肘腕和枪口方向，映射到新臂长。中间过渡单独制作，尚未接入完整骨架。',42,683,18)
finish('本页只看抬臂动作。未演示取弹、投掷或伤害结算，也未做连续碰撞验收。')
page('展翼    /    上环转平与下环离舱','05     /     TRANSITION')
for i,(name,caption) in enumerate([('Extending','折臂打开'),('Lift','四个挂点中的右侧两台'),('Front','红队对空形态')]):
    x=42+i*376
    img(name,x,138,364,393)
    cap(x,573,'0'+str(i+1),caption)
text('上翼的两节连杆带动外铰，四片主羽错层展开。上环单独倾转，面向上方。',42,643,18)
text('下翼的三片主羽留在环上。叶轮筒离舱时，短副羽继续显示玩家色。',42,675,18)
finish('保留展开时下翼与上翼的 82% 展宽关系。该比值以对称展开后的羽尖为准，各角度的投影会改变。')
page('下翼    /    锁爪、转子与双炮','06     /     CARTRIDGE')
for i,(name,caption) in enumerate([('Spin','离环后转平'),('Cannon','两级滑轨伸出炮口'),('Seat','收炮对轴后合锁')]):
    x=42+i*376
    img(name,x,152,364,348)
    cap(x,544,'0'+str(i+1),caption)
text('三组锁爪缩回。叶轮筒向背后退出 0.130 H，再移向本侧，绕开翼片后伸炮。撤退时先收炮，跟随正在转向的背架。',42,620,17)
text('环座内径 0.148 H，收拢外径 0.140 H。按名义直径计算，入环单边余量 0.004 H。',42,658,17)
finish('入环尺寸只说明设计值。最外铰帽和收拢炮管仍需在完整动作里复核。')
page('上下视角    /    双炮和翼尖','07     /     PLAN')
img('Top',40,130,805,285)
img('Below',40,420,805,285)
for j,(k,name,a,b,c) in enumerate([('01','俯视','最外侧是脱离后的叶轮筒。','两支炮管指向角色前方，','与手枪分开驱动。'),('02','仰视','上环背面可见承力支架。','双炮收在叶轮筒下侧，','机身保留空环与下翼。')]):
    y=196+288*j
    cap(859,y,k,name)
    for i,t in enumerate([a,b,c]):text(t,859,y+53+28*i,17,'Body',fog)
finish('本轮待审右侧翼组与徽记。整身基础模型、战场低模、正式动画和整局接入均在后续阶段。')
p.save()
print(out)
