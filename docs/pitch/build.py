# -*- coding: utf-8 -*-
"""重生成立项汇报单文件 HTML（图 base64 内嵌）。改图/改文案后重跑本脚本。"""
import base64

def b64(f):
    return base64.b64encode(open("img/" + f, "rb").read()).decode()

R = {
    "roc":      b64("real_roc.jpg"),        # 魔兽3 战役
    "zerg":     b64("real_zerg.jpg"),       # 星际1 虫族战场
    "scmarine": b64("real_scmarine.jpg"),   # 星际1 过场机枪兵
    "baneling": b64("real_baneling.jpg"),   # 星际2 虫群
    "dota":     b64("real_dota.jpg"),       # DotA 实机
    "sc64":     b64("cand_sc64.jpg"),       # 星际1 对战实况
    "wcg":      b64("p10.jpg"),             # WCG2005 魔兽3 颁奖（CC 真史料）
    "pcbang":   b64("sp_07.jpg"),           # 2001 PC Bang 打星际（真·星际现场）
    "broadcast":b64("sp_08.jpg"),           # 星际电视转播玻璃直播间（真·星际现场）
    "hflobby":  b64("hf_07.jpg"),           # 浩方电竞平台客户端大厅（真·浩方界面）
    "hflist":   b64("hf_00.jpg"),           # 浩方客户端游戏列表界面（真·浩方界面）
    "aoe":      b64("real_aoe.jpg"),        # 帝国时代2 实机（真·帝国画面）
}

def I(k):
    return "data:image/jpeg;base64," + R[k]

html = r'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>断层前线 · 立项汇报 v5</title>
<style>
:root{--bg:#0b1020;--ink:#e8edf7;--sub:#9fb0cc;--dim:#6b7c9b;--line:#26334f;--accent:#5ad1ff;--accent2:#ffb454;--good:#5ce0a8;--r:14px;--maxw:1160px}
*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%}
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;background:radial-gradient(1200px 700px at 80% -10%,#1b2b4d 0%,transparent 60%),radial-gradient(900px 600px at -10% 110%,#12233f 0%,transparent 55%),var(--bg);color:var(--ink);line-height:1.5;overflow:hidden}
.deck{position:relative;width:100vw;height:100vh}
.slide{position:absolute;inset:0;display:none;padding:clamp(22px,4.2vh,52px) clamp(28px,6vw,96px);flex-direction:column;justify-content:center}
.slide.on{display:flex}.wrap{width:100%;max-width:var(--maxw);margin:0 auto}
.kicker{display:inline-flex;align-items:center;gap:10px;font-size:clamp(10px,1.15vw,14px);letter-spacing:.2em;color:var(--accent);font-weight:700;margin-bottom:clamp(10px,1.8vh,22px)}
.kicker::before{content:"";width:24px;height:2px;background:var(--accent)}
h1{font-size:clamp(38px,7vw,94px);line-height:1.05;font-weight:800;letter-spacing:-.02em}
h2{font-size:clamp(23px,3.4vw,46px);line-height:1.16;font-weight:750;letter-spacing:-.015em;margin-bottom:.4em}
.lead{font-size:clamp(14px,2vw,25px);color:var(--sub);margin-top:.5em}
.grad{background:linear-gradient(100deg,var(--accent),var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent}
.grid{display:grid;gap:clamp(10px,1.5vw,18px)}.g2{grid-template-columns:repeat(2,1fr)}.g3{grid-template-columns:repeat(3,1fr)}.g4{grid-template-columns:repeat(4,1fr)}
.card{background:linear-gradient(158deg,rgba(28,42,72,.72),rgba(17,26,48,.55));border:1px solid var(--line);border-radius:var(--r);padding:clamp(12px,1.7vw,22px)}
.card.hi{border-color:var(--accent);box-shadow:0 0 0 1px rgba(90,209,255,.2)}
.stat{font-size:clamp(24px,3.3vw,46px);font-weight:850;line-height:1;color:var(--accent2)}.stat.a{color:var(--accent)}.stat.g{color:var(--good)}
.stat small{display:block;font-size:clamp(10px,1.2vw,15px);color:var(--sub);font-weight:500;margin-top:.5em;line-height:1.4}
.bars{display:grid;gap:clamp(8px,1.4vh,15px)}
.barrow{display:grid;grid-template-columns:clamp(92px,15vw,175px) 1fr clamp(54px,8vw,92px);align-items:center;gap:clamp(7px,1.1vw,14px)}
.blabel{font-size:clamp(11px,1.3vw,16px);font-weight:650;text-align:right;line-height:1.2}.blabel span{display:block;font-size:.72em;color:var(--dim);font-weight:400}
.btrack{height:clamp(20px,3.2vh,36px);background:rgba(255,255,255,.045);border-radius:7px;overflow:hidden}
.bfill{height:100%;border-radius:7px;display:flex;align-items:center;justify-content:flex-end;padding-right:9px;font-size:clamp(9px,1vw,13px);font-weight:800;color:#06121f}
.bval{font-size:clamp(11px,1.4vw,19px);font-weight:800;color:var(--accent)}
.tl{display:flex;align-items:stretch}.tlnode{flex:1;text-align:center;position:relative;padding:0 8px}
.tlnode .dot{width:clamp(12px,1.8vw,20px);height:clamp(12px,1.8vw,20px);border-radius:50%;background:var(--accent);margin:0 auto 10px;position:relative;z-index:2;box-shadow:0 0 0 5px rgba(90,209,255,.13)}
.tlnode.big .dot{background:var(--accent2);box-shadow:0 0 0 5px rgba(255,180,84,.15)}
.tlnode::after{content:"";position:absolute;top:clamp(6px,.9vw,10px);left:50%;width:100%;height:2px;background:var(--line);z-index:1}.tlnode:last-child::after{display:none}
.tlnode .yr{font-size:clamp(10px,1.2vw,15px);font-weight:800;color:var(--accent2)}.tlnode .ev{font-size:clamp(9px,1.1vw,14px);color:var(--sub);margin-top:.35em;line-height:1.35}
.photo{position:relative;border-radius:var(--r);overflow:hidden;border:1px solid var(--line);background:#111a30;display:flex;align-items:center;justify-content:center}
.photo img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
.photo.contain img{object-fit:contain;background:#080d18}
.photo .cap{position:absolute;left:0;right:0;bottom:0;padding:8px 12px;font-size:clamp(9px,1vw,12px);color:#eaf2ff;background:linear-gradient(transparent,rgba(4,9,20,.92));line-height:1.3}
.photo .tag{position:absolute;top:8px;left:8px;font-size:clamp(8px,.9vw,11px);font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(92,224,168,.18);color:var(--good);border:1px solid rgba(92,224,168,.4)}
.steps{display:flex;gap:7px}.step{flex:1;background:rgba(20,30,54,.7);border:1px solid var(--line);border-radius:11px;padding:clamp(11px,1.6vw,22px);position:relative}
.step .n{font-size:clamp(9px,1vw,13px);color:var(--accent);font-weight:800;letter-spacing:.1em}.step .h{font-size:clamp(13px,1.8vw,24px);font-weight:750;margin:.4em 0}.step .p{font-size:clamp(10px,1.1vw,14px);color:var(--sub)}
.step .arw{position:absolute;right:-13px;top:50%;transform:translateY(-50%);color:var(--accent2);font-size:20px;z-index:2}.step:last-child .arw{display:none}.step.future{opacity:.72;border-style:dashed}
.tag{display:inline-block;font-size:clamp(9px,1vw,12px);font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid var(--line);color:var(--sub)}
.tag.ok{color:var(--good);border-color:rgba(92,224,168,.4);background:rgba(92,224,168,.08)}.tag.todo{color:var(--accent2);border-color:rgba(255,180,84,.4);background:rgba(255,180,84,.08)}
.tags{display:flex;gap:8px;flex-wrap:wrap;margin-top:clamp(9px,1.5vh,18px)}
ul.clean{list-style:none;display:grid;gap:.5em}ul.clean li{font-size:clamp(13px,1.7vw,21px);color:var(--sub);padding-left:1.4em;position:relative}
ul.clean li::before{content:"";position:absolute;left:0;top:.62em;width:7px;height:7px;border-radius:50%;background:var(--accent)}ul.clean li b{color:var(--ink);font-weight:700}
.src{font-size:clamp(9px,1vw,12px);color:var(--dim);margin-top:clamp(8px,1.4vh,16px);line-height:1.45;max-width:var(--maxw)}
.foot{position:absolute;left:0;right:0;bottom:0;padding:0 clamp(28px,6vw,96px) 14px;display:flex;align-items:center;gap:14px;font-size:11px;color:var(--dim)}
.bar2{flex:1;height:3px;background:var(--line);border-radius:3px;overflow:hidden}.bar2 i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent2))}.pg{font-variant-numeric:tabular-nums}
.hint{position:absolute;right:clamp(28px,6vw,96px);bottom:14px;font-size:10px;color:var(--dim)}
@media(max-width:720px){.g3,.g4{grid-template-columns:repeat(2,1fr)}.steps{flex-direction:column}.step .arw{display:none!important}}
</style></head><body><div class="deck" id="deck">

<section class="slide on"><div class="wrap">
<div class="kicker">立项汇报 · v5</div>
<h1>断层前线<br><span class="grad">网页 RTS 平台</span></h1>
<p class="lead">需求在，缺口开，成本第一次够低——<br>用真正的魔兽与星际，讲一个平台的故事。</p>
<div class="tags"><span class="tag ok">真实游戏画面</span><span class="tag">公开数据</span><span class="tag todo">当前市场待调研</span></div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">一句话 · 商业逻辑</div>
<div style="font-size:clamp(21px,3.1vw,42px);font-weight:750;line-height:1.24">
这不是做一款游戏，<br>是用<span style="color:var(--accent2)">极低的成本</span>重开一个被验证过的品类，<br>再把它铺成<span style="color:var(--accent2)">平台</span>。</div>
<div class="grid g3" style="margin-top:clamp(14px,2.4vh,30px)">
<div class="card"><h3>需求在</h3><p class="lead" style="font-size:clamp(12px,1.5vw,17px)">千万级玩家，热度从未真正消失</p></div>
<div class="card"><h3>路径通</h3><p class="lead" style="font-size:clamp(12px,1.5vw,17px)">UGC 与对战平台的商业化已被验证</p></div>
<div class="card"><h3>成本降</h3><p class="lead" style="font-size:clamp(12px,1.5vw,17px)">AI + 网页，验证不再需要大团队</p></div>
</div></div></section>

<section class="slide"><div class="wrap">
<div class="kicker">真图＋数据 01 · 品类原貌与量级</div>
<h2>魔兽、星际、帝国：被验证过的千万级品类</h2>
<div class="grid g4" style="gap:clamp(7px,1vw,12px)">
<div class="photo" style="height:clamp(110px,17vh,175px)"><img src="__ROC__" alt="魔兽争霸3 战役画面"><span class="tag">魔兽3</span><div class="cap">魔兽争霸3 战役实机</div></div>
<div class="photo" style="height:clamp(110px,17vh,175px)"><img src="__ZERG__" alt="星际争霸虫族战场"><span class="tag">星际</span><div class="cap">星际争霸 虫族作战</div></div>
<div class="photo" style="height:clamp(110px,17vh,175px)"><img src="__BANELING__" alt="星际争霸2 虫群"><span class="tag">星际2</span><div class="cap">星际争霸2 虫群战场</div></div>
<div class="photo" style="height:clamp(110px,17vh,175px)"><img src="__AOE__" alt="帝国时代2 实机画面"><span class="tag">帝国2</span><div class="cap">帝国时代2 城镇与农田实机</div></div>
</div>
<div class="bars" style="margin-top:clamp(12px,2.2vh,28px);gap:clamp(10px,1.6vh,18px)">
<div class="barrow"><div class="blabel">帝国时代系列<span>系列累计</span></div><div class="btrack"><div class="bfill" style="width:100%;background:linear-gradient(90deg,#5ad1ff,#7c9cff)">2500 万套</div></div><div class="bval">2500万</div></div>
<div class="barrow"><div class="blabel">星际争霸系列<span>截至 2015</span></div><div class="btrack"><div class="bfill" style="width:70.4%;background:linear-gradient(90deg,#c9a6ff,#5ce0a8)">1760 万套</div></div><div class="bval">1760万</div></div>
<div class="barrow"><div class="blabel">魔兽系列<span>截至 2004</span></div><div class="btrack"><div class="bfill" style="width:60%;background:linear-gradient(90deg,#7c9cff,#c9a6ff)">1500 万套</div></div><div class="bval">1500万</div></div>
</div>
<div class="src">画面：Wikipedia 游戏截图，仅作品类展示。销量均为系列累计口径：帝国时代 2500 万、星际争霸系列含资料片截至 2015 年超 1760 万、魔兽系列截至 2004 年 1500 万；来源 Wikipedia 各词条，对外建议一手财报复核。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">论证 · 为什么现在还大</div>
<h2>RTS 没死——老需求还在，只是没人用新方式接住</h2>

<div class="grid g4" style="margin-top:.2em">
<div class="card"><div class="stat">64.9亿</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">2024 全球 RTS 市场规模（元）</p></div>
<div class="card"><div class="stat a">97.4亿</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">2031 预期 · CAGR 6%</p></div>
<div class="card"><div class="stat g">400万</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">帝国时代4 销量 · 经典新作仍卖得动</p></div>
<div class="card"><div class="stat">5000万</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">帝国全系列玩家 · 2025</p></div>
</div>

<div class="grid g2" style="margin-top:clamp(10px,1.8vh,22px)">
<div class="card hi">
<p style="font-size:clamp(12px,1.5vw,19px);font-weight:700;color:var(--accent2)">① 需求还在，只是被敷衍</p>
<p style="font-size:clamp(11px,1.25vw,16px);color:var(--ink);margin-top:.5em;line-height:1.5">魔兽3 重制版玩家评分 <b style="color:var(--accent2)">0.6 分</b>、暴雪全员退款；6 年后原版回归战网，玩家一片「青春回来了」。<b>情怀是真实付费需求，不是回忆。</b></p>
<p style="font-size:clamp(10px,1.15vw,14px);color:var(--sub);margin-top:.45em">Dota 从一张魔兽地图长出，奖金池超 <b style="color:var(--good)">4000 万美元</b>——UGC 外溢的价值已被验证。</p>
</div>
<div class="card">
<p style="font-size:clamp(12px,1.5vw,19px);font-weight:700;color:var(--accent)">② 为什么没被满足</p>
<ul class="clean" style="margin-top:.4em">
<li><b>门槛高</b>：宏观＋微观同时操作，单局可达一小时，新人进不来</li>
<li><b>大厂撤离</b>：资源转向 MOBA、吃鸡，纯 RTS 新品稀缺</li>
<li><b>载体老化</b>：老客户端重、无网页入口，随开随玩做不到</li>
</ul>
</div>
</div>

<div class="card" style="margin-top:clamp(10px,1.8vh,20px);border-color:rgba(92,224,168,.4);background:rgba(92,224,168,.07)">
<p style="font-size:clamp(12px,1.6vw,20px);color:var(--ink)">结论：<b class="grad">需求在、供给缺位、门槛挡人</b>——谁能用更低的门槛把老玩家接回来，谁就吃到这块被放着的市场。</p>
</div>

<div class="src">来源：恒州诚思《全球及中国即时策略(RTS)游戏行业报告》2024 市场 64.9 亿元、2031 预期 97.4 亿元（CAGR 6%）；17173/游民星空 帝国时代4 销量破 400 万、全系列玩家破 5000 万；Wikipedia「Warcraft III: Reforged」玩家评分与退款、Dota 2 奖金池；搜狗收录媒体报道。市场预测为第三方机构口径，对外建议一手复核。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">真图 02 · 编辑器造出的市场</div>
<h2>一个地图编辑器，养出一个庞大的 RPG 玩家市场</h2>
<div class="grid g2" style="align-items:center">
<div class="photo contain" style="height:clamp(220px,38vh,400px)"><img src="__DOTA__" alt="DotA 游戏画面"><span class="tag">魔兽 RPG</span><div class="cap">DotA Allstars——魔兽3 编辑器造出的角色扮演地图，玩家自制玩法的代表</div></div>
<div>
<div class="stat">150万</div><p style="color:var(--sub);font-size:clamp(11px,1.3vw,17px)">DotA 官网注册用户 · 2009.5</p>
<div class="stat a" style="margin-top:.5em">100万+</div><p style="color:var(--sub);font-size:clamp(11px,1.3vw,17px)">每月独立访客 · 2009</p>
<p class="lead" style="font-size:clamp(11px,1.35vw,17px);margin-top:.7em">魔兽3 自带 World Editor，玩家用它造出 RPG、防守、塔防、对战等海量地图——仅 RPG 就养出一批百万级玩家的爆款，DotA 只是其一。</p>
</div></div>
<div class="src">来源：Wikipedia「Defense of the Ancients」「Warcraft III: Reign of Chaos」词条——World Editor 允许玩家自建地图，DotA 为其中代表，2009 年官网注册 150 万、月独立访客 100 万+；图为词条所用实机截图。魔兽 RPG 为玩家免费自制内容，无独立市场统计，此处以玩家规模示其量级。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">真图 03 · 对战与赛事现场</div>
<h2>玩家不只玩，还聚在一起、还打比赛</h2>
<div class="grid g3">
<div class="photo" style="height:clamp(200px,34vh,360px)"><img src="__PCBANG__" alt="2001年PC Bang打星际"><span class="tag">星际现场</span><div class="cap">2001 年韩国 PC Bang 里成排打星际的玩家（Wikimedia Commons）</div></div>
<div class="photo" style="height:clamp(200px,34vh,360px)"><img src="__BROADCAST__" alt="星际电视转播直播间"><span class="tag">星际现场</span><div class="cap">星际争霸赛事电视转播的玻璃直播间（Televised Star Craft，Wikimedia Commons）</div></div>
<div class="photo" style="height:clamp(200px,34vh,360px)"><img src="__WCG__" alt="WCG 2005魔兽3颁奖"><span class="tag">魔兽现场</span><div class="cap">WCG 2005 魔兽争霸3 世界冠军颁奖（Wikimedia Commons，CC 授权）</div></div>
</div>
<div class="src">三张均为星际/魔兽专项真实照片：PC Bang 打星际、星际赛事转播间、WCG 魔兽3 颁奖，来源 Wikimedia Commons。未用综合电竞现场照，避免货不对版。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">真图 04 · 对战平台的用户体量</div>
<h2>浩方证明：把玩家连起来，本身就是大生意</h2>
<div class="grid g2" style="grid-template-columns:1.3fr 1fr;align-items:stretch">
<div class="photo" style="height:clamp(200px,34vh,340px)"><img src="__HFLOBBY__" alt="浩方电竞平台客户端大厅"><span class="tag">浩方界面</span><div class="cap">浩方电竞平台客户端大厅：游戏列表、房间与对战入口</div></div>
<div class="grid g2" style="grid-template-rows:1fr 1fr;gap:clamp(7px,1vw,12px)">
<div class="card"><div class="stat">2002.9</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">浩方对战平台上线</p></div>
<div class="card"><div class="stat a">4000万</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">2005 年注册用户</p></div>
<div class="card"><div class="stat g">40万+</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">2005 年同时在线</p></div>
<div class="card"><div class="stat">80%</div><p style="font-size:clamp(10px,1.1vw,14px);color:var(--sub)">国内市场份额</p></div>
</div>
</div>
<div class="card hi" style="margin-top:clamp(10px,1.6vh,20px)">
<p style="font-size:clamp(11px,1.4vw,18px);color:var(--ink)">到 <b style="color:var(--accent2)">2006 年 10 月</b>，注册用户<b style="color:var(--accent2)">超 1 亿</b>、同时在线<b style="color:var(--accent2)">超 60 万</b>；2005 年盛大分两步收购浩方。</p>
</div>
<div class="src">界面图：浩方电竞平台客户端截图（来自 cncrk.net / 2265.com 软件教程页），仅作品类平台形态展示。数据：浩方官网「浩方历程」；新浪网 2005-02-17「4000 万注册、最高同时在线 32 万、占国内市场 80%」；新浪科技 2005 年「收购时 4000 万注册、超 40 万在线」。口径略有差异，均为当年公开数据。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">机会 · 三重杠杆</div>
<h2>过去做不成，是成本问题；现在三件事同时成立</h2>
<div class="grid g3" style="margin-top:.4em">
<div class="card hi"><div class="stat a">①</div><h3>AI 提效</h3><p class="lead" style="font-size:clamp(12px,1.45vw,17px)">迭代速度与人力投入大幅下降，小团队也能产出高品质内容</p></div>
<div class="card hi"><div class="stat a">②</div><h3>网页即入口</h3><p class="lead" style="font-size:clamp(12px,1.45vw,17px)">免下载、即点即玩、传播快；网页可能成为新的分发渠道</p></div>
<div class="card hi"><div class="stat a">③</div><h3>供给缺口</h3><p class="lead" style="font-size:clamp(12px,1.45vw,17px)">需求已被数据证明，新入口长期缺位，先手窗口开放</p></div>
</div>
<div class="tags"><span class="tag ok">我们不是等风口，是成本第一次让它可承受</span></div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">已验证 · 能力证据</div>
<div class="grid g2" style="align-items:center">
<div><h2>高品质 demo<br>已经跑出来了</h2>
<p class="lead" style="font-size:clamp(13px,1.7vw,22px)">三维战场、三族、天气地表、生产与交战，完整可玩闭环已在浏览器里跑通。</p>
<div class="tags"><span class="tag ok">可现场演示</span></div></div>
<div class="photo contain" style="height:clamp(200px,34vh,360px)"><img src="__ZERG__" alt="战场画面"><div class="cap">现场可演示真实 demo（本页配图为品类画面示意，非本作截图）</div></div>
</div>
<div class="src">按约定，demo 现场演示即可，本页不展开产品细节，只作为「能把事做出来」的证据。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">核心 · 商业逻辑</div>
<h2>四步走：先拿用户，再铺平台</h2>
<div class="steps">
<div class="step"><div class="n">STEP 1 · 本轮</div><div class="h">RTS 获客</div><div class="p">网页三维 RTS 拉起第一批玩家</div><div class="arw">→</div></div>
<div class="step future"><div class="n">STEP 2</div><div class="h">对战平台</div><div class="p">沉淀对战关系，跑通浩方式商业模型</div><div class="arw">→</div></div>
<div class="step future"><div class="n">STEP 3</div><div class="h">UGC + AI</div><div class="p">编辑器开放，玩家接入自己的 AI 生产内容</div><div class="arw">→</div></div>
<div class="step future"><div class="n">STEP 4</div><div class="h">流量入口</div><div class="p">成为网页游戏的分发与承接入口</div></div>
</div>
<div class="tags"><span class="tag ok">第 1 步已验证</span><span class="tag todo">第 2–4 步为愿景，不作承诺</span></div>
<div class="src">前面数据正是这条路径的依据：千万级销量＝获客天花板，浩方 1 亿注册用户＝平台变现先例，DotA＝UGC 外溢先例。</div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">本轮 · 只押第一步</div>
<h2>这一轮只做一件事：把 RTS 做到能留住第一批玩家</h2>
<ul class="clean" style="margin-top:.4em">
<li><b>做完整</b>　三族、生产、对战与胜负闭环从 demo 走到可长期玩的版本</li>
<li><b>验留存</b>　用真实玩家验证「网页 RTS 有没有人留下来」这个核心假设</li>
<li><b>立入口</b>　把网页即点即玩的分发链路跑通，为后续平台化保留接口</li>
</ul>
<div class="tags"><span class="tag">后三步不写进本轮承诺——它们决定估值想象空间，不决定这轮花多少钱</span></div>
</div></section>

<section class="slide"><div class="wrap">
<div class="kicker">融资诉求 · 只讲用途与阶段</div>
<h2>钱花在第一步，到什么里程碑为止</h2>
<div class="grid g4" style="margin-top:.3em">
<div class="card"><h3>内容</h3><p style="font-size:clamp(10px,1.25vw,15px);color:var(--sub)">三族单位、地图、战斗与表现的完成度</p></div>
<div class="card"><h3>管线</h3><p style="font-size:clamp(10px,1.25vw,15px);color:var(--sub)">AI 生产与网页三维管线，压低迭代成本</p></div>
<div class="card"><h3>获客</h3><p style="font-size:clamp(10px,1.25vw,15px);color:var(--sub)">网页即点即玩的分发与留存验证</p></div>
<div class="card"><h3>团队</h3><p style="font-size:clamp(10px,1.25vw,15px);color:var(--sub)">维持小团队结构，不堆人力</p></div>
</div>
<div class="card hi" style="margin-top:clamp(12px,2vh,24px)"><h3>阶段里程碑</h3>
<p style="font-size:clamp(12px,1.45vw,18px);color:var(--ink)">本轮资金对应「第一步完成 + 留存假设被验证」；<b>具体金额与估值面谈</b>，不在本稿写死。</p></div>
</div></section>

<section class="slide"><div class="wrap" style="text-align:center">
<div class="kicker" style="justify-content:center">结论</div>
<h2 style="font-size:clamp(27px,4.4vw,60px)">需求在，缺口开，成本第一次够低。<br><span class="grad">先从一款网页 RTS 开始。</span></h2>
<p class="lead">第一步已跑出 demo，本轮只求把它做到能留住人。</p>
</div></section>

<div class="foot"><span class="pg" id="pg">01 / 13</span><div class="bar2"><i id="bar" style="width:8%"></i></div></div>
<div class="hint">← → 翻页 · 空格下一页</div>
</div>
<script>
(function(){var s=[].slice.call(document.querySelectorAll('.slide')),i=0,pg=document.getElementById('pg'),bar=document.getElementById('bar');
function show(n){i=(n+s.length)%s.length;s.forEach(function(x,k){x.classList.toggle('on',k===i)});pg.textContent=String(i+1).padStart(2,'0')+' / '+String(s.length).padStart(2,'0');bar.style.width=((i+1)/s.length*100)+'%';location.hash='p'+(i+1);}
document.addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key===' '||e.key==='PageDown'||e.key==='Enter'){e.preventDefault();show(i+1)}else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();show(i-1)}else if(e.key==='Home'){show(0)}else if(e.key==='End'){show(s.length-1)}});
var st=parseInt((location.hash||'').replace('#p',''),10);show(isNaN(st)?0:st-1);})();
</script></body></html>'''

for k, v in R.items():
    html = html.replace("__" + k.upper() + "__", I(k))

open("pitch-01.html", "w").write(html)
import re
print("written", len(html), "chars | slides", html.count('class="slide'), "| imgs", len(re.findall(r'data:image/jpeg;base64,', html)), "| placeholders", re.findall(r'__[A-Z]+__', html)[:3])
