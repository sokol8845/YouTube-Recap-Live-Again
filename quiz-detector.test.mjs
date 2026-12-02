import { detectQuiz, QuizTracker, sameQuestion } from './quiz-detector.mjs';
import assert from 'node:assert/strict';

function fakeQuiz(w,h,variant) {
  const data=new Uint8ClampedArray(w*h*4).fill(255);
  function rect(x,y,ww,hh,r,g,b) {
    for(let yy=Math.round(y*h);yy<Math.round((y+hh)*h);yy++)
      for(let xx=Math.round(x*w);xx<Math.round((x+ww)*w);xx++){
        let i=(yy*w+xx)*4;data[i]=r;data[i+1]=g;data[i+2]=b;
      }
  }
  rect(0,0,1,1,variant?165:220,variant?173:72,variant?230:60);
  rect(.08,.1,.84,.14,255,255,255);
  rect(.066,.25,.88,.72,255,255,255);
  const x=variant?.137:.13,ys=variant?[.306,.534,.762]:[.298,.519,.741];
  for(const y of ys){
    rect(x-.026,y-.015,.052,.03,0,0,0);
    rect(x-.022,y-.0125,.044,.025,255,255,255);
  }
  const playX=variant?.873:.84,playY=variant?.942:.915;
  rect(playX-.056,playY-.02,.112,.04,0,0,0);
  rect(playX-.008,playY-.006,.016,.012,255,255,255);
  // Distinct question/answer ink patterns without personal text.
  for(let row=0;row<3;row++){
    const xx=variant?.18:.28;
    rect(xx,.125+row*.03,variant?.35:.48,.010,0,0,0);
    rect(variant?.25:.12,ys[row]+.029,variant?.11:.18,.018,0,0,0);
  }
  return data;
}

for (const [w,h] of [[540,960],[450,800],[720,1280]]) {
  const a=detectQuiz(fakeQuiz(w,h,false),w,h);
  const b=detectQuiz(fakeQuiz(w,h,true),w,h);
  assert(a&&b,'both layouts must be detected');
  assert.equal(a.choices.length,3);
  assert.equal(b.choices.length,3);
  assert(Math.abs(a.next.y-.915)<.01);
  assert(Math.abs(b.next.y-.942)<.01);
  assert(!sameQuestion(a.fingerprint,b.fingerprint));
  const tracker=new QuizTracker();
  assert.equal(tracker.observe(a,0),null);
  const first=tracker.observe(a,800);
  assert.equal(first.id,1);assert.equal(first.action,'answer');
  tracker.markAttempt(first.id,'answer',850,true);
  assert.equal(tracker.observe(a,1400).action,'answer','never skip a still blank quiz');
  const marked={...a,choices:a.choices.slice(1)};
  assert.equal(tracker.observe(marked,1500),null);
  assert.equal(tracker.observe(marked,2400).action,'next','only advance after the first checkbox changed');
  assert.equal(tracker.observe(b,4000),null);
  const second=tracker.observe(b,4800);
  assert.equal(second.id,2,'new question within 20 seconds must receive new ID');
  assert.equal(second.action,'answer');
  tracker.markAttempt(second.id,'answer',4850,true);
  assert.equal(tracker.observe(b,6200).action,'answer');
  assert.equal(tracker.observe(a,6500),null);
  assert.equal(tracker.observe(a,7300).action,'answer','third still-blank quiz must be answered');
  assert.equal(detectQuiz(new Uint8ClampedArray(w*h*4).fill(255),w,h),null);
}
console.log('Quiz regression tests passed.');
