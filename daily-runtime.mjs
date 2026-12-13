import {teach,recordAnswer,completeSession} from './engine.mjs';
import {challengeResult,challengeScore,saveChallengeAnswer,finishChallenge} from './challenge.mjs';
import {saveDailyAnswer,advanceDaily,reviewItems,reviewKey} from './daily.mjs';

export function restoreGuidedSession(route) {
 const q=route.questions[Math.min(route.cursor,route.questions.length-1)],feedback=route.answers.find(a=>a.id===q.id)||null;
 const helped=!!feedback?.helped||route.helpedIds?.includes(q.id);
 return {daily:true,route,id:route.id,level:route.level,questions:route.questions,answers:route.answers,qIndex:route.cursor,a:q.a,b:q.b,groups:route.built?q.a:0,stage:route.complete?'finish':route.mode==='learn'?(route.built?'think':'build'):'practice',answer:feedback?String(feedback.answer):'',helped,feedback:route.mode==='learn'?null:feedback,earned:route.earned||0,completed:route.complete,sceneComplete:false,explainer:helped||feedback&&!feedback.correct||route.built?{step:0,playing:false}:null,...(route.mode==='challenge'&&route.complete?{result:challengeScore(route)}:{})};
}
export function buildGuidedFact(p,s,now=new Date()) {
 const r=s.route,q=r.questions[r.cursor];if(r.mode!=='learn'||r.complete||r.built)return false;
 if(s.groups!==q.a){s.buildError=true;return false;}
 const before=p.coins;teach(p,q.a,q.b,now);r.earned=(r.earned||0)+p.coins-before;r.built=true;s.earned=r.earned;s.stage='think';return true;
}
export function answerGuided(p,s,value,elapsedMs,now=new Date()) {
 const r=s.route,q=r.questions[r.cursor];
 if(!q||r.complete||r.mode==='learn')throw Error('No guided question to answer');
 const old=r.answers.find(a=>a.id===q.id);if(old)return old;
 const result=challengeResult(q,value,s.helped,elapsedMs,now),saved=saveDailyAnswer(p,r.id,result);
 if(['product','factor','divide','repair'].includes(q.type)){
  const kind=q.context==='groups'?'story':['factor','divide'].includes(q.type)?'missing':'recall';
  const event=recordAnswer(p,{id:q.id,a:q.a,b:q.b,kind},String(value),s.helped,elapsedMs,now);
  const record=p.events.find(e=>e.id===q.id);Object.assign(record,{timingVersion:2,guideRoute:r.id,guideType:q.context==='groups'?'plainStory':q.type==='repair'?'product':q.type});
  if(r.mode==='challenge')record.challengeRound=r.id;
  r.earned=(r.earned||0)+(event.reward||0);
 }
 s.answers=r.answers;s.feedback=saved;s.earned=r.earned||0;
 if(r.mode==='challenge')saveChallengeAnswer(p,{id:r.id,level:r.level,answers:r.answers},now);
 if(r.mode==='practice'&&!q.returning&&!q.retry&&reviewItems(p,now).some(x=>x.ready&&reviewKey(x.question)===reviewKey(q))){
  const future=r.questions.slice(r.cursor+3).some(next=>reviewKey(next)===reviewKey(q));
  const spaces=Math.max(0,r.cursor+3-r.questions.length);
  if(!future&&r.questions.length+spaces+1<=11){
   const warmups=[{a:4,b:1},{a:5,b:10},{a:2,b:2}].filter(f=>f.a!==q.a||f.b!==q.b);
   for(let i=0;i<spaces;i++){
    const recent=r.questions.slice(-2).map(f=>Math.min(f.a,f.b)+'x'+Math.max(f.a,f.b));
    const filler=warmups.find(f=>!recent.includes(Math.min(f.a,f.b)+'x'+Math.max(f.a,f.b)))||{a:3,b:2};
    r.questions.push({...filler,type:'product',reason:'warmup',id:r.id+':'+r.questions.length});
   }
   r.questions.push({...q,id:r.id+':'+r.questions.length,returning:true,retry:true});
  }
 }
 return saved;
}
export function skipGuidedPlacement(p,s,elapsedMs,now=new Date()){
 if(s.route.mode!=='placement')throw Error('Only the starting check can be skipped');
 return saveDailyAnswer(p,s.route.id,{answer:null,skipped:true,helped:true,elapsedMs,at:now.toISOString()});
}
export function nextGuidedQuestion(p,s,now=new Date()) {
 const r=s.route;if(!advanceDaily(p,r.id,now))return s;
 if(r.complete){
  let reward=0;
  if(r.mode==='challenge')reward=finishChallenge(p,{id:r.id,level:r.level,answers:r.answers},now).reward;
  else if(r.mode==='practice')reward=completeSession(p,r.questions[0].a,r.questions[0].b,now,{id:r.id,mode:'review',correct:r.answers.filter(a=>a.correct).length,total:r.questions.length});
  r.earned=(r.earned||0)+reward;
 }
 return restoreGuidedSession(r);
}
