"""Produce offline art cards, schedule and inventory for atlas 01.

Run .work/atlas-01/venv/bin/python -B tools/art/environment/atlas/records.py
after the asset generators and studio.py. The source template and all hand-written
cards remain intact. For XLSX, set ATLAS_NODE_HOME to a Node directory containing
bin/node and node_modules/@oai/artifact-tool when outside the desktop environment.
"""
from pathlib import Path
from hashlib import sha256
from collections import Counter
import json
import os
import struct
import subprocess
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
ART = ROOT/'docs/maps/terrain-art'
PROD = ART/'production'
ATLAS = ART/'atlas-01'
OUT = ROOT/'assets/environment/atlas/01'
SCHEDULE = ATLAS/'生产记录.xlsx'
TEMPLATE = PROD/'地貌生产与评审模板.xlsx'
MANIFEST = ATLAS/'manifest.json'
TREE = ROOT/'assets/environment/terrain-lab/01/tree.glb'

def read(path):
    return json.loads(path.read_text(encoding='utf8'))

def rel(path):
    return path.relative_to(ROOT).as_posix()

def digest(path):
    return sha256(path.read_bytes()).hexdigest()

# Authoring notes address individual variants, not scores or claims of acceptance.
OBSERVATIONS = """
G01 大片铺开后找重复石斑。下雨时细粒起伏应透过湿膜可见
G02 在裸土旁查看泥色和低洼湿边，晴天也要能识别泥地
G03 检查静水岸线倒影与岸草前后关系|沿河弯平移，检查流向与河道是否一致
G04 检查短草根部露土，避免稀草遮住行军落点
G05 低角度看圆砾受光，避免石子全呈相同大小|并排查看断面尖角与投影，确保碎片和圆砾能分开读
G06 在工业样场核对板缝与车道边梁，普通地图不铺路|低照度下观察室内细板缝是否闪烁，普通地图不铺方格金属地面
G07 在材质样片上检查骨料尺度与修补边缘，不向普通地图扩展路网
G08 贴近甲板边缘观察暗部层次，视差另在场景核对
G09 查看甲板模块与舷壁的接缝，避免明线看成可走边界
G10 检查排水低点的氧化色层次与锈渣明暗
G11 侧光观察装甲坡口，留意金属高光抢过队色|确认检修盖和周边压条有清楚的材质分界
G12 掠射光下检查电池栅线的摩尔纹和眩光
G13 在支架上查看栈道格孔透空，确认下层没有穿透上层
G14 在检修井上方核对开孔与井壁，亮点应弱于单位标识
G15 压低热流边缘亮度复看交火，避免熔浆淹没技能色
G16 对照流动岩浆看凝壳板块与暗缝余热能否被区分
G17 对照主坡方向检查片岩层理，长段避免剥落轮廓重复
G18 看枝叶密度和渐露土的边界，检查单位脚边是否发花
G19 核对断板与泥土间隙，避免露出规整底网|跨相邻石板观察拼缝和磨损方向
G20 在丛林树影下查看刻槽深度及积水痕|对照冷色暮光裂隙，避免嵌纹亮得像交互目标
G21 在沙土过渡区检查开裂尺度、翘边与缝沙
G22 检查长风脊连续性，浅色地面不固定解释为雪|查看盆底沉积纹向四周消退的区域
G23 检查大块层状断口与小碎石是否仍有尺度差
G24 低亮度下检查焦油边缘和气泡，动态慢涌另验
G25 掠射光查看磨痕与冰下裂层，避免反射遮住选圈
G26 清天气层后检查常年底雪是否仍有颗粒变化|与雪原相接处检查雪包起伏和方向性漂移
G27 检查窄裂槽的冷光是否误导为禁行边界
G28 观察环形冲刷纹，核对视觉沉降与原图可走范围
E01 对比草土斑块边缘，检查碎边是否规律重复|平移并检查两种底色过渡有无直线色阶
E02 检查碎屑密度由岩脚向土面衰减|检查连续露头在坡度改变处有无翘边
E03 直段相接核对崖唇和崖脚|绕外角观察端面是否露空|凹角检查背坡穿插或遮蔽过重|先目测坡口再对照通行面，检查上下坡肩净宽和选圈贴合
E04 查看陡岸断面吃水深度与水面交线|用浅水和高水位对照泥岸边缘
E05 检查整边沿线是否有漏光和高差|检查碎边末端是否残留连续直切面
E06 保持台基顶面连续，接缝处不能见底|核对转角两面厚度与护角遮挡|入口两侧墙脚应给通道留出完整净宽
E07 平接板边相邻时检查共面闪烁|近看槽底深度，确认栅条没有封死湿缝
E08 对照上下层边线看侧墙收口|绕平台外角确认上下层轮廓相接|俯视井沿、内壁与设备避让，复核井口禁建区|检查上坡起止标高和侧唇净宽
E09 检查护边没有伸入可走平台|查看外露骨架与远方深空的遮挡层次
E10 对齐栈道端头中心和踏面高度|从侧面核对支座两端受力点有无脱空
E11 熔缘沿流向伸展，复看低亮度余辉|比较凝壳裂带与热流的明暗差
E12 核对下切边界与低洼区的坡脚|查看上抬边缘和高处承载面的连续性
E13 检查岸边黏附带和气泡，留意高光会不会被看作浪花
E14 查看碎冰带是否与岸线同向、切入水面|对照雪原检查雪沿压覆裸土的厚度
D01 从偏冠反方向看根脚支撑|从树干下方向上查主枝连接|沿低垂树枝行军核对血条遮挡
D02 检查大冠内部主枝和叶簇的支撑|查看叶片褶缝和扇尖分叉的剪影|转动观察多株从根脚分离的轮廓
D03 检查雪挂在针叶尖端的厚度|核对雪帽下圆冠的层次和亮暗对比|远看细枝闪烁与枝端果实辨识
D04 看断面木刺和内外木色差|斜视弯折处是否断裂或露缝
D05 检查剑叶中脊和刺尖的逆光轮廓|观察柱形分叉连接和棱刺方向|看低矮尖刺有无被误读为机关
D06 查看矮枝和果实对草面的遮挡|复看弯叶两侧羽片的连接|检查密叶丛中心是否过黑
D07 检查细叶根部与剪影闪烁|核对花瓣颜色不会被读成队色|检查干穗与草叶的生长倾角
D08 查看最高切面的斜向轮廓|检查双峰间的分界和低部接触|观察堆石底部有无悬空|密铺后检查散块的间距和朝向
D09 对齐薄岩层理，核对片间明暗|检查堆心和外圈碎块的接触|保持下缘入土，避免按最低点抬高整个石组
D10 远看尖顶能否和普通岩块区分|检查两支尖岩的分叉面和交叠|检查窄颈对上层檐石的支撑
D11 看热脉能否沿切面连续|检查暗火口底部和周边岩脊|从斜上方看喷口内壁与余热
D12 对照水位查浅礁水线与附着物|观察尖岩露出水面的轮廓和湿线
D13 确认冰片边缘厚度及裂线|看层叠浮冰最下层有没有脱水|检查尖冰方向及尖端高光
D14 观察眼眶内凹、颧弓、缺角和牙列|看弯曲脊椎上棘突的连续性|沿肋骨开口复看与地面的支点|比较骨节截面、散骨叠压和埋深
D15 看环状口缘是否留出可辨空腔|看触须与坑缘交叠和吸盘朝向|斜俯视检查管口深浅和内壁
D16 检查囊皮肋线与发光面积|核对分叉末梢发光不遮住血条|看菌盖与菌柄衔接及下方褶片
D17 俯视冲击中心和放射碎石|查看塌边与散板朝向|检查螺纹向坑心收束时是否重叠
D18 查看干裂多边形边缘贴地|对照技能高光检查冷裂缝亮度|看冰裂次级分叉在缩小时是否闪烁
D19 在样片检查碎板断缘入地|检查补片压条、铆钉与原面高差|观察磨损斑点是否掩盖原路面
D20 斜视浅洞内壁和洞前碎石|检查深洞背板遮光、洞口悬石和误认通路风险
D21 对照真坡口检查风化边缘不会被看成楼梯|检查塌石由崖根到外围的粒径变化|看豁口两侧是否支撑崖肩并保持阻挡轮廓
D22 观察单管内壁和管沿厚度|检查两口间距与背板宽度|斜看栅孔和排水槽的深浅
D23 核对金属桥中心、桥沿和两端标高|观察石拱跨距、桥脚入岸深度|检查端接件搭在岸边有无缝隙
D24 查看踏板上下口与地面接边|观察踏步落差与坡面拾取是否一致
D25 查看凿壁封面是否误导通行|检查门框嵌入侧壁的深度
D26 看断口与柱础的连接|确认残墙两端都能独立收口|看倒伏石构件的实际落脚点
D27 斜看圆座边缘和接地|核对方台转角高度与上层支承|检查残缺台阶不会暗示可走
D28 看石翼展开时与相邻墙体的间隙|观察弧面金属反光和负形
D29 检查拱门净空会否误读成入口|观察斜光下浮雕的深度|核对遗构与可攻击炮塔的轮廓区别
D30 复看檐口阴影下的门面|看上层突出部是否遮住单位|核对摊位棚盖与支脚落地
D31 观察落地牌的方向和支架遮挡|核对背面贴墙深度|检查灯箱亮度低于战斗提示
D32 对照矿点查看气站标识会否混淆|查看机房通风口与墙脚|检查屋顶天线对邻近目标的遮挡
D33 看棚布张力和绳脚落点|核对帐布、入口与地面闭合
D34 查看圆罐环箍连接|核对球罐支腿与罐身受力|检查多罐间空隙不会被误判成小路
D35 观察设备舱破口层次|看废料堆中心与外围疏密|观察断管截面和内腔遮光|确认残机剪影与存活单位区分
D36 查看箱角保护条|检查叠放接触面和重心|核对长货架中间跨距与落脚
D37 观察圆风口环形开孔|斜看格栅是否产生摩尔纹|检查叶片与轮毂的活动净空
D38 核对单盘仰角和支座|看多盘阵列是否相互穿插
D39 检查塔脚展开范围|复看短天线在缩小时的细杆闪烁|看塔尖和目标标线有无重叠
D40 看底座托环和球面反光|检查悬挂点及垂直净空
D41 观察展开时支架边距|核对折叠态转轴和板间厚度
D42 检查基桩下缘嵌入量|对照平台看仪器与座面间隙|查看端子和线束方向
D43 复看竖门侧框上下收口|检查舱盖贴地时有无闪烁|看孔口是否暗示可交互
D44 看屏幕亮度与面板朝向|沿墙检查灯条背面间隙和指示亮度
D45 核对吊臂悬伸与底座承载|查看双轨间距和吊钩下方净空
D46 检查齿顶边缘闪烁和轮毂接位|核对链轮节距及转动空间
D47 检查钻头轴线和支脚|看采掘臂关节与机身是否相碰
D48 复看金属板件叠压与锐角|检查不同材料的边缘和埋深
D49 对齐护栏立柱间距|检查格挡转角和侧面遮蔽|看管廊顶部支座及管路连续性
D50 核对孔口和掩板边缘，避免提示不存在的武器交互
D51 检查直管两端的轴心高度|看回弯处内外径和法兰净空|观察地埋段穿入地面的过渡
D52 在崖唇看短冠悬伸和根系抓附范围|对照第三版试拼查看两脚受力、岩面贴合与偏冠遮挡
"""

def observations(catalog):
    rows=dict(line.split(' ',1) for line in OBSERVATIONS.strip().splitlines())
    return {k:obs for row in catalog
            for k,obs in zip(row['variants'],rows[row['group']].split('|'),strict=True)}

def bbox(points):
    lo=points.min(axis=0)
    hi=points.max(axis=0)
    return {k:np.round(v,4).tolist() for k,v in [('min',lo),('max',hi),('size',hi-lo)]}

MOTION={'swing':'抖动或摆动','breathe':'涨缩','turn':'转向','spin':'连续旋转','slide':'滑动'}
OUTLETS={'spore':'孢子','vent':'排气','ember':'火星','pollen':'花粉'}
LABELS={**MOTION,'glow':'发光',**OUTLETS}

def ambient_totals(records):
    tagged=[r['ambient'] for r in records if r.get('ambient')]
    kinds=Counter(n['kind'] for nodes in tagged for n in nodes)
    return dict(items=len(tagged),nodes=sum(kinds.values()),
                motion=sum(kinds[k] for k in MOTION),glow=kinds['glow'],
                outlets=sum(kinds[k] for k in OUTLETS),byKind=dict(sorted(kinds.items())))

def glb(path,reuse=False):
    data=path.read_bytes()
    meta_len=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+meta_len])
    start=28+meta_len
    roots=doc['scenes'][doc.get('scene',0)]['nodes']
    nodes=doc['nodes']
    groups={'D52-02':roots} if reuse else {nodes[i]['name']:[i] for i in roots}
    def read_positions(accessor):
        acc=doc['accessors'][accessor]
        view=doc['bufferViews'][acc['bufferView']]
        if acc['componentType']!=5126 or acc['type']!='VEC3' or 'sparse' in acc:
            raise ValueError('需要未压缩的浮点坐标')
        offset=start+view.get('byteOffset',0)+acc.get('byteOffset',0)
        return np.ndarray((acc['count'],3),dtype='<f4',buffer=data,offset=offset,
                          strides=(view.get('byteStride',12),4))
    def transform(node):
        if 'matrix' in node:
            return np.array(node['matrix']).reshape(4,4).T
        x,y,z,w=node.get('rotation',(0,0,0,1))
        rot=np.array([[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)],
                      [2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x)],
                      [2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]])
        mat=np.eye(4)
        mat[:3,:3]=rot@np.diag(node.get('scale',(1,1,1)))
        mat[:3,3]=node.get('translation',(0,0,0))
        return mat
    def visit(index,parent,parent_name,events):
        node=nodes[index]
        local=transform(node)
        mat=parent@local
        # Motion belongs to a node, not necessarily to a primitive. Empty
        # emitter nodes have no geometry. Never include them in the bounds.
        event=node.get('extras',{}).get('ambient')
        if event:
            events.append(dict(node=node['name'],parent=parent_name,kind=event['kind'],
                slot=event.get('slot',0),axis=np.round(event['axis'],7).tolist(),
                amount=round(event['amount'],6),translation=local[:3,3].round(5).tolist(),
                bindPosition=mat[:3,3].round(5).tolist()))
        if 'mesh' in node:
            mesh=doc['meshes'][node['mesh']]
            for number,prim in enumerate(mesh['primitives'],1):
                if prim.get('mode',4)!=4:raise ValueError('发现非三角面图元')
                p=read_positions(prim['attributes']['POSITION'])
                p=p@mat[:3,:3].T+mat[:3,3]
                n=doc['accessors'][prim['indices']]['count'] if 'indices' in prim else len(p)
                m=doc['materials'][prim['material']]
                surf=m.get('pbrMetallicRoughness',{})
                channels=[k for k in ('baseColorTexture','normalTexture','occlusionTexture',
                          'metallicRoughnessTexture','emissiveTexture') if k in m or k in surf]
                part={'node':node['name'],'mesh':mesh.get('name',node['name']),'primitive':number,
                      'triangles':n//3,'vertices':len(p),'bounds':bbox(p),'material':m['name'],
                      'textures':channels,'vertexColor':'COLOR_0' in prim['attributes']}
                yield part,p
        for child in node.get('children',[]):yield from visit(child,mat,node['name'],events)
    items={}
    for key,indices in groups.items():
        events=[]
        parts,vertices=zip(*(pair for index in indices for pair in visit(index,np.eye(4),None,events)))
        items[key]=dict(asset=rel(path),roots=[nodes[i]['name'] for i in indices],
                       parts=list(parts),bounds=bbox(np.concatenate(vertices)),
                       triangles=sum(p['triangles'] for p in parts),
                       materials=list(dict.fromkeys(p['material'] for p in parts)))
        if events:items[key]['ambient']=events
    return items

CHANNELS={
    'color':'sRGB 干底色',
    'normal':'线性切线空间法线，U 向右、V 向下',
    'mask':'线性遮罩，R 粗糙度、G 金属度、B 自发光权重'
}

def surface(index):
    row,col=divmod(index,6)
    x,y=col*512,row*512
    channels={f:dict(file=rel(OUT/f'surface-{f}.jpg'),usage=role) for f,role in CHANNELS.items()}
    return dict(asset=channels['color']['file'],tile=dict(order=index,row=row,column=col,
        pixelOrigin='top-left',rectXYWH=[x,y,512,512],innerXYWH=[x+8,y+8,496,496],
        inset=8,atlasSize=[3072,3072],channels=channels))

def sources(key,batch):
    group=int(key[1:3])
    build=HERE/batch/'build.py'
    if key=='D52-02':
        build=source=HERE.parent/'terrain-lab/tree/export.py'
        cmd='blender --background --factory-startup --python-exit-code 1 --python '+rel(build)
        return rel(source),rel(build),cmd
    if batch=='surfaces':
        build=HERE/batch/'generate.py'
        name='organic' if group in (1,2,4,5,7,18,19) else 'panels' if group in (6,9,10,11,12,13,14,20) else 'geology'
    elif batch=='edges':
        name='build'
    elif batch=='nature':
        name='flora' if group<8 else 'relics' if group in (14,15,16) else 'strata'
    else:
        name='stoneworks' if group<=29 else 'settlements' if group<=37 else 'instruments' if group<=44 else 'infrastructure'
    source=HERE/batch/(name+'.py')
    return rel(source),rel(build),'python3 -B '+rel(build)

def render_info(batch,index):
    page,i=divmod(index,12)
    r,c=divmod(i,4)
    name=f'{batch}-{page+1:02d}'
    modes=['pbr'] if batch=='surfaces' else ['pbr','clay']
    return {'page':page+1,'row':r+1,'column':c+1,
            **{mode:rel(ATLAS/'renders'/f'{name}-{mode}.jpg') for mode in modes}}

def collect():
    catalog=read(PROD/'catalog.json')
    methods={group:row for row in read(PROD/'methods.json') for group in row['groups']}
    notes=observations(catalog)
    groups={key:row for row in catalog for key in row['variants']}
    sets={key:dict(name=s['name'],usage=use,path=rel(ART/s['card']))
          for s in read(ART/'sets/catalog.json') for key,use in s['members'].items()}
    geometry={}
    for batch in ('edges','nature','structures'):
        geometry.update(glb(OUT/(batch+'.glb')))
    geometry.update(glb(TREE,reuse=True))
    batches={
        'surfaces':sorted(k for k in groups if k.startswith('G')),
        'edges':sorted(k for k in groups if k.startswith('E'))+['D52-01','D52-02'],
        'nature':sorted(k for k in groups if 'D01'<=k[:3]<='D21'),
        'structures':sorted(k for k in groups if 'D22'<=k[:3]<='D51')}
    if set(geometry)!=(set(groups)-set(batches['surfaces'])):
        raise ValueError('模型根节点与款号目录不一致')
    for batch,keys in batches.items():
        sheet=ATLAS/'renders'/(batch+'.json')
        if sheet.exists() and read(sheet)!=keys:
            raise ValueError('组图次序变更，请核对 '+str(sheet))
        for index,key in enumerate(keys):
            g=groups[key]
            method=methods[g['group']]
            source,build,cmd=sources(key,batch)
            rec=dict(id=key,category=g['category'],group=g['group'],name=g['name'],
                     variant=g['variants'][key],batch=batch,stage='首件',owner='Codex',
                     method=method['name'],shared=g['shared'],observation=notes[key]+'。',
                     fit=method['fit'],source=source,build=build,command=cmd,
                     render=render_info(batch,index))
            if key in sets:rec['relatedSet']=sets[key]
            rec.update(surface(index) if batch=='surfaces' else geometry[key])
            yield rec

def vec(values):
    return ' × '.join(f'{n:.2f}' for n in values)

def ambient_detail(rec):
    events=rec['ambient']
    counts=ambient_totals([rec])
    rows=['| 功能 | 节点数 | 幅度 | 节点示例 |','| --- | ---: | --- | --- |']
    for kind,label in LABELS.items():
        matching=[e for e in events if e['kind']==kind]
        if not matching:continue
        values=sorted(set(e['amount'] for e in matching))
        def number(v):
            if kind in OUTLETS:return '沿喷口方向'
            if kind=='breathe':return f'{v*100:g}%'
            if kind=='glow':return f'系数 {v:g}'
            return f"{v:g}"+(' 世界单位' if kind=='slide' else '°')
        span=number(values[0])
        if len(values)>1:span+=' 至 '+number(values[-1])
        rows.append(f"| {label} | {len(matching)} | {span} | `{matching[0]['node']}` |")
    text=['## 动件与发射点',
          f"本次拆出 {counts['motion']} 个运动节点、{counts['glow']} 个亮度节点和 {counts['outlets']} 个发射点。"
          '发射点不计入面数与包围盒。下表记录模型参数，现场动作待看样。',
          '\n'.join(rows)]
    if rec['id']=='D16-03':
        text.append('九株菌球按根部独立摆动。复看时先看一株轻抖，随后观察孢子是否从同株菌盖顶端喷出。相邻菌株的发光点不应同步闪动。')
    elif counts['outlets']:
        a=next(n for n in events if n['kind'] in OUTLETS)
        point=', '.join(f'{x:.2f}' for x in a['bindPosition'])
        text.append(f"首个发射点 `{a['node']}` 在原始姿态下的模型坐标为 ({point})，挂在 `{a['parent']}`。复看粒子离开喷口时的起点和方向。")
    elif counts['motion']:
        text.append('沿运动轴观察往返或连续旋转时的装配间隙，确认支点不漂移。')
    else:
        text.append('逐个触发亮度变化，检查相邻物件是否受共享材质影响。')
    return text

def finish_parent(rec):
    # The archived plate is the initial static release. Keep the old
    # motion and ramp cards too, even when their content was generated.
    if rec['id']=='D52-02' or rec['batch']=='surfaces':return None
    return 2 if rec['id']=='E03-04' or rec.get('ambient') else 1

def card(rec,version):
    key=rec['id']
    home=ART/'cards'/key
    def link(text,path):
        return '['+text+']('+Path(os.path.relpath(ROOT/path,home)).as_posix()+')'
    def tagged(item):
        return link(Path(rec[item]).name,rec[item])
    render=rec['render']
    title=rec['name'] if rec['name']==rec['variant'] else rec['name']+'　'+rec['variant']
    plate=link('材质组图',render['pbr'])
    if 'clay' in render:
        plate=link('灰模组图',render['clay'])+' / '+plate
    lines=[
        f'# {key}　{title}　v{version}',
        f"{rec['category']} / {rec['method']} / 首件 / Codex / 待看样",
        f"**看样重点**　{rec['observation']}",
        f"**图位**　{plate}，第 {render['page']} 页，从左上数第 {render['row']} 行第 {render['column']} 列。",
        f"{link('八组概念概览',rel(ATLAS/'concept.png'))}仅供色域和体量参考。本批未逐款审定原画。",
    ]
    parent=finish_parent(rec)
    if parent:
        finish='按部件区分工业表面、石材与织物，加入边缘磨损和局部积尘' if rec['batch']=='structures' else '按材质分区重做表面细节、粗糙度和接触遮蔽'
        lines.append(f"**版本依据**　沿用[上一版]({parent:02d}.md)的造型和挂点，{finish}。"
                     f"组图仅供旧版造型参考。当前材质见主入口 GM 地貌图鉴，{link('本轮抽查',rel(ATLAS/'Prop-Review.md'))}未逐款验收。")
    if key=='D52-02':
        lines.append('**复用范围**　沿用[第三版试拼](03.md)的中央战场件，含主岩、根、树冠和附属地被。本次 v04 登记复用关系，未重塑模型。左右延伸岩段不计入本款。')
    if 'relatedSet' in rec:
        s=rec['relatedSet']
        lines.append(f"**组合参考**　{link(s['name'],s['path'])}中的{s['usage']}。组合样件的接入范围单独记录。")
    lines.append('## 首件与来源')
    if 'tile' in rec:
        t=rec['tile']
        x,y,w,h=t['rectXYWH']
        u,v,_,_=t['innerXYWH']
        lines.append(f"三张 3,072 × 3,072 图集共用第 {t['row']+1} 行第 {t['column']+1} 列。"
                  f"以左上角为零点，512 × 512 格从 ({x}, {y}) 开始。"
                  f"采样内核从 ({u}, {v}) 开始，宽高均为 496 像素，四边各回绕 8 像素。")
        lines.append('\n'.join(f"- {link(Path(c['file']).name,c['file'])}　{c['usage']}" for c in t['channels'].values()))
        lines.append('组图使用临时承载面，正式地形决定取高和覆盖尺度。本款无独立模型。'+link('采样说明',rel(HERE/'surfaces/README.md')))
    else:
        bound=rec['bounds']
        root='整组根节点' if key=='D52-02' else f'根节点 `{key}`'
        lines.append(f"{tagged('asset')}　{root}，共 {rec['triangles']:,} 个三角面，{len(rec['parts'])} 个图元。"
                     f"按源模型 X、Y、Z 计算，宽 × 高 × 深为 {vec(bound['size'])}，Y 范围 {bound['min'][1]:.2f} 至 {bound['max'][1]:.2f}。"
                     '组图按单件缩放，不能直接比较世界尺寸。')
        if rec.get('ambient') and len(rec['parts'])>7:
            by_mat={m:[p for p in rec['parts'] if p['material']==m] for m in rec['materials']}
            lines.append('| 材质 | 图元 | 三角面 |\n| --- | ---: | ---: |\n'+'\n'.join(
                f"| {m} | {len(group)} | {sum(p['triangles'] for p in group):,} |"
                for m,group in by_mat.items()))
        else:
            lines.append('| 节点与图元 | 材质 | 三角面 |\n| --- | --- | ---: |\n'+'\n'.join(
                f"| `{part['node']}` / {part['primitive']} | {part['material']} | {part['triangles']:,} |" for part in rec['parts']))
        if rec.get('ambient'):
            lines.extend(ambient_detail(rec))
            lines.append(link('逐节点数据',rel(MANIFEST))+f"中按 `{key}` 查看挂接层级、局部轴向与原始位置。同一款内的 `slot` 对应同组事件。")
        elif rec['batch']=='structures':
            lines.append('同一节点按材质合批。独立构件在源脚本中修改。当前记录仅含静态外形。')
    lines.append(f"源文件 {tagged('source')}。在项目根目录运行以下命令重建本款所在资源包。")
    lines.append('~~~sh\n'+rec['command']+'\n~~~')
    lines.append('## 试拼与评审')
    lines.append(rec['fit']+'通行与建造沿用地图规则。')
    if key[:3] in ('G06','G07','G11','D19','E05','E07'):
        lines.append('道路和铺板样件仅供独立工业样场使用。普通地图保留原有建筑底座，不铺设全图路网。')
    scope='本轮只登记材质改版。主入口抽查不代表本款已完成全部邻接、动作和天气对照，目标设备预算和帧耗待核。' if parent else (
        '本轮只登记离线首件。邻接试拼、约 40° 战场镜头下的部队与天气对照、目标设备预算和帧耗待核。')
    lines.append(scope+'正式评审未发起，分数留空。'+link('局内评分说明',rel(PROD/'Review.md')))
    return '\n\n'.join(lines)+'\n'

def assign_cards(records,previous):
    # Generated cards may be refreshed if still byte-identical to our previous
    # manifest. Edited cards, prior versions and manually authored cards survive.
    old={r['id']:r for r in previous.get('items',[])}
    for rec in records:
        key=rec['id']
        folder=ART/'cards'/key
        prior=old.get(key,{})
        parent=finish_parent(rec)
        version=parent+1 if parent else (4 if key=='D52-02' else 1)
        while True:
            ver=f'{version:02d}'
            path=folder/(ver+'.md')
            payload=card(rec,ver).encode('utf8')
            if not path.exists() or path.read_bytes()==payload:break
            if prior.get('card')==rel(path) and prior.get('cardSHA256')==digest(path):break
            version+=1
        rec.update(version='v'+ver,card=rel(path),cardSHA256=sha256(payload).hexdigest())
        yield path,payload

# Kept inline to make the record build a single Python invocation. The template
# owns the formulas, tables, formatting, validation and review policy.
XLSX_BUILDER = r"""
import {FileBlob, SpreadsheetFile} from '@oai/artifact-tool';
import fs from 'node:fs';
const {source, target, rows, eventRows} = JSON.parse(fs.readFileSync(0, 'utf8'));
const wb = await SpreadsheetFile.importXlsx(await FileBlob.load(source));
const sheet = wb.worksheets.getItem('生产排期');
const items = sheet.getRange('B7:B215').values.map(([key])=>rows[key]);
if(items.some(x=>!x) || items.length!==Object.keys(rows).length) throw Error('生产排期与款号目录不一致');
sheet.getRange('F7:H215').values=items.map(x=>['首件','Codex',x.version]);
sheet.getRange('N7:N215').values=items.map(x=>[x.path]);
// Each row is an offline model reading. No gameplay scores, acceptance checks
// or authored approvals are populated from this inventory.
const events=wb.worksheets.add('动件与发射点');
const labels=['款号','资产组','款名','版本','三角面','图元','运动节点','亮度节点','发射点','节点用途','制作卡位置'];
const end=eventRows.length+1;
events.getRange('A1:K'+end).values=[labels,...eventRows];
events.getRange('A1:K'+end).format.font={name:'PingFang SC',size:10,color:'#23424B'};
events.getRange('A1:K'+end).format.verticalAlignment='center';
events.getRange('A1:K'+end).format.rowHeight=22;
events.getRange('E2:I'+end).format.numberFormat='#,##0';
events.getRange('E2:I'+end).format.horizontalAlignment='right';
events.getRange('D2:D'+end).format.horizontalAlignment='center';
events.getRange('A1:K1').format.fill='#234B59';
events.getRange('A1:K1').format.font={name:'PingFang SC',size:10,bold:true,color:'#FFFFFF'};
events.getRange('A1:K1').format.horizontalAlignment='center';
for(let i=0;i<eventRows.length;i+=2)events.getRange('A'+(i+2)+':K'+(i+2)).format.fill='#EEF4F5';
[14,23,22,11,13,11,13,13,12,39,32].forEach((w,i)=>{events.getCell(0,i).format.columnWidth=w});
const table=events.tables.add('A1:K'+end,true,'AtlasAmbientNodes');
table.showFilterButton=true;
events.freezePanes.freezeRows(1);
wb.recalculate();
const file=await SpreadsheetFile.exportXlsx(wb);
const saved=await SpreadsheetFile.importXlsx(file);
const out=saved.worksheets.getItem('生产排期');
const summary=saved.worksheets.getItem('生产概览');
const review=saved.worksheets.getItem('逐款评审');
const ambient=saved.worksheets.getItem('动件与发射点');
if(JSON.stringify(ambient.getRange('A2:K'+end).values)!==JSON.stringify(eventRows)) throw Error('动件台账写入不完整');
const seq=out.getRange('B7:N215').values;
for(let i=0;i<seq.length;i++){
    const row=seq[i], rec=rows[row[0]];
    if(row[4]!=='首件'||row[5]!=='Codex'||row[6]!==rec.version||row[9]!=='未到评审'||row[12]!==rec.path)
        throw Error('排期记录不完整 '+row[0]);
}
if(summary.getRange('F11').values[0][0]!==seq.length) throw Error('概览未重算');
if(review.getRange('I7:M215').values.some(row=>row.some(x=>x!==null&&x!==''))) throw Error('首件不应填写分数');
const errors=await saved.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:10}});
if(errors.ndjson.includes('"kind":"match"')) throw Error(errors.ndjson);
// The desktop exporter also writes an inspection trace. Keep only the
// production workbook in the documentation directory.
const trace=target+'.inspect.ndjson';
const hadTrace=fs.existsSync(trace);
await file.save(target);
if(!hadTrace&&fs.existsSync(trace))fs.unlinkSync(trace);
const finalBook=await SpreadsheetFile.importXlsx(await FileBlob.load(target));
if(JSON.stringify(finalBook.worksheets.getItem('动件与发射点').getRange('A2:K'+end).values)!==JSON.stringify(eventRows))
    throw Error('无法完整读取动件台账');
console.log('Schedule',summary.getRange('F8:F11').values.flat().join('/'));
"""

def workbook(items,previous):
    if SCHEDULE.exists() and digest(SCHEDULE)!=previous.get('scheduleSHA256'):
        raise FileExistsError('已有人编辑工作簿。请先将现有排期归档，再重建本批快照。')
    node_home=Path(os.environ.get('ATLAS_NODE_HOME',Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node'))
    events=[]
    for rec in sorted(items,key=lambda r:r['id']):
        if not rec.get('ambient'):continue
        info=ambient_totals([rec])
        types='、'.join(label for k,label in LABELS.items() if info['byKind'].get(k))
        events.append([rec['id'],rec['name'],rec['variant'],rec['version'],rec['triangles'],
                       len(rec['parts']),info['motion'],info['glow'],info['outlets'],types,
                       os.path.relpath(ROOT/rec['card'],ATLAS)])
    data={'source':str(TEMPLATE),'target':str(SCHEDULE),'eventRows':events,
          'rows':{r['id']:dict(version=r['version'],path=os.path.relpath(ROOT/r['card'],ATLAS)) for r in items}}
    subprocess.run([node_home/'bin/node','--input-type=module','-e',XLSX_BUILDER],
                   input=json.dumps(data),text=True,check=True,cwd=node_home)

def main():
    previous=read(MANIFEST) if MANIFEST.exists() else {}
    items=list(collect())
    planned=list(assign_cards(items,previous))
    sources=[OUT/(s+'.glb') for s in ('nature','edges','structures')]+[TREE]
    sources.extend(OUT/f'surface-{c}.jpg' for c in CHANNELS)
    info={'version':'01','stage':'首件','concept':rel(ATLAS/'concept.png'),
          'counts':{'groups':len({r['group'] for r in items}),'items':len(items),
                    'byCategory':dict(Counter(r['category'] for r in items))},
          'files':{rel(p):{'bytes':p.stat().st_size,'sha256':digest(p),
                    'triangles':sum(r['triangles'] for r in items if 'triangles' in r and r['asset']==rel(p)) if p.suffix=='.glb' else None}
                   for p in sources},
          'items':items}
    info['ambient']=ambient_totals(items)
    info['ambient']['coordinates']='Y 向上。translation 相对父节点，axis 为局部单位向量，bindPosition 为原姿下的模型坐标。slot 未指定时按 0 记录。'
    for name,entry in info['files'].items():
        stats=ambient_totals([r for r in items if r['asset']==name])
        if stats['items']:entry['ambient']=stats
    workbook(items,previous)
    for path,data in planned:
        path.parent.mkdir(exist_ok=True,parents=True)
        if not path.exists() or path.read_bytes()!=data:path.write_bytes(data)
    info['scheduleSHA256']=digest(SCHEDULE)
    MANIFEST.write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    print(info['counts'],[(Path(path).name,v['triangles']) for path,v in info['files'].items() if v['triangles']])
    print('Ambient',ambient_totals(items))

if __name__=='__main__':main()
