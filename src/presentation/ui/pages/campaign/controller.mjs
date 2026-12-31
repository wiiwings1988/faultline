import {chapters, platesData, wolArmoryUpgrades, wolLabPerks, wolLabTiers, wolMercenaries, wolMissions} from './data.ts'

const PROGRESS_KEY='sc3.sc2CampaignProgress.v1'
function readCampaignBank(){
  try{
    const raw=localStorage.getItem(PROGRESS_KEY)
    if(raw){
      const p=JSON.parse(raw)
      return {
        completed:p?.completed&&typeof p.completed==='object'?p.completed:{},
        credits:typeof p?.credits==='number'?p.credits:0,
        achievements:Array.isArray(p?.achievements)?p.achievements:[],
        purchasedUpgrades:Array.isArray(p?.purchasedUpgrades)?p.purchasedUpgrades:[],
        zergResearch:typeof p?.zergResearch==='number'?p.zergResearch:0,
        protossResearch:typeof p?.protossResearch==='number'?p.protossResearch:0,
      }
    }
  }catch{}
  return {completed:{},credits:0,achievements:[],purchasedUpgrades:[],zergResearch:0,protossResearch:0}
}
function buyCampaignUpgrade(upgradeId,cost){
  const bank=readCampaignBank()
  if(bank.purchasedUpgrades.includes(upgradeId)||bank.credits<cost)return bank
  bank.credits-=cost
  bank.purchasedUpgrades.push(upgradeId)
  try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(bank))}catch{}
  return bank
}
import {v19UiArt} from '../../shared/v19-art.ts'
import {whenV19FoundryReady} from '../../shared/v19-foundry.ts'
import {buildFacade, prepareLeaf, paintGate, sat, lerp, ease} from './scene/doors.mjs'
import {paintAir} from './scene/ambience.mjs'
import {createWallpaper} from './scene/actors.mjs'

// A failed GPU or pack load must not block the briefings or the return route.
function drawPortraitFallback(ctx, image) {
  const width=1122*image.naturalWidth/image.naturalHeight
  const fade=ctx.createLinearGradient(1402-width,0,1402,0)
  fade.addColorStop(0,'rgba(0,0,0,0)')
  fade.addColorStop(.25,'#000')
  fade.addColorStop(1,'#000')
  const layer=document.createElement('canvas')
  layer.width=1402;layer.height=1122
  const g=layer.getContext('2d')
  g.fillStyle=fade;g.fillRect(0,0,1402,1122)
  g.globalCompositeOperation='source-in'
  g.drawImage(image,1402-width,0,width,1122)
  return layer
}

/**
 * One instance per UIPage mount. No global selectors, timers or private frame loop.
 * @param {HTMLElement} root
 * @param {import('../../types.ts').UIPageContext} ui
 */
export function attachCampaign(root,ui){
  const lifetime=new AbortController()
  const {signal}=lifetime
  const stills=[]
  const byId=id=>root.querySelector('#campaign-'+id);
  const stage=byId('stage'),deck=byId('deck'),notice=byId('notice');
  const canvas=stage.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const doors=[],heat=[0,0,0];
  const screenState={w:0,h:0,s:0,a:0,dpr:1,facades:[],pendingLeaves:false};
  let art,actors,active=chapters.findIndex(c=>c.id===ui.state.campaignRace),ready=false,briefing=false,hover=-1,previous=0,transition=null;
  let wallpaper=false,pointerX=0,pointerY=0,live=active,painted=-1,deckLift=0;
  const views=chapters.map(()=>({time:0,lookX:0,lookY:0,frame:null}));
  let weights=chapters.map((_,i)=>+(i===active)),illumination=0,elapsed=0;
  const prev=byId('prev'),next=byId('next'),sound=byId('sound'),full=byId('full');
  const picker=byId('mission-picker'),diffGroup=byId('diff-group'),launchWrap=byId('campaign-launch-wrap')||root.querySelector('#campaign-launch-wrap'),launchBtn=byId('launch');
  const bonusRow=byId('bonus-row'),bonusText=byId('bonus');
  const hyperionBar=byId('hyperion-bar'),creditsEl=byId('credits'),briefBody=byId('brief-body'),hubPanel=byId('hub-panel'),dlcBar=byId('dlc-bar');
  let selectedMissionId='TRaynor01',selectedDifficulty='normal',launching=false,activeHubTab='bridge',dlcBusy=false,dlcInspectSeq=0;
  const text=(id,copy)=>{byId(id).textContent=copy};

  function formatMb(bytes){
    return (Math.max(0,bytes)/(1024*1024)).toFixed(1)+' MB';
  }

  async function refreshDlcBar(mission){
    if(!dlcBar)return;
    if(!mission?.playable||!mission.dlcPacks?.length||!ui.services.inspectCampaignDlc){
      dlcBar.hidden=true;
      return;
    }
    const seq=++dlcInspectSeq;
    dlcBar.hidden=false;
    if(!dlcBusy){
      dlcBar.className='camp-dlc-bar';
      dlcBar.innerHTML='<div class="camp-dlc-info"><strong>战役扩展包检测中…</strong><small>独立于主程序体积，仅在进入战役前按需下载并离线缓存</small></div>';
    }
    const status=await ui.services.inspectCampaignDlc(mission.dlcPacks);
    if(seq!==dlcInspectSeq||dlcBusy)return;
    if(!status.manifestReady){
      dlcBar.className='camp-dlc-bar';
      dlcBar.innerHTML=`<div class="camp-dlc-info"><strong>未检测到战役扩展包清单</strong><small>${status.error||'请先运行 npm run build:campaign 生成外置战役包'}</small></div>`;
      return;
    }
    if(status.allReady){
      dlcBar.className='camp-dlc-bar ready';
      dlcBar.innerHTML=`<div class="camp-dlc-info"><strong>● 战役扩展包已就绪（${formatMb(status.totalBytes)} · 已本地缓存）</strong><small>包含模型、玛尔·萨拉场景装饰、头像音效与本关双语语音（共 ${status.packCount} 个分包）</small></div>`+
        `<div class="camp-dlc-actions"><button type="button" class="camp-dlc-btn subtle" data-dlc-cmd="clear">清理缓存</button></div>`;
    }else{
      dlcBar.className='camp-dlc-bar';
      dlcBar.innerHTML=`<div class="camp-dlc-info"><strong>战役扩展包待下载（需下载 ${formatMb(status.missingBytes)} / 总计 ${formatMb(status.totalBytes)}）</strong><small>首次出击前将自动下载外置 .cpk 扩展包并缓存至本地，也可提前预下载</small></div>`+
        `<div class="camp-dlc-actions"><button type="button" class="camp-dlc-btn" data-dlc-cmd="download">预下载扩展包</button></div>`;
    }
  }

  function renderHubPanel(bank){
    if(!hubPanel)return;
    if(activeHubTab==='armory'){
      hubPanel.innerHTML=`<div class="camp-hub-note">军械库改装将在进入《自由之翼》关卡时自动装备至己方部队。</div>`+
        `<div class="camp-hub-grid">`+wolArmoryUpgrades.map(u=>{
          const owned=bank.purchasedUpgrades.includes(u.id);
          const canBuy=!owned&&bank.credits>=u.cost;
          const btn=owned
            ? `<button type="button" class="camp-buy-btn owned" disabled>已装备</button>`
            : `<button type="button" class="camp-buy-btn" data-buy-upg="${u.id}" data-buy-cost="${u.cost}" ${canBuy?'':'disabled'}>购买 · ${u.cost.toLocaleString()}</button>`;
          return `<div class="camp-hub-card"><div class="hub-card-top"><strong>${u.title}</strong><span>${u.unit}</span></div><p>${u.desc}</p>${btn}</div>`;
        }).join('')+`</div>`;
      return;
    }
    if(activeHubTab==='lab'){
      hubPanel.innerHTML=`<div class="camp-hub-note">实验室科技改装在进入《自由之翼》关卡时立即生效（强化地堡、自动精炼、再生生化钢、细胞反应器）。</div>`+
        wolLabTiers.map(tr=>{
          const pts=bank[tr.key]||0;
          const pct=Math.min(100,Math.round(pts/tr.max*100));
          return `<div class="camp-lab-block"><div class="hub-card-top"><strong>${tr.track}</strong><span>${pts} / ${tr.max} 点</span></div>`+
            `<div class="camp-lab-bar"><i style="width:${pct}%"></i></div>`+
            `<div class="camp-lab-tiers">${tr.tiers.map(t=>`<span>${t}</span>`).join('')}</div></div>`;
        }).join('')+
        `<div class="camp-hub-grid">`+wolLabPerks.map(pk=>{
          const owned=bank.purchasedUpgrades.includes(pk.id);
          const canBuy=!owned&&bank.credits>=pk.cost;
          const btn=owned
            ? `<button type="button" class="camp-buy-btn owned" disabled>已启用</button>`
            : `<button type="button" class="camp-buy-btn" data-buy-upg="${pk.id}" data-buy-cost="${pk.cost}" ${canBuy?'':'disabled'}>研发 · ${pk.cost.toLocaleString()}</button>`;
          return `<div class="camp-hub-card"><div class="hub-card-top"><strong>${pk.title}</strong><span>${pk.branch}</span></div><p>${pk.desc}</p>${btn}</div>`;
        }).join('')+`</div>`;
      return;
    }
    if(activeHubTab==='cantina'){
      hubPanel.innerHTML=`<div class="camp-hub-note">雇佣兵合同签订后，可在具备雇佣兵营地的后续基地建造关卡中呼叫增援。</div>`+
        `<div class="camp-hub-grid">`+wolMercenaries.map(mc=>{
          const owned=bank.purchasedUpgrades.includes(mc.id);
          const canBuy=!owned&&bank.credits>=mc.cost;
          const btn=owned
            ? `<button type="button" class="camp-buy-btn owned" disabled>已签约</button>`
            : `<button type="button" class="camp-buy-btn" data-buy-upg="${mc.id}" data-buy-cost="${mc.cost}" ${canBuy?'':'disabled'}>签约 · ${mc.cost.toLocaleString()}</button>`;
          return `<div class="camp-hub-card"><div class="hub-card-top"><strong>${mc.name}</strong><span>${mc.baseUnit}</span></div><p>${mc.desc}</p>${btn}</div>`;
        }).join('')+`</div>`;
    }
  }

  function renderMissionBrief(){
    const c=chapters[active];
    const isWol=c.campaignId==='wol';
    if(hyperionBar)hyperionBar.hidden=!isWol;
    if(!isWol){
      activeHubTab='bridge';
      if(picker)picker.hidden=true;
      if(diffGroup)diffGroup.hidden=true;
      if(launchWrap)launchWrap.hidden=true;
      if(briefBody)briefBody.hidden=false;
      if(hubPanel)hubPanel.hidden=true;
      if(dlcBar)dlcBar.hidden=true;
      text('location',c.place);
      text('operation',c.mission);
      text('log',c.log);
      text('objective',c.goal);
      if(bonusRow)bonusRow.hidden=true;
      return;
    }
    const bank=readCampaignBank();
    const cleared=bank.completed||{};
    if(creditsEl){
      const achCount=bank.achievements?.length||0;
      creditsEl.textContent=`信用点 ${bank.credits.toLocaleString()} · 成就 ${achCount}`;
    }
    const isBridge=activeHubTab==='bridge';
    if(picker)picker.hidden=!isBridge;
    if(briefBody)briefBody.hidden=!isBridge;
    if(hubPanel)hubPanel.hidden=isBridge;
    if(diffGroup)diffGroup.hidden=!isBridge;
    if(launchWrap)launchWrap.hidden=!isBridge;
    hyperionBar?.querySelectorAll('.camp-hub-tab').forEach(b=>b.classList.toggle('active',b.dataset.hubTab===activeHubTab));

    const m=wolMissions.find(x=>x.id===selectedMissionId)||wolMissions[0];
    selectedMissionId=m.id;
    text('location',isBridge?m.planet:'休伯利安号 · 舰桥舱室');
    text('operation',isBridge?`${m.code} · ${m.title}`:activeHubTab==='armory'?'休伯利安号 · 军械库':activeHubTab==='lab'?'休伯利安号 · 实验室':'乔伊雷酒吧 · 雇佣兵');
    if(!isBridge){
      if(dlcBar)dlcBar.hidden=true;
      renderHubPanel(bank);
      return;
    }
    void refreshDlcBar(m);
    text('log',m.briefing);
    text('objective',m.goal);
    if(bonusRow&&bonusText){
      bonusRow.hidden=!m.bonus;
      bonusText.textContent=m.bonus||'';
    }
    if(picker){
      picker.innerHTML=wolMissions.map(item=>{
        const isSel=item.id===m.id;
        const done=Boolean(cleared[item.id]);
        const cls=`camp-mission-pill ${item.playable?'playable':'locked'}${isSel?' selected':''}`;
        const tag=done?'<span class="pill-tag">已通关</span>':item.playable?'<span class="pill-tag">可出击</span>':'<span class="pill-tag wait">待导入</span>';
        return `<button type="button" class="${cls}" data-mission="${item.id}"><span class="pill-code">${item.code}</span><span>${item.title}</span>${tag}</button>`;
      }).join('');
    }
    if(launchBtn){
      launchBtn.disabled=launching||!m.playable;
      launchBtn.querySelector('b').textContent=launching?'正在载入战场…':m.playable?'出击任务':'待下一批导入';
    }
  }

  for(const [i,c] of chapters.entries()){
    const b=document.createElement('button');
    b.type='button';b.className='door v19-plaque-frame '+c.key;
    b.innerHTML='<span class="inscription"><span class="name">'+c.title+'</span>'+
      '<span class="family v19-crt"><b>'+c.race+'战役</b></span></span>';
    b.dataset.campaignRace=c.id;
    b.setAttribute('aria-label','展开'+c.race+'战役《'+c.title+'》');
    b.addEventListener('pointerenter',e=>{
      if(e.pointerType!=='touch' && active!==i){
        hover=i;
        // UIManager owns the shared hover cue.
      }
    });
    b.addEventListener('pointerleave',()=>{if(hover===i)hover=-1});
    b.addEventListener('click',()=>select(i,true));
    byId('chapters').appendChild(b);doors.push(b);
  }

  function load(url){
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>resolve(img);
      img.onerror=()=>reject(new Error('图像解码失败'));
      img.src=url;
    });
  }

  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w || !h)return;
    const dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(5300000/(w*h)));
    if(screenState.facades.length&&screenState.w===w&&screenState.h===h&&screenState.dpr===dpr){
      draw();return;
    }
    const slim=w/h<.8 ? Math.max(40,Math.round(w*.128)):Math.min(Math.round(w*.186),Math.round(h*.274));
    const s=Math.min(slim,Math.floor(w*.205)),a=w-2*s;
    Object.assign(screenState,{w,h,s,a,dpr});
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.imageSmoothingQuality='high';
    stage.style.setProperty('--slim',s+'px');
    stage.style.setProperty('--wide',a+'px');
    stage.classList.toggle('narrow',s<106);
    if(!art)return;
    screenState.facades=chapters.map((_,i)=>buildFacade(art,i,s,h,dpr));
    screenState.pendingLeaves=true;
    draw();
  }
  function setContent(){
    const c=chapters[active];
    deck.className=c.key;
    byId('badge').src=platesData['crest'+active];
    text('race',c.race+'战役');text('faction',c.faction);
    text('title',c.title);text('pitch',c.pitch);
    renderMissionBrief();
    doors.forEach((b,i)=>{
      b.setAttribute('aria-current',String(i===active));
      b.setAttribute('aria-pressed',String(i===active));
      b.classList.toggle('active',i===active);
      b.disabled=i===active;
    });
    notice.textContent=c.race+'战役，'+c.title;
    byId('enter').setAttribute('aria-label','开始战役《'+c.title+'》，进入任务简报');
  }
  function showBrief(value,play=true){
    if(!ready || (transition && play) || briefing===value)return;
    briefing=value;
    stage.classList.toggle('reading',value);
    byId('story').hidden=value;byId('brief').hidden=!value;
    deck.querySelector('nav').hidden=value;
    text('page-title',value?'任务简报':'战役选择');
    if(!play)return;
    ui.services.playSound(value?'popup':'close');
    const c=chapters[active];
    notice.textContent=value?c.mission+'。'+c.goal:c.race+'战役，'+c.title;
    byId(value?'back':'enter').focus({preventScroll:true});
    if(!value&&!reduced.matches)byId('story').animate(
      [{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:340,easing:'ease-out'});
  }

  function rememberRace(){
    const campaignRace=chapters[active].id;
    if(ui.state.campaignRace!==campaignRace)ui.patchState({campaignRace});
  }

  function select(i,withFocus=false){
    if(!ready)return;
    if(i===active){
      if(briefing&&!wallpaper)showBrief(false);
      return;
    }
    if(wallpaper){
      live=active=i;
      ui.services.playSound('faction',chapters[active].id);
      rememberRace();
      weights=chapters.map((_,index)=>+(index===active));
      setContent();draw();reveal();
      return;
    }
    const from=weights.slice();
    hover=-1;
    if(briefing)showBrief(false,false);
    active=i;
    rememberRace();
    ui.services.playSound('door',chapters[active].id);
    stage.classList.add('moving');
    deck.inert=true;
    deck.style.opacity='0';
    setContent();
    // A new click may redirect the doors mid-flight. Interpolating the three
    // current shares preserves the full screen width without a jump or a queue.
    transition={from,start:null,ms:[835,947,1040][i],withFocus};
    if(reduced.matches)advance(performance.now());
  }
  function advance(now){
    if(!transition)return;
    // Always paint the ignition frame, even when the click arrived on a busy tick.
    transition.start??=now;
    const {from,start,ms,withFocus}=transition;
    const t=reduced.matches?1:sat((now-start)/ms);
    illumination=Math.sin(Math.PI*sat(t/.205));
    const open=ease(t,.128,.921);
    weights=from.map((f,i)=>lerp(f,+(i===active),open));
    const covered=ease(t,.59,.986);
    deck.style.opacity=String(covered);
    deckLift=(1-covered)*11;
    if(t>=1){
      transition=null;
      live=active;
      releaseFrames();
      stage.classList.remove('moving');
      deck.inert=false;
      deck.style.opacity='1';
      if(withFocus)byId('enter').focus({preventScroll:true});
    }
  }

  function releaseFrames(){
    for(const view of views){
      if(!view.frame)continue;
      view.frame.canvas.width=0;
      view.frame=null;
    }
  }
  function paintPlate(ctx,i,{time:t,lookX,lookY}){
    const img=art[chapters[i].key];
    ctx.save();
    // The horizon stays behind the independently posed figure and vehicle rigs.
    ctx.translate(-lookX*4,-lookY*2.6);
    ctx.drawImage(img,-5,-4,1412,1130);
    // Expose the outdoor plate separately from the character and the UI.
    ctx.fillStyle=i===2?'#050a1c50':'#08091940';
    ctx.fillRect(-5,-4,1412,1130);
    paintAir(ctx,i,t,false);
    ctx.restore();
    if(actors)actors.paint(ctx,i,t,lookX,lookY);
    else ctx.drawImage(stills[i]??=drawPortraitFallback(ctx,art['unit'+i]),0,0);
    paintAir(ctx,i,t,true);
  }
  function paintScene(i,w,h,a){
    const view=views[i];
    const scale=Math.max(a/1402,h/1122);
    const iw=1402*scale,ih=1122*scale;
    const focusX=[.749,.69,.69][i],focusY=[.437,.52,.397][i];
    const x=(a-iw)*focusX+(w-a)*.5;
    // Keep room for the hydra's opening jaw in wide chapter views as well.
    const y=(h-ih)*(wallpaper||i===1?focusY:.22);
    // Both the 1402px backdrop and the WebGL actor are magnified on Retina.
    // Keep the native resolution and use the same filter for both layers.
    const smoothing=ctx.imageSmoothingQuality;
    if(scale*canvas.width>screenState.w)ctx.imageSmoothingQuality='medium';
    if(transition){
      // Keep a clean plate before the gates clip it. A redirection can expose
      // any previous chapter again, even at a different window size.
      if(!view.frame){
        const sheet=document.createElement('canvas');
        sheet.width=1402;sheet.height=1122;
        view.frame=sheet.getContext('2d',{alpha:false});
        view.frame.imageSmoothingQuality='medium';
        paintPlate(view.frame,i,view);
      }else if(i===live)paintPlate(view.frame,i,view);
      // Only resample pixels in the current aperture, keeping the same
      // crop and aspect as the full-size live composition.
      ctx.drawImage(view.frame.canvas,-x/scale,-y/scale,w/scale,h/scale,0,0,w,h);
    }else{
      ctx.save();
      ctx.translate(x,y);ctx.scale(scale,scale);
      paintPlate(ctx,i,view);
      ctx.restore();
    }
    ctx.imageSmoothingQuality=smoothing;
    if(wallpaper)return;

    // Locally burn down the copy area, leaving faces and the horizon unfiltered.
    const horizon=ctx.createLinearGradient(0,0,0,h);
    const portrait=a/h<.65;
    for(const [p,v] of [[0,.46],[.15,0],[.4,0],[.61,portrait?.5:.09],[.8,portrait?.62:.15],[1,.71]])
      horizon.addColorStop(p,'rgba(1,4,9,'+v+')');
    ctx.fillStyle=horizon;ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.translate((w-a)/2+a*.11,h*.766);
    ctx.scale(a*.63,h*.397);
    const shade=ctx.createRadialGradient(0,0,.08,0,0,1);
    shade.addColorStop(0,'rgba(0,3,8,.78)');
    shade.addColorStop(.46,'rgba(0,4,9,.53)');
    shade.addColorStop(1,'rgba(0,4,9,0)');
    ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  function draw(){
    const {w,h,s,a,facades}=screenState;
    if(!w||!h||!facades.length)return;
    painted=transition?-1:active;
    if(wallpaper){
      paintScene(active,w,h,w);
      return;
    }
    // Integer device-pixel boundaries keep these clips simple scissor rects.
    const px=canvas.width/w;
    let x=0;
    for(let i=0;i<3;i++){
      const p=weights[i],b=doors[i];
      const end=i===2 ? w:Math.round((x+s+p*(a-s))*px)/px;
      const width=end-x;
      ctx.save();
      ctx.translate(x,0);ctx.beginPath();ctx.rect(0,0,width,h);ctx.clip();
      if(p>0)paintScene(i,width,h,a);
      paintGate(ctx,facades[i],i,s,h,width,p,elapsed,heat[i],active===i?illumination:0);
      ctx.restore();
      if(i!==0){
        ctx.fillStyle='#080707';ctx.fillRect(x-1.3,0,2.6,h);
        ctx.fillStyle='#f6d2974a';ctx.fillRect(x+1,0,1,h);
      }
      if(i===active)deck.style.transform='translate3d('+(x+(width-a)*.5)+'px,'+deckLift+'px,0)';
      b.style.left=x+'px';b.style.width=width+'px';
      b.firstElementChild.style.opacity=String((1-ease(p,.001,.068))*(i===active?1-illumination:1));
      x=end;
    }
  }
  function tick(now){
    if(!ready || signal.aborted || document.hidden)return;
    const dt=previous?Math.min(.06,(now-previous)*.001):0;
    previous=now;
    advance(now);
    // Keep the outgoing chapter alive during ignition, then hand off once
    // the new opening has width. Held portraits resume from their own pose.
    if(weights[active]>0)live=active;
    const animate=!reduced.matches||wallpaper;
    let dirty=animate||painted!==active;
    if(animate){
      elapsed+=dt;
      const follow=1-Math.exp(-dt*3);
      for(let i=0;i<views.length;i++){
        const v=views[i];
        if(v.frame&&i!==live)continue;
        v.time+=dt;
        v.lookX=lerp(v.lookX,pointerX,follow);
        v.lookY=lerp(v.lookY,pointerY,follow);
      }
    }
    for(let i=0;i<doors.length;i++){
      const hot=active!==i && !transition && (hover===i || doors[i].matches(':focus-visible'));
      doors[i].classList.toggle('lit',hot);
      if(heat[i]!==+hot)dirty=true;
      heat[i]=lerp(heat[i],+hot,reduced.matches?1:1-Math.exp(-dt*(hot?7.8:6.2)));
    }
    if(dirty)draw();
    if(!transition && performance.now()-now<9){
      actors?.warmNext();
      if(screenState.pendingLeaves&&!wallpaper&&performance.now()-now<9){
        const {facades,s,h}=screenState;
        screenState.pendingLeaves=prepareLeaf(facades,s,h);
      }
    }
  }

  const cycle=delta=>select((active+delta+3)%3,true);
  function reveal(){
    if(!reduced.matches)canvas.animate([{opacity:.27},{opacity:1}],{duration:455,easing:'ease-out'});
  }
  function toggleWallpaper(){
    if(!ready||transition)return;
    wallpaper=!wallpaper;
    ui.services.playSound(wallpaper?'popup':'close');
    hover=-1;
    stage.classList.toggle('wall',wallpaper);
    root.classList.toggle('cinema',wallpaper);
    deck.inert=byId('chapters').inert=wallpaper;
    byId('wallpaper').setAttribute('aria-pressed',String(wallpaper));
    notice.textContent=wallpaper?'动态壁纸，使用方向键切换，轻点画面或按 H 返回。':'返回战役选择';
    resize();reveal();
  }
  byId('wallpaper').onclick=toggleWallpaper;
  canvas.addEventListener('click',()=>{if(wallpaper)toggleWallpaper()});
  stage.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch')return;
    const bounds=stage.getBoundingClientRect();
    pointerX=2*(event.clientX-bounds.left)/screenState.w-1;
    pointerY=2*(event.clientY-bounds.top)/screenState.h-1;
  });
  stage.addEventListener('pointerleave',()=>{pointerX=pointerY=0});
  prev.onclick=()=>cycle(-1);next.onclick=()=>cycle(1);
  byId('enter').onclick=()=>showBrief(true);
  byId('back').onclick=()=>showBrief(false);
  picker?.addEventListener('click',e=>{
    const btn=e.target.closest?.('[data-mission]');
    if(!btn)return;
    ui.services.playSound('click');
    selectedMissionId=btn.dataset.mission;
    renderMissionBrief();
  });
  hyperionBar?.addEventListener('click',e=>{
    const tab=e.target.closest?.('[data-hub-tab]');
    if(!tab)return;
    ui.services.playSound('tab');
    activeHubTab=tab.dataset.hubTab||'bridge';
    renderMissionBrief();
  });
  hubPanel?.addEventListener('click',e=>{
    const btn=e.target.closest?.('[data-buy-upg]');
    if(!btn||btn.disabled)return;
    const upgId=btn.dataset.buyUpg;
    const cost=Number(btn.dataset.buyCost||0);
    if(upgId){
      buyCampaignUpgrade(upgId,cost);
      ui.services.playSound('confirm');
      renderMissionBrief();
    }
  });
  dlcBar?.addEventListener('click',async e=>{
    const btn=e.target.closest?.('[data-dlc-cmd]');
    if(!btn||dlcBusy)return;
    const cmd=btn.dataset.dlcCmd;
    const m=wolMissions.find(x=>x.id===selectedMissionId);
    if(cmd==='download'&&m?.dlcPacks?.length&&ui.services.downloadCampaignDlc){
      ui.services.playSound('confirm');
      dlcBusy=true;
      dlcBar.className='camp-dlc-bar';
      try{
        await ui.services.downloadCampaignDlc(m.dlcPacks,prog=>{
          const spd=prog.speedBps>1024?` · ${(prog.speedBps/(1024*1024)).toFixed(1)} MB/s`:'';
          dlcBar.innerHTML=`<div class="camp-dlc-info"><strong>正在下载扩展包：${prog.activeLabel} (${prog.progressPct}%)</strong>`+
            `<small>${formatMb(prog.loadedBytes)} / ${formatMb(prog.totalBytes)}${spd}</small>`+
            `<div class="camp-dlc-progress"><i style="width:${prog.progressPct}%"></i></div></div>`;
        });
      }catch(err){
        if(!signal.aborted)ui.services.playSound('error');
        notice.textContent='扩展包下载失败：'+String(err?.message||err);
      }finally{
        dlcBusy=false;
        void refreshDlcBar(m);
      }
    }else if(cmd==='clear'&&ui.services.clearCampaignDlc){
      ui.services.playSound('confirm');
      dlcBusy=true;
      try{
        await ui.services.clearCampaignDlc();
        notice.textContent='已清理本地战役扩展包缓存';
      }finally{
        dlcBusy=false;
        void refreshDlcBar(m);
      }
    }
  });
  diffGroup?.addEventListener('click',e=>{
    const btn=e.target.closest?.('[data-diff]');
    if(!btn)return;
    ui.services.playSound('click');
    selectedDifficulty=btn.dataset.diff;
    diffGroup.querySelectorAll('.camp-diff-btn').forEach(b=>b.classList.toggle('active',b===btn));
  });
  launchBtn?.addEventListener('click',async()=>{
    if(launching||!ui.services.launchCampaignMission)return;
    const m=wolMissions.find(x=>x.id===selectedMissionId);
    if(!m?.playable)return;
    ui.services.playSound('play');
    launching=true;
    renderMissionBrief();
    try{
      await ui.services.launchCampaignMission({missionId:m.id,difficulty:selectedDifficulty});
    }catch(err){
      if(!signal.aborted)ui.services.playSound('error');
      notice.textContent='战役启动失败：'+String(err?.message||err);
    }finally{
      launching=false;
      renderMissionBrief();
    }
  });
  byId('nav-tab')?.addEventListener('click',()=>{if(briefing)showBrief(false)});
  const supportsFull=document.fullscreenEnabled||document.webkitFullscreenEnabled;
  if(!supportsFull)full.hidden=true;
  function fullView(){return document.fullscreenElement||document.webkitFullscreenElement}
  function syncFull(){
    full.setAttribute('aria-pressed',String(!!fullView()));
    full.title=fullView()?'退出全屏 (F)':'全屏 (F)';
  }
  full.onclick=async()=>{
    if(full.hidden)return;
    ui.services.playSound('click');
    const element=document.documentElement;
    try{
      if(fullView())await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
      else await (element.requestFullscreen||element.webkitRequestFullscreen).call(element);
    }catch{
      full.title='当前窗口未允许全屏';
      notice.textContent=full.title;
    }
  };
  document.addEventListener('fullscreenchange',syncFull,{signal});
  document.addEventListener('webkitfullscreenchange',syncFull,{signal});
  // Let the shell handle Escape on the selection screen. Consume it one layer
  // earlier inside a briefing or wallpaper and leave modal shortcuts alone.
  window.addEventListener('keydown',e=>{
    if(!ready || ui.state.settingsOpen || ui.state.guideOpen || ui.state.busy ||
        e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented)return;
    if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
    const k=e.key.toLowerCase();
    let action;
    if(k==='arrowleft'||k==='arrowright')action=()=>cycle(k==='arrowright'?1:-1);
    else if(k==='h'||(wallpaper&&(k==='escape'||k==='enter')))action=toggleWallpaper;
    else if(k==='escape'&&briefing)action=()=>showBrief(false);
    else if(k==='enter'&&!e.target.closest?.('button'))action=()=>showBrief(!briefing);
    else if(k==='m')action=()=>sound.click();
    else if(k==='f')action=()=>full.click();
    if(!action)return;
    e.preventDefault();
    e.stopPropagation();
    if(!e.repeat)action();
  },{signal,capture:true});

  let finger,skipClickUntil=0;
  stage.addEventListener('pointerdown',e=>{
    if(e.isPrimary && e.pointerType==='touch')
      finger={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  stage.addEventListener('pointercancel',()=>finger=null);
  stage.addEventListener('pointerup',e=>{
    if(finger?.id!==e.pointerId)return;
    const dx=e.clientX-finger.x,dy=e.clientY-finger.y;
    finger=null;
    if(Math.abs(dx)>46 && Math.abs(dx)>Math.abs(dy)*1.6){
      skipClickUntil=performance.now()+360;
      cycle(dx<0?1:-1);
    }
  });
  stage.addEventListener('click',e=>{
    if(e.detail>0 && performance.now()<skipClickUntil){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);

  function sync(next){
    ui=next
    const audible=!ui.services.isMuted()
    sound.setAttribute('aria-pressed',String(audible))
    sound.title=(audible?'关闭':'开启')+'声音 (M)'
    byId('settings').setAttribute('aria-expanded',String(ui.state.settingsOpen))
    const i=chapters.findIndex(c=>c.id===ui.state.campaignRace)
    if(ready && i>=0 && i!==active)select(i)
  }

  stage.inert=true
  root.style.setProperty('--hangar','url('+v19UiArt.hangarBackdrop+')')
  syncFull()
  sync(ui)
  const images=Promise.all(Object.entries(platesData).map(async ([name,url])=>[name,await load(url)]))
  const scene=createWallpaper(ui.services.chunkLoader,signal,active).catch(error=>{
    if(signal.aborted)return
    console.error('战役三维近景载入失败',error)
    const warning=document.createElement('div')
    warning.className='load-warning'
    warning.setAttribute('role','alert')
    warning.textContent='三维近景载入失败，已切换为静态立绘。'
    stage.append(warning)
  })
  const loaded=Promise.all([images,scene,whenV19FoundryReady()]).then(([entries,live])=>{
    if(signal.aborted)return
    actors=live
    art=Object.fromEntries(entries)
    setContent()
    resize()
    ready=true
    stage.inert=false
    stage.classList.add('ready')
  }).catch(error=>{
    if(signal.aborted)return
    text('boot','战役资源加载失败，请返回主页重试。')
    console.error('战役画面初始化失败',error)
  })
  return {
    ready:loaded,sync,tick,resize,
    dispose(){
      ready=false
      lifetime.abort()
      releaseFrames()
      screenState.facades.length=0
      canvas.width=canvas.height=0
      root.remove()
    }
  }
}
