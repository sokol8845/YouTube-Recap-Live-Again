const RECAP = 'https://www.youtube.com/recap';
const isRecap = value => { try { const u = new URL(value); return u.origin === 'https://www.youtube.com' && u.pathname.replace(/\/$/,'') === '/recap'; } catch { return false; } };
async function offscreen() {
  const contexts = await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) await chrome.offscreen.createDocument({
    url:'offscreen.html', reasons:['USER_MEDIA','BLOBS'],
    justification:'Record video and audio only from the Recap tab selected by the user.'
  });
}
async function badge(tabId, text, title, color='#d73851') {
  await Promise.allSettled([
    chrome.action.setBadgeText({tabId,text}),chrome.action.setBadgeBackgroundColor({tabId,color}),
    chrome.action.setTitle({tabId,title})
  ]);
}
async function page(tabId, message) {
  try { return await chrome.tabs.sendMessage(tabId,message); } catch { return null; }
}
async function send(message) { return chrome.runtime.sendMessage({target:'recorder',...message}); }
let starting = false;
const MODE_NAMES={normal:'normal',half:'1:2 (50% shorter)',twoThirds:'2:3 (33% shorter)'};
async function startExport(tab,mode='normal') {
  if(!tab?.id)return;
  if (starting) return;
  starting = true;
  try {
    await offscreen();
    const state = await send({type:'state'});
    if (state?.active) {
      if(state.tabId === tab.id) await send({type:'stop',reason:'Stopped manually.'});
      else await chrome.tabs.update(state.tabId,{active:true});
      return;
    }
    if (!isRecap(tab.url)) {
      await chrome.tabs.create({url:RECAP});
      return;
    }
    await badge(tab.id,'…','Preparing Recap…');
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['story.js']});
    const prepared = await page(tab.id,{type:'recap-prepare'});
    if (!prepared?.ok) throw new Error(prepared?.error || 'Recap start button not found.');
    const streamId = await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});
    const started = await send({type:'start',tabId:tab.id,streamId,mode});
    if (!started?.ok) throw new Error(started?.error || 'Could not start capture.');
    await badge(tab.id,'REC','Recap – mode '+MODE_NAMES[mode]+'. Click again to stop.');
    const opened = await page(tab.id,{type:'recap-play'});
    if (!opened?.ok) { await send({type:'abort'}); throw new Error(opened?.error || 'Could not start the story.'); }
  } catch(e) {
    await badge(tab.id,'!','Error: '+e.message);
    await page(tab.id,{type:'recap-notice',text:'Error: '+e.message});
  } finally { starting=false; }
}
chrome.action.onClicked.addListener(tab=>startExport(tab,'normal'));
chrome.runtime.onInstalled.addListener(()=>{
  chrome.contextMenus.removeAll(()=>{
    chrome.contextMenus.create({id:'recap-normal',title:'Export – normal (1:1)',contexts:['action']});
    chrome.contextMenus.create({id:'recap-half',title:'Export – 1:2 (50% shorter)',contexts:['action']});
    chrome.contextMenus.create({id:'recap-two-thirds',title:'Export – 2:3 (33% shorter)',contexts:['action']});
  });
});
chrome.contextMenus.onClicked.addListener((info,tab)=>{
  const mode={'recap-normal':'normal','recap-half':'half','recap-two-thirds':'twoThirds'}[info.menuItemId];
  if(mode)void startExport(tab,mode);
});
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(m.target!=='worker') return;
  (async()=>{
    if(m.type==='geometry' && sender.tab?.id!==undefined) {
      if (!isRecap(sender.url || sender.tab.url)) return {error:'Unexpected source page.'};
      return send({type:'geometry',tabId:sender.tab.id,geometry:m.geometry,end:m.end});
    }
    if(m.type==='advance') return page(m.tabId,{type:'recap-advance',quiz:m.quiz});
    if(m.type==='speed-forward') return page(m.tabId,{type:'recap-speed-forward'});
    if(m.type==='finish') {
      await page(m.tabId,{type:'recap-cleanup'});
      await badge(m.tabId,m.warning?'!':'OK',m.message,m.warning?'#b46a14':'#26855b');
      await page(m.tabId,{type:'recap-notice',text:m.message});
      return {ok:true};
    }
    if(m.type==='download') {
      const id=await chrome.downloads.download({url:m.url,filename:m.filename,saveAs:false,conflictAction:'uniquify'});
      return {id};
    }
  })().then(respond,e=>respond({error:e.message}));
  return true;
});
chrome.tabs.onRemoved.addListener(tabId=>send({type:'closed',tabId}).catch(()=>{}));
chrome.tabs.onUpdated.addListener((tabId,change)=>{
  if(change.url && !isRecap(change.url)) send({type:'closed',tabId}).catch(()=>{});
});