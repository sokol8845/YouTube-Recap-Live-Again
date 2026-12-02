// Detects interactive quiz artwork, independently of the user's answers and screen size.
function darkComponents(data,w,h,region) {
  const [x0,y0,x1,y1]=region.map((v,i)=>Math.round(v*(i%2?h:w)));
  const rw=x1-x0,rh=y1-y0,seen=new Uint8Array(rw*rh),queue=new Int32Array(rw*rh),found=[];
  const dark=(x,y)=>{const i=(y*w+x)*4;return Math.max(data[i],data[i+1],data[i+2])<155;};
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=(y-y0)*rw+x-x0;
    if(seen[i]||!dark(x,y))continue;
    let lo=0,hi=1,minx=x,maxx=x,miny=y,maxy=y;queue[0]=i;seen[i]=1;
    while(lo<hi){
      const v=queue[lo++],xx=v%rw+x0,yy=Math.floor(v/rw)+y0;
      minx=Math.min(minx,xx);maxx=Math.max(maxx,xx);miny=Math.min(miny,yy);maxy=Math.max(maxy,yy);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;const nx=xx+dx,ny=yy+dy;if(nx<x0||nx>=x1||ny<y0||ny>=y1)continue;
        const n=(ny-y0)*rw+nx-x0;if(!seen[n]&&dark(nx,ny)){seen[n]=1;queue[hi++]=n;}
      }
    }
    found.push({x:(minx+maxx+1)/(2*w),y:(miny+maxy+1)/(2*h),width:(maxx-minx+1)/w,height:(maxy-miny+1)/h,fill:hi/((maxx-minx+1)*(maxy-miny+1)),ratio:(maxx-minx+1)/(maxy-miny+1)});
  }
  return found;
}
function questionFingerprint(data,w,h) {
  // The question and answer labels are stable; the gold scratch-off images animate.
  // Average dark-ink occupancy in small cells for tolerance to subtle scaling/antialiasing.
  const cells=[];
  for(const [x0,y0,x1,y1,nx,ny] of [[.17,.10,.83,.24,32,12],[.08,.32,.40,.88,16,24]]){
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      const l=Math.floor((x0+(x1-x0)*x/nx)*w),r=Math.ceil((x0+(x1-x0)*(x+1)/nx)*w),t=Math.floor((y0+(y1-y0)*y/ny)*h),b=Math.ceil((y0+(y1-y0)*(y+1)/ny)*h);
      let n=0,count=0;
      for(let yy=t;yy<b;yy+=2)for(let xx=l;xx<r;xx+=2){let i=(yy*w+xx)*4;n++;if(Math.max(data[i],data[i+1],data[i+2])<110)count++;}
      cells.push(count/n>.16?'1':'0');
    }
  }
  return cells.join('');
}
export function sameQuestion(a,b) {
  if(!a||!b||a.length!==b.length)return false;
  let changed=0,ink=0;
  for(let i=0;i<a.length;i++){if(a[i]!==b[i])changed++;if(a[i]==='1'||b[i]==='1')ink++;}
  return ink>0&&changed/ink<.26;
}
export function detectQuiz(data,w,h){
  if(!data||!w||!h)return null;
  const light=(x,y)=>{const i=(Math.min(h-1,Math.round(y*h))*w+Math.min(w-1,Math.round(x*w)))*4;return Math.min(data[i],data[i+1],data[i+2])>225;};
  function blankInterior(x,y){let count=0,n=0;for(let dy=-.009;dy<=.009;dy+=.003)for(let dx=-.015;dx<=.015;dx+=.003){n++;if(light(x+dx,y+dy))count++;}return count/n>.93;}
  let white=0,total=0;
  for(const x of [.085,.20,.32,.91,.94])for(const y of [.28,.39,.48,.57,.69,.8,.89,.93]){total++;if(light(x,y))white++;}
  if(white/total<.51)return null;
  const boxes=darkComponents(data,w,h,[.05,.25,.28,.85])
    .filter(c=>c.width>=.025&&c.width<=.09&&c.height>=.016&&c.height<=.055&&c.ratio>.72&&c.ratio<1.45&&c.fill<.60&&c.fill>.035&&light(c.x,c.y)&&blankInterior(c.x,c.y))
    .sort((a,b)=>a.y-b.y);
  const next=darkComponents(data,w,h,[.70,.79,.98,.985])
    .filter(c=>c.width>.06&&c.width<.21&&c.height>.018&&c.height<.075&&c.ratio>1.15&&c.ratio<2.9&&c.fill>.40)
    .sort((a,b)=>b.y-a.y)[0];
  if(!boxes.length||!next)return null;
  // Three similarly aligned rows. Filter unrelated square text glyphs by horizontal alignment.
  const aligned=boxes.filter(c=>Math.abs(c.x-boxes[0].x)<.035);
  if(!aligned.length)return null;
  const choices=aligned.filter((c,i)=>i===0||c.y-aligned[i-1].y>.09);
  if(!choices.length)return null;
  return {choices:choices.map(({x,y})=>({x,y})),next:{x:next.x,y:next.y},fingerprint:questionFingerprint(data,w,h)};
}


// A forward click is permitted only after an answer from this question was
// attempted AND the first formerly empty checkbox was observed to disappear.
// Three visible empty boxes can never be interpreted as a result screen.
const related=(a,b)=>{
  if(!a||!b)return false;
  const split=a.length/2;
  return sameQuestion(a.slice(0,split),b.slice(0,split))
      || sameQuestion(a.slice(split),b.slice(split));
};
export class QuizTracker {
  constructor(){this.sequence=0;this.current=null;this.pending=null;this.missingSince=null;this.lastSeen=-Infinity;}
  markAttempt(id,action,ts,acted){
    if(!acted||!this.current||id!==this.current.id)return;
    if(action==='answer')this.current.answerAttemptAt=ts;
  }
  observe(quiz,ts){
    if(!quiz){
      this.missingSince??=ts;
      // Keep the active question through the result animation; generic
      // continuation must not skip the next question during transitions.
      if(ts-this.missingSince>12000){this.current=null;this.pending=null;}
      return null;
    }
    this.lastSeen=ts;this.missingSince=null;
    const state=this.current;
    const firstPresent=state&&quiz.choices.some(p=>Math.abs(p.x-state.first.x)<.045&&Math.abs(p.y-state.first.y)<.055);
    if(state&&state.answerAttemptAt!=null&&related(quiz.fingerprint,state.fingerprint)
      &&quiz.choices.length<state.count&&!firstPresent){
      this.pending=null;
      state.selectedSince??=ts;
      if(ts-state.selectedSince<800)return null;
      return {...quiz,id:state.id,action:'next'};
    }
    if(state)state.selectedSince=null;
    // A fully blank form is ALWAYS an answer target, even if a perceptual
    // fingerprint happens to be similar to the preceding question.
    if(quiz.choices.length<2)return null;
    if(state&&sameQuestion(quiz.fingerprint,state.fingerprint)&&quiz.choices.length>=state.count){
      this.pending=null;
      return {...quiz,id:state.id,action:'answer'};
    }
    if(!this.pending||!sameQuestion(quiz.fingerprint,this.pending.fingerprint)||quiz.choices.length!==this.pending.count){
      this.pending={fingerprint:quiz.fingerprint,count:quiz.choices.length,since:ts};
      return null;
    }
    if(ts-this.pending.since<650)return null;
    this.current={id:++this.sequence,fingerprint:quiz.fingerprint,count:quiz.choices.length,
      first:quiz.choices[0],answerAttemptAt:null,selectedSince:null};
    this.pending=null;
    return {...quiz,id:this.current.id,action:'answer'};
  }
}
