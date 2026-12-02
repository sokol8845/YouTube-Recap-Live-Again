// The segmented story progress strip is part of the rendered card; no account-specific data is used.
function median(values){const a=[...values].sort((x,y)=>x-y);return a[Math.floor(a.length/2)];}
function rowRuns(data,w,y){
  const runs=[];let start=-1;
  for(let x=0;x<=w;x++){
    const i=(y*w+x)*4;
    const neutral=x<w&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])<24&&Math.max(data[i],data[i+1],data[i+2])>55;
    if(neutral&&start<0)start=x;
    if(!neutral&&start>=0){if(x-start>=Math.max(5,w*.009))runs.push({left:start,right:x,width:x-start});start=-1;}
  }
  return runs;
}
export function detectTimelineLayout(data,w,h){
  let best=null;
  for(let row=Math.floor(h*.27);row<Math.ceil(h*.78);row++){
    const runs=rowRuns(data,w,row);
    if(runs.length<6||runs.length>34)continue;
    const pitch=median(runs.slice(1).map((r,i)=>r.left-runs[i].left));
    if(pitch<=0||runs[0].left>w*.09||runs.at(-1).right<w*.91)continue;
    const typicalWidth=median(runs.map(r=>r.width));
    if(typicalWidth/pitch<.55||typicalWidth/pitch>.97)continue;
    const regular=runs.every((r,i)=>r.width>=typicalWidth*.57&&r.width<=typicalWidth*1.42&&(!i||Math.abs((r.left-runs[i-1].left)-pitch)<pitch*.22));
    if(!regular)continue;
    const score=runs.length+typicalWidth/pitch;
    if(!best||score>best.score)best={row,runs,score};
  }
  return best;
}
export function measureTimeline(data,w,h,layout){
  if(!layout)return null;
  const {row,runs}=layout;
  const fractions=[];
  for(const run of runs){
    // Ignore anti-aliased ends. Choose the row with the strongest neutral bar.
    let white=0,valid=0;const trim=Math.max(1,Math.floor(run.width*.035));
    for(let x=run.left+trim;x<run.right-trim;x++){
      let brightest=0,neutral=false;
      for(let yy=Math.max(0,row-1);yy<=Math.min(h-1,row+1);yy++){
        const i=(yy*w+x)*4,r=data[i],g=data[i+1],b=data[i+2];
        if(Math.max(r,g,b)-Math.min(r,g,b)<25&&Math.max(r,g,b)>55){
          neutral=true;brightest=Math.max(brightest,Math.min(r,g,b));
        }
      }
      if(neutral)valid++;
      if(brightest>224)white++;
    }
    const width=run.width-2*trim;
    if(valid/width<.65)return null;
    fractions.push(white/width);
  }
  let index=fractions.findIndex(f=>f<.91);
  if(index===-1)return {index:fractions.length-1,fraction:1,total:fractions.length,done:true};
  if(fractions.slice(index+1).some(f=>f>.16))return null;
  return {index,fraction:fractions[index],total:fractions.length,done:false};
}
export class TimelineReader {
  constructor(){this.layout=null;}
  read(data,w,h){
    const layout=detectTimelineLayout(data,w,h);
    if(layout&&(!this.layout||layout.runs.length===this.layout.runs.length))this.layout=layout;
    return measureTimeline(data,w,h,this.layout);
  }
}
export const MODES=Object.freeze({normal:1,half:.5,twoThirds:2/3});
export class SpeedController {
  constructor(mode){this.target=MODES[mode]||1;this.index=null;this.firstSeen=0;this.crossedSince=null;this.attempted=new Set();}
  observe(p,ts,blocked){
    if(this.target>=1||!p||p.done)return false;
    if(this.index!==p.index){
      this.index=p.index;this.firstSeen=ts;this.crossedSince=null;
    }
    if(blocked||this.attempted.has(p.index)||p.fraction<this.target){this.crossedSince=null;return false;}
    this.crossedSince??=ts;
    // Require at least two observations, to avoid single bright-frame errors.
    if(ts-this.crossedSince<300||ts-this.firstSeen<850)return false;
    this.attempted.add(p.index);
    return true;
  }
}
