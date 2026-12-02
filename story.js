(()=>{
  if(globalThis.__recapExporter) return;
  globalThis.__recapExporter=true;
  let timer=null, card=null, patches=[], opened=false, missingSince=0, busy=false, lastAction=0;
  const buttons=()=>[...document.querySelectorAll('button,[role="button"]')];
  const rect=e=>e.getBoundingClientRect();
  const visible=e=>{const r=rect(e),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';};
  const label=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.textContent||'').trim();
  const findButton=re=>buttons().find(e=>visible(e)&&re.test(label(e)));
  const startButton=()=>findButton(/^(do dzieła!?|let.?s go!?|get started!?|start|watch recap|zobacz podsumowanie)$/i);
  function storyBounds(){
    const close=findButton(/^(close|zamknij)$/i);
    const mute=findButton(/^(mute|unmute|wycisz|wyłącz wyciszenie|włącz dźwięk)$/i);
    if (!close || !mute) return null;
    const ancestors=[];
    for(let e=close.parentElement;e&&e!==document.body;e=e.parentElement){
      if(!e.contains(mute)) continue;
      const r=rect(e);
      if(r.width>=200&&r.height>=r.width*1.72&&r.width/r.height<0.65&&r.right<=innerWidth+3&&r.bottom<=innerHeight+3&&r.top>=-3) ancestors.push(e);
    }
    if(!ancestors.length) return null;
    // Actual picture is 9:16, while the enclosing dialog also contains a download footer.
    const chosen=ancestors.sort((a,b)=>Math.abs(rect(a).height/rect(a).width-16/9)-Math.abs(rect(b).height/rect(b).width-16/9))[0];
    card=chosen;
    return {chosen,close,mute};
  }
  function hideControl(el) {
    if(!el||patches.some(p=>p.el===el)) return;
    patches.push({el,old:el.style.getPropertyValue('opacity'),priority:el.style.getPropertyPriority('opacity')});
    el.style.setProperty('opacity','0','important');
  }
  function cleanup(){
    clearInterval(timer);timer=null;
    for(const {el,old,priority} of patches){if(old)el.style.setProperty('opacity',old,priority);else el.style.removeProperty('opacity');}
    patches=[];card=null;opened=false;missingSince=0;
  }
  function notify(text) {
    const existing=document.getElementById('__recap_export_toast');
    if(existing)existing.remove();
    const t=document.createElement('div');t.id='__recap_export_toast';t.textContent=text;
    Object.assign(t.style,{position:'fixed',left:'16px',bottom:'16px',zIndex:'2147483647',background:'#161821',color:'#fff',border:'1px solid #555',padding:'13px 18px',borderRadius:'12px',font:'14px system-ui',maxWidth:'280px',boxShadow:'0 6px 24px #0005',pointerEvents:'none'});
    document.body.append(t);setTimeout(()=>t.remove(),8000);
  }
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const enabled=e=>visible(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true';
  function clickPoint(e,x,y){
    const r=rect(e),cx=r.left+r.width*x,cy=r.top+Math.min(r.height,r.width*16/9)*y;
    const target=document.elementFromPoint(cx,cy);
    if(!target||!e.contains(target))return false;
    const init={bubbles:true,cancelable:true,composed:true,clientX:cx,clientY:cy,button:0,buttons:1,pointerId:1,pointerType:'mouse',isPrimary:true};
    target.dispatchEvent(new PointerEvent('pointerdown',init));
    target.dispatchEvent(new MouseEvent('mousedown',init));
    target.dispatchEvent(new PointerEvent('pointerup',{...init,buttons:0}));
    target.dispatchEvent(new MouseEvent('mouseup',{...init,buttons:0}));
    target.dispatchEvent(new MouseEvent('click',{...init,buttons:0}));
    return true;
  }
  async function advance({quiz=null}={}){
    if(busy||Date.now()-lastAction<300)return {acted:false};
    const bounds=storyBounds();if(!bounds)return {acted:false};
    busy=true;lastAction=Date.now();
    try{
      const current=bounds.chosen;
      const choiceSel='[role="radio"],[role="checkbox"],input[type="radio"],input[type="checkbox"],[aria-checked]';
      const choices=[...current.querySelectorAll(choiceSel)].filter(enabled);
      const nextPattern=/^(?:continue|next|play|submit|check(?: answer)?|show(?: me)?(?: the)? answer|reveal(?: answer)?|dalej|kontynuuj|odtwórz|sprawdź(?: odpowiedź)?|pokaż(?: mi)? odpowiedź|zatwierdź)$/i;
      const next=()=>[...current.querySelectorAll('button,[role="button"]')].find(e=>enabled(e)&&nextPattern.test(label(e)));
      if(quiz){
        if(quiz.action==='answer'){
          const selected=choices.find(e=>e.getAttribute('aria-checked')==='true'||e.checked);
          let acted=!!selected;
          if(!acted&&choices.length){choices[0].click();acted=true;}
          if(!acted&&quiz.choices.length){const point=quiz.choices[0];acted=clickPoint(current,point.x,point.y);}
          return {acted,method:'quiz-answer',id:quiz.id};
        }
        if(quiz.action==='next'){
          const n=next();let acted=false;
          if(n){n.click();acted=true;}else if(quiz.next)acted=clickPoint(current,quiz.next.x,quiz.next.y);
          return {acted,method:'quiz-continue',id:quiz.id};
        }
        return {acted:false};
      }
      // Semantic fallback: with a form, select but never advance in the
      // same action. Advance only if an accessible checked state is visible.
      if(choices.length){
        const selected=choices.find(e=>e.getAttribute('aria-checked')==='true'||e.checked);
        if(!selected){choices[0].click();return {acted:true,method:'semantic-answer'};}
        const n=next();if(n){n.click();return {acted:true,method:'semantic-next'};}
        return {acted:false};
      }
      const n=next();
      if(n&&/^(continue|kontynuuj|reveal(?: answer)?|pokaż(?: mi)? odpowiedź)$/i.test(label(n))){
        n.click();return {acted:true,method:'continue'};
      }
      return {acted:false};
    }finally{busy=false;}
  }
  async function tick(){
    const bounds=storyBounds();
    if(!bounds){
      if(opened&&!missingSince) missingSince=Date.now();
      if(opened) await chrome.runtime.sendMessage({target:'worker',type:'geometry',geometry:null,end:Date.now()-missingSince>1300}).catch(()=>{});
      return;
    }
    opened=true;missingSince=0;
    const r=rect(bounds.chosen),height=Math.min(r.height,r.width*16/9);
    // Only hide the three overlay buttons; leave progress bars for end detection.
    const unmute=/^(unmute|wyłącz wyciszenie|włącz dźwięk)$/i.test(label(bounds.mute));
    if(unmute) bounds.mute.click();
    hideControl(bounds.close);hideControl(bounds.mute);
    for(const b of buttons()) if(bounds.chosen.contains(b)&&/^(more actions|więcej działań)$/i.test(label(b))) hideControl(b);
    const replay=[...bounds.chosen.querySelectorAll('button,[role="button"]')].some(e=>visible(e)&&/^(replay|watch again|odtwórz ponownie|obejrzyj ponownie)$/i.test(label(e)));
    const geometry={x:r.left/innerWidth,y:r.top/innerHeight,w:r.width/innerWidth,h:height/innerHeight,vw:innerWidth,vh:innerHeight};
    await chrome.runtime.sendMessage({target:'worker',type:'geometry',geometry,end:replay}).catch(()=>{});
  }
  chrome.runtime.onMessage.addListener((m,_s,respond)=>{
    if(m.type==='recap-prepare'){
      (async()=>{
        cleanup();
        const old=storyBounds();
        if(old){old.close.click();for(let i=0;i<20&&storyBounds();i++)await sleep(100);}
        const btn=startButton();
        return btn?{ok:true}:{ok:false,error:'Recap start button not found. Open youtube.com/recap and sign in.'};
      })().then(respond,e=>respond({ok:false,error:e.message}));return true;
    }
    if(m.type==='recap-play'){
      const btn=startButton();
      if(!btn){respond({ok:false,error:'Recap start page not found.'});return;}
      btn.click();
      timer=setInterval(()=>tick(),220);void tick();
      respond({ok:true});
    }
    if(m.type==='recap-speed-forward'){
      const bounds=storyBounds();
      if(!bounds||busy){respond({acted:false});return;}
      const current=bounds.chosen;
      const explicit=[...current.querySelectorAll('button,[role=button]')].find(e=>enabled(e)&&/^(next(?: card| slide)?|dalej|następna(?: karta)?)$/i.test(label(e)));
      if(explicit){explicit.click();respond({acted:true});return;}
      // Click the ordinary right-side story navigation zone, away from buttons/links.
      const r=rect(current),cx=r.left+r.width*.973,cy=r.top+Math.min(r.height,r.width*16/9)*.49;
      const hit=document.elementFromPoint(cx,cy);
      if(!hit||!current.contains(hit)||hit.closest('a[href],button,[role=button]')){respond({acted:false});return;}
      respond({acted:clickPoint(current,.973,.49)});return;
    }
    if(m.type==='recap-advance'){advance(m).then(respond,e=>respond({acted:false,error:e.message}));return true;}
    if(m.type==='recap-cleanup'){cleanup();respond({ok:true});}
    if(m.type==='recap-notice'){notify(m.text);respond({ok:true});}
  });
})();