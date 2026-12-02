import assert from 'node:assert/strict';
import { detectTimelineLayout, measureTimeline, SpeedController } from './timeline.mjs';
function fixture(n,index,fraction,w=540,h=24){
  const data=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++){data[i*4]=140;data[i*4+1]=80;data[i*4+2]=220;data[i*4+3]=255;}
  const pitch=(w-22)/n;
  for(let k=0;k<n;k++){
    let left=Math.round(11+k*pitch),right=Math.round(11+(k+1)*pitch-4);
    for(let y=10;y<=12;y++)for(let x=left;x<right;x++){
      const v=k<index||k===index&&(x-left)/(right-left)<fraction?255:128;
      let i=(y*w+x)*4;data[i]=data[i+1]=data[i+2]=v;
    }
  }
  return data;
}
for(const n of [12,19,23]){
  const data=fixture(n,3,.50),layout=detectTimelineLayout(data,540,24);
  assert(layout);assert.equal(layout.runs.length,n);
  const measured=measureTimeline(data,540,24,layout);
  assert.equal(measured.index,3);assert(Math.abs(measured.fraction-.5)<.08);
}
const half=new SpeedController('half');
assert.equal(half.observe({index:0,fraction:.4},0,false),false);
assert.equal(half.observe({index:0,fraction:.5},900,false),false);
assert.equal(half.observe({index:0,fraction:.6},1300,false),true);
assert.equal(half.observe({index:0,fraction:.7},1800,false),false);
assert.equal(half.observe({index:1,fraction:.65},2000,true),false);
assert.equal(half.observe({index:1,fraction:.8},3200,true),false);
const third=new SpeedController('twoThirds');
assert.equal(third.observe({index:0,fraction:.6},0,false),false);
assert.equal(third.observe({index:0,fraction:.65},950,false),false);
assert.equal(third.observe({index:0,fraction:.68},1400,false),false);
assert.equal(third.observe({index:0,fraction:.75},1800,false),true);
const normal=new SpeedController('normal');
assert.equal(normal.observe({index:0,fraction:1},3000,false),false);
console.log('Timeline and speed modes passed.');
