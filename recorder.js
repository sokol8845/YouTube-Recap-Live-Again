import {TimelineReader,SpeedController} from './timeline.mjs';
import {detectQuiz,QuizTracker} from './quiz-detector.mjs';
let session=null;
const tell=(type,data={})=>chrome.runtime.sendMessage({target:'worker',type,...data});
const MIME_TYPES=[
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.420028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus'
];
const MAX_MS=12*60*1000;
const now=()=>performance.now();
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
function encoderFor(stream,mimeType){
  return new MediaRecorder(stream,{mimeType,videoBitsPerSecond:5_000_000,audioBitsPerSecond:128_000});
}
async function testEncoder(s,mimeType){
  if(!MediaRecorder.isTypeSupported(mimeType))return false;
  const canvas=s.canvas,ctx=s.ctx;
  const cs=canvas.captureStream(30);
  const stream=new MediaStream([...cs.getVideoTracks(),...s.source.getAudioTracks()]);
  let recorder,interval,timeout;
  try {
    recorder=encoderFor(stream,mimeType);
    return await new Promise(resolve=>{
      let received=false,settled=false;
      const done=result=>{if(settled)return;settled=true;clearTimeout(timeout);clearInterval(interval);try{if(recorder.state!=='inactive')recorder.stop()}catch{}resolve(result)};
      recorder.ondataavailable=e=>{if(e.data.size>100){received=true;done(true)}};
      recorder.onerror=()=>done(false);
      recorder.onstop=()=>done(received);
      let i=0;const paint=()=>{ctx.fillStyle=i++%2?'#181818':'#202020';ctx.fillRect(0,0,canvas.width,canvas.height);};
      try{recorder.start(250);paint();interval=setInterval(paint,50);timeout=setTimeout(()=>done(false),1600);}catch{done(false);}
    });
  }catch{return false}
  finally{clearTimeout(timeout);clearInterval(interval);cs.getTracks().forEach(t=>t.stop());}
}
async function selectEncoder(s){
  for(const [width,height] of [[1080,1920],[720,1280]]) {
    s.canvas.width=width;s.canvas.height=height;
    for(const mime of MIME_TYPES.filter(m=>m.startsWith('video/mp4'))){
      if(await testEncoder(s,mime)){s.mime=mime;return}
    }
  }
  s.canvas.width=1080;s.canvas.height=1920;
  for(const mime of MIME_TYPES.filter(m=>m.startsWith('video/webm'))){
    if(await testEncoder(s,mime)){s.mime=mime;return}
  }
  throw new Error('Chrome does not support any available encoder.');
}
function cropPixels(g,vw,vh){
  if(!g||!Object.values(g).every(Number.isFinite)||!vw||!vh)return null;
  // Chrome can surround the captured viewport with padding to meet the negotiated video dimensions.
  const scale=Math.min(vw/g.vw,vh/g.vh);
  const contentW=g.vw*scale,contentH=g.vh*scale;
  const x=clamp(Math.round((vw-contentW)/2+g.x*contentW),0,vw-2);
  const y=clamp(Math.round((vh-contentH)/2+g.y*contentH),0,vh-2);
  const w=clamp(Math.round(g.w*contentW),2,vw-x);
  const h=clamp(Math.round(g.h*contentH),2,vh-y);
  if(w<100||h<100||w/h<.48||w/h>.65)return null;
  return {x,y,w,h};
}
// The story has a segmented white-on-grey timeline across its top edge.
// Check for a nearly full row of separate bright segments, not a white background.
function fullTimeline(image,width,height){
  for(let row=6;row<Math.min(height,20);row++){
    let count=0,runs=0,run=0,first=0,last=0;
    const min=Math.round(width*.02),max=Math.round(width*.98);
    for(let x=min;x<max;x++){
      const i=(row*width+x)*4,r=image[i],g=image[i+1],b=image[i+2];
      const white=Math.min(r,g,b)>224 && Math.max(r,g,b)-Math.min(r,g,b)<22;
      if(white){count++;run++;if(x<width*.12)first++;if(x>width*.88)last++;}
      else if(run){if(run>=4&&run<width*.11)runs++;run=0;}
    }
    if(run>=4&&run<width*.11)runs++;
    const coverage=count/(max-min);
    if(runs>=10&&runs<=34&&coverage>.68&&coverage<.94&&first>width*.065&&last>width*.065) return true;
  }
  return false;
}
async function start(m){
  if(session)throw new Error('An export is already in progress.');
  const s={tabId:m.tabId,created:now(),chunks:[],quizTracker:new QuizTracker(),timelineReader:new TimelineReader(),speed:new SpeedController(m.mode),mode:m.mode||'normal',lastGeometry:null,active:true,peak:0,samples:0,starting:true};
  session=s;
  try{
    const source=await navigator.mediaDevices.getUserMedia({
      audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:m.streamId}},
      video:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:m.streamId,maxWidth:3840,maxHeight:2160,maxFrameRate:30}}
    });
    s.source=source;
    if(!source.getAudioTracks().length||!source.getVideoTracks().length)throw new Error('Chrome did not provide video and audio tracks for the selected tab.');
    const video=document.createElement('video');s.video=video;video.muted=true;video.playsInline=true;video.srcObject=source;
    await video.play();
    const canvas=document.createElement('canvas');s.canvas=canvas;canvas.width=1080;canvas.height=1920;
    s.ctx=canvas.getContext('2d',{alpha:false});
    const probe=document.createElement('canvas');probe.width=540;probe.height=24;
    s.probe=probe.getContext('2d',{willReadFrequently:true});
    const inspect=document.createElement('canvas');inspect.width=540;inspect.height=960;s.inspect=inspect.getContext('2d',{willReadFrequently:true});
    try {
      s.audio=new AudioContext();
      const input=s.audio.createMediaStreamSource(source);
      s.analyser=s.audio.createAnalyser();s.analyser.fftSize=1024;
      input.connect(s.analyser);s.analyser.connect(s.audio.destination);
      s.wave=new Uint8Array(1024);s.audio.resume().catch(()=>{});
    }catch{}
    source.getTracks().forEach(track=>track.addEventListener('ended',()=>void stop(s,'The tab stopped sharing.',true)));
    await selectEncoder(s);
    s.created=now();
    s.starting=false;
    s.loop=setInterval(()=>frame(s),33);
    s.watch=setInterval(()=>watch(s),400);
    return {ok:true};
  }catch(e){await release(s);session=null;throw e;}
}
function beginEncoding(s){
  const image=s.canvas.captureStream(30);
  s.canvasStream=image;
  const output=new MediaStream([...image.getVideoTracks(),...s.source.getAudioTracks()]);
  s.encoder=encoderFor(output,s.mime);
  s.encoder.ondataavailable=e=>{if(e.data.size)s.chunks.push(e.data);};
  s.encoder.onerror=e=>void stop(s,'Encoder error: '+(e.error?.message||'unknown'),true);
  s.started=now();
  s.encoder.start(1000);
}
function frame(s){
  if(session!==s||s.stopping||!s.lastGeometry||s.video.readyState<2)return;
  const c=cropPixels(s.lastGeometry,s.video.videoWidth,s.video.videoHeight);
  if(!c)return;
  s.frameCount=(s.frameCount||0)+1;
  try{
    s.ctx.drawImage(s.video,c.x,c.y,c.w,c.h,0,0,s.canvas.width,s.canvas.height);
    if(!s.encoder)beginEncoding(s);
  }catch(e){void stop(s,e.message,true);}
}
function watch(s){
  if(session!==s||s.stopping)return;
  const age=now()-s.created;
  if(!s.encoder){
    if(age>20000)void stop(s,'Could not detect the vertical Recap card. Geometry: '+(s.geomCount||0)+'; video: '+s.video.videoWidth+'×'+s.video.videoHeight+'; state: '+s.video.readyState+'; crop: '+JSON.stringify(s.lastGeometry)+'; frames: '+(s.frameCount||0)+'.',true);
    return;
  }
  if(s.analyser&&s.audio.state==='running'){
    s.analyser.getByteTimeDomainData(s.wave);
    let peak=0;for(const value of s.wave)peak=Math.max(peak,Math.abs(value-128));
    s.peak=Math.max(s.peak,peak);s.samples++;
  }
  if(!s.lastGeometry)return;
  if(age>MAX_MS){void stop(s,'12-minute limit reached; saved the recording so far.',true);return;}

  try {
    s.probe.drawImage(s.canvas,0,0,s.canvas.width,s.canvas.height*.025,0,0,540,24);
    const timeline=s.probe.getImageData(0,0,540,24).data;
    // Estimate progress from the bright bars; if unchanged, try labeled interactive controls.
    let bright=0;
    for(let y=7;y<16;y++)for(let x=10;x<530;x++){
      const i=(y*540+x)*4;
      if(Math.min(timeline[i],timeline[i+1],timeline[i+2])>224)bright++;
    }
    if(s.progress===undefined||Math.abs(bright-s.progress)>12){s.progress=bright;s.progressSince=now();}
    s.inspect.drawImage(s.canvas,0,0,540,960);
    const rawQuiz=detectQuiz(s.inspect.getImageData(0,0,540,960).data,540,960);
    const quiz=s.quizTracker.observe(rawQuiz,now());
    if(quiz){
      const last=s.lastDispatch;
      const actionChanged=!last||last.id!==quiz.id||last.action!==quiz.action;
      if(actionChanged||now()-last.at>3000){
        s.lastDispatch={id:quiz.id,action:quiz.action,at:now()};
        void tell('advance',{tabId:s.tabId,quiz}).then(result=>{
          s.quizTracker.markAttempt(quiz.id,quiz.action,now(),!!result?.acted);
        }).catch(()=>{});
      }
    }else if(!rawQuiz&&now()-s.quizTracker.lastSeen>12000&&now()-s.progressSince>6500&&now()-(s.lastAdvance||0)>5000){
      s.lastAdvance=now();
      void tell('advance',{tabId:s.tabId,quiz:null}).catch(()=>{});
    }
    const progress=s.timelineReader.read(timeline,540,24);
    const interactivity=!!rawQuiz||!!quiz||now()-s.quizTracker.lastSeen<12000;
    if(s.speed.observe(progress,now(),interactivity))void tell('speed-forward',{tabId:s.tabId}).catch(()=>{});
    const full=now()-s.started>30000&&fullTimeline(timeline,540,24);
    if(full){s.fullSince??=now();if(now()-s.fullSince>1500)void stop(s,'Export complete.');}
    else s.fullSince=null;
  }catch{}
}
async function release(s){
  clearInterval(s.loop);clearInterval(s.watch);
  s.canvasStream?.getTracks().forEach(t=>t.stop());
  s.source?.getTracks().forEach(t=>t.stop());
  if(s.video){s.video.pause();s.video.srcObject=null;}
  if(s.audio)await s.audio.close().catch(()=>{});
}
async function stop(s,reason,warning=false,discard=false){
  if(session!==s||s.stopping)return;
  s.stopping=true;
  clearInterval(s.loop);clearInterval(s.watch);
  let message=reason;
  try{
    if(s.encoder&&s.encoder.state!=='inactive'){
      await new Promise(resolve=>{s.encoder.addEventListener('stop',resolve,{once:true});s.encoder.stop();});
    }
    if(!discard&&s.chunks.length){
      const mime=s.encoder.mimeType;
      let ext=mime.startsWith('video/mp4')?'mp4':'webm';
      if(s.samples>10&&s.peak<2){warning=true;message+=' No audio signal detected. Check mute settings and try again.';}
      let blob=new Blob(s.chunks,{type:mime});
      if(ext==='webm'){
        try{
          const media=await import('./mediabunny.min.mjs');
          const input=new media.Input({source:new media.BlobSource(blob),formats:media.ALL_FORMATS});
          const target=new media.BufferTarget();
          const output=new media.Output({format:new media.Mp4OutputFormat(),target});
          const conversion=await media.Conversion.init({input,output});
          if(!conversion.isValid||conversion.discardedTracks.length)throw new Error('Conversion could omit a track.');
          await conversion.execute();
          blob=new Blob([target.buffer],{type:'video/mp4'});ext='mp4';
          input.dispose();
        }catch(e){warning=true;message+=' MP4 conversion failed: '+e.message+' Saved WebM.';}
      }
      const url=URL.createObjectURL(blob);
      const stamp=new Date().toISOString().slice(0,19).replace(/:/g,'-');
      const suffix={half:'-1x2',twoThirds:'-2x3'}[s.mode]||'';
      const filename='YouTube-Recap-'+stamp+suffix+(warning?'-check':'')+'.'+ext;
      try{
        const result=await tell('download',{url,filename});
        if(!result?.id)throw new Error(result?.error||'Could not save the file.');
        message+=' File: '+filename;
      }finally{setTimeout(()=>URL.revokeObjectURL(url),120000);}
    }else{warning=true;message+=' No file was created.';}
  }catch(e){warning=true;message='Save error: '+e.message;}
  finally{
    await release(s);session=null;
    await tell('finish',{tabId:s.tabId,message,warning}).catch(()=>{});
  }
}
chrome.runtime.onMessage.addListener((m,_sender,respond)=>{
  if(m.target!=='recorder')return;
  (async()=>{
    if(m.type==='state')return {active:!!session,tabId:session?.tabId};
    if(m.type==='start')return start(m);
    if(m.type==='geometry'){
      const s=session;if(!s||s.tabId!==m.tabId||s.stopping)return {ok:false};
      if(m.end){if(s.encoder)void stop(s,'Export complete.');return {ok:true};}
      s.lastGeometry=m.geometry;s.geomCount=(s.geomCount||0)+1;frame(s);return {ok:true};
    }
    if(m.type==='stop'&&session){void stop(session,m.reason,true);return {ok:true};}
    if(m.type==='abort'&&session){void stop(session,'Export cancelled.',true,true);return {ok:true};}
    if(m.type==='closed'&&session?.tabId===m.tabId){void stop(session,'The Recap tab was closed or navigated away.',true);return {ok:true};}
  })().then(respond,e=>respond({ok:false,error:e.message}));
  return true;
});