import {challengeExpected, questionHistory, median} from './challenge.mjs';

export const LEARNING_ORDER = [2,10,5,4,8,3,6,9,7];
const MODES = ['placement','review','learn','practice','challenge'];
const TYPES = ['product','factor','divide','story','repair','sum','difference'];
const PLACEMENT_PROBES = [
  {a:4,b:1},{a:5,b:10},{a:2,b:2},{a:2,b:5},{a:3,b:2},{a:5,b:4},
  {a:4,b:6},{a:8,b:7},{a:6,b:8},{a:9,b:7},{a:7,b:6}
];
const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const dateOK = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const nextDay = s => { const d=new Date(s+'T12:00:00'); d.setDate(d.getDate()+1); return dateKey(d); };
const basic = q => ['product','factor','divide','plainStory'].includes(q.type);
const warmupFact = q => q.b===1||q.a===10||q.b===10;
export const familyKey = q => [Math.min(q.a,q.b),Math.max(q.a,q.b)].join('x');
export const reviewKey = q => JSON.stringify([q.type,q.a,q.b,q.c??null,q.d??null,q.extra??null,q.claim??null,q.context||'']);
const asQuestion = q => ({type:q.type==='plainStory'?'product':q.type,a:q.a,b:q.b,...Object.fromEntries(['c','d','extra','claim','context','theme'].filter(k=>q[k]!==undefined).map(k=>[k,q[k]])),...(q.type==='plainStory'?{context:'groups'}:{})});
const good = q => q.correct && !q.helped;
const fullHistory = p => questionHistory(p).filter(q=>TYPES.includes(q.type)||q.type==='plainStory');

// Timing is a review heuristic, not a diagnosis or a child-visible deadline.
export function reviewThreshold(p,type='product') {
  const floor = ['story','sum','difference','plainStory'].includes(type)?35000:['factor','divide'].includes(type)?18000:12000;
  const samples=fullHistory(p).filter(q=>q.type===type&&good(q)&&q.timingVersion===2&&q.elapsedMs>=1000&&q.elapsedMs<=120000).slice(0,30).map(q=>q.elapsedMs);
  return Math.max(floor,(samples.length>=5?median(samples):floor/2)*2);
}
export function reviewItems(p,now=new Date()) {
  const history=fullHistory(p), groups=new Map(), thresholds=new Map(), today=dateKey(now);
  for(const q of history){const k=reviewKey(asQuestion(q)); if(!groups.has(k))groups.set(k,[]);groups.get(k).push(q);}
  const out=[];
  for(const entries of groups.values()) {
    const type=entries[0].type;
    if(!thresholds.has(type))thresholds.set(type,reviewThreshold(p,type));
    const threshold=thresholds.get(type), slow=q=>good(q)&&q.timingVersion===2&&q.elapsedMs>threshold;
    const problem=entries.find(q=>!q.correct||q.helped||slow(q));
    if(!problem)continue;
    const problemDay=problem.day||String(problem.at).slice(0,10), after=entries.filter(q=>String(q.at)>String(problem.at)&&good(q)&&!slow(q));
    if(after.some(q=>(q.day||String(q.at).slice(0,10))>problemDay))continue;
    const returning=after.length>0, due=returning?nextDay(problemDay):problemDay;
    const reason=returning?'return':problem.skipped?'notyet':!problem.correct?'error':problem.helped?'help':'time';
    out.push({question:asQuestion(problem),reason,due,ready:due<=today,elapsedMs:problem.elapsedMs,thresholdMs:threshold,attempts:entries.length,fromPlacement:entries.every(q=>q.guideMode==='placement'),priority:reason==='error'?4:['help','notyet'].includes(reason)?3:reason==='time'?2:1});
  }
  return out.sort((a,b)=>Number(b.ready)-Number(a.ready)||b.priority-a.priority||LEARNING_ORDER.indexOf(a.question.a)-LEARNING_ORDER.indexOf(b.question.a)||a.due.localeCompare(b.due));
}
export function knownFacts(p) {
  const latest=new Map();
  for(const q of fullHistory(p))if(basic(q)&&!latest.has(familyKey(q)))latest.set(familyKey(q),q);
  return [...latest.values()].filter(good).map(q=>({a:q.a,b:q.b}));
}
const guide = p => p.guide||{version:1,placedAt:null,routes:[]};
const todayRoutes = (p,now) => guide(p).routes.filter(r=>r.complete&&r.completedDay===dateKey(now));
function availableReviews(p,now,known=knownFacts(p)) {
  const ready=reviewItems(p,now).filter(item=>item.ready);
  if(known.filter(q=>!warmupFact(q)).length>=4)return ready;
  // Placement probes form a starting estimate. Delay harder misses until other facts are established.
  const placement=ready.filter(({fromPlacement,question:q})=>fromPlacement&&Math.max(q.a,q.b)<=5);
  placement.sort((a,b)=>a.question.a*a.question.b-b.question.a*b.question.b);
  return [...ready.filter(item=>!item.fromPlacement),...placement];
}
function morningQuestions(p,now) {
  const today=dateKey(now),items=availableReviews(p,now).filter(x=>x.due<today||x.reason==='return').map(x=>({...x.question,reason:x.reason}));
  items.push(...Object.values(p.facts||{}).filter(f=>f.successDays?.length&&f.due<=today).map(f=>({type:'product',a:f.a,b:f.b,reason:'return'})));
  const seen=new Set();return items.filter(q=>{const k=reviewKey(q);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,4);
}
export function practiceReady(p,now=new Date()) {
  const route=[...guide(p).routes].reverse().find(r=>r.mode==='practice'&&r.complete);
  if(!route||!route.completedDay)return false;
  const expires=new Date(route.completedDay+'T12:00:00');expires.setDate(expires.getDate()+7);
  if(dateKey(now)>dateKey(expires))return false;
  return route.answers.filter(good).length>=Math.ceil(route.questions.length*.75)&&new Set(route.answers.filter(good).map(familyKey)).size>=4&&knownFacts(p).length>=4;
}
export function dailyPlan(p,now=new Date()) {
  const g=guide(p), active=g.routes.find(r=>!r.complete);
  if(active)return {mode:active.mode,route:active,resume:true};
  if(!g.placedAt)return {mode:'placement'};
  const today=todayRoutes(p,now),date=dateKey(now);
  if(!today.some(r=>r.mode==='review'||(r.day===date&&['learn','practice'].includes(r.mode)))&&morningQuestions(p,now).length)return {mode:'review'};
  if(!today.some(r=>r.mode==='learn'))return {mode:'learn'};
  if(!today.some(r=>r.mode==='practice'))return {mode:'practice'};
  if(practiceReady(p,now)&&!today.some(r=>r.mode==='challenge'))return {mode:'challenge'};
  return {mode:'done',challengeReady:practiceReady(p,now)};
}
export function missionReady(p,now=new Date()) {
  return practiceReady(p,now)&&dailyPlan(p,now).mode!=='review';
}
export function focusFacts(p,now=new Date()) {
  const targets=[], seen=new Set(), add=q=>{if(!seen.has(familyKey(q))){seen.add(familyKey(q));targets.push({a:q.a,b:q.b});}};
  const known=knownFacts(p), knownKeys=new Set(known.map(familyKey));
  for(const item of availableReviews(p,now,known)){add(item.question);if(targets.length===2)return targets;}
  const strong=known.filter(q=>!warmupFact(q)).length>=8;
  const order=strong?[6,7,8,9,3,4,5,2,10]:targets.length?[targets[0].a,...LEARNING_ORDER]:LEARNING_ORDER;
  for(const a of order)for(const b of (strong?[7,8,6,9,4,3,2,5,10,1]:[2,5,3,4,6,7,8,9,10,1])){
    const q={a,b};if(!knownKeys.has(familyKey(q)))add(q);if(targets.length===2)return targets;
  }
  const existing=Object.values(p.facts||{}).filter(f=>f.due<=dateKey(now)&&f.successDays?.length);
  for(const f of existing){add(f);if(targets.length===2)return targets;}
  for(const q of known){add(q);if(targets.length===2)break;}
  return targets;
}
function practiceQuestions(p,now) {
  const g=guide(p),learn=[...g.routes].reverse().find(r=>r.mode==='learn'&&r.complete&&r.completedDay===dateKey(now));
  const targets=learn?.questions||focusFacts(p,now).map(q=>({...q,type:'product'}));
  const reviews=availableReviews(p,now).slice(0,2).map(x=>({...x.question,reason:x.reason}));
  const first=reviews[0]||{...targets[0],type:'product'}, second=reviews.find(q=>familyKey(q)!==familyKey(first))||{...(targets.find(q=>familyKey(q)!==familyKey(first))||targets[1]||{a:2,b:5}),type:'product'};
  const dayNumber=Math.floor(now.getTime()/86400000);
  const targetKeys=[familyKey(first),familyKey(second)];
  const ones=[4,2,3,6].map((_,i)=>({a:[4,2,3,6][(i+dayNumber)%4],b:1}));
  const easy1={...ones.find(q=>!targetKeys.includes(familyKey(q))),type:'product',reason:'warmup'};
  const easy2={...[{a:5,b:10},{a:2,b:10},{a:3,b:10},{a:10,b:10}].find(q=>!targetKeys.includes(familyKey(q))),type:'product',reason:'warmup'};
  const excluded=[...targetKeys,familyKey(easy1),familyKey(easy2)];
  const pool=[...knownFacts(p),{a:2,b:2},{a:3,b:2},{a:4,b:2}].filter(q=>!excluded.includes(familyKey(q)));
  const filler=(i)=>({...pool[i%pool.length],type:'product'});
  return [first,easy1,second,filler(0),easy2,{...first,returning:true},filler(1),{...second,returning:true}];
}
export function guidedChallenge(p,level=7,theme='sky',now=new Date()) {
  const pool=knownFacts(p);if(pool.length<4||!practiceReady(p,now))throw Error('Practise your learned facts first');
  const offset=(guide(p).routes.length+Math.floor(now.getTime()/86400000))%pool.length;
  const types=level===5?['product','factor','product','groups','divide','product','repair','groups','product','factor']:['product','factor','groups','divide','repair','product','story','groups','sum','difference'];
  const questions=types.map((type,i)=>{
    const f=pool[(offset+i)%pool.length],q={...f,type:type==='groups'?'product':type,theme};
    if(type==='groups')q.context='groups';
    if(type==='repair')q.claim=q.a*q.b+q.a;
    if(type==='story')q.extra=Math.max(1,Math.min(q.a*q.b-1,level===9?9:3));
    if(type==='sum'||type==='difference'){
      const other=pool[(offset+i+1)%pool.length];q.c=other.a;q.d=other.b;
      if(type==='difference'&&q.a*q.b<q.c*q.d)[q.a,q.b,q.c,q.d]=[q.c,q.d,q.a,q.b];
    }
    challengeExpected(q);return q;
  });
  // Confidence facts remain frequent even at a higher reasoning level.
  questions[2]={type:'product',a:4,b:1,theme,reason:'warmup'};
  questions[7]={type:'product',a:5,b:10,theme,reason:'warmup'};
  return {level,questions};
}
export function startDailyRoute(p,{now=new Date(),id,theme='rescue',mode=null,level=7}={}) {
  if(typeof id!=='string'||!id||id.length>100)throw Error('A route ID is required');
  p.guide??={version:1,placedAt:null,routes:[]};
  const plan=dailyPlan(p,now);if(plan.route)return plan.route;
  const selected=mode==='challenge'&&plan.mode==='review'?'review':mode||plan.mode;if(!MODES.includes(selected))return null;
  if(selected==='challenge'&&!practiceReady(p,now))throw Error('Practice comes before this challenge');
  let questions;
  if(selected==='placement')questions=PLACEMENT_PROBES.map(q=>({...q,type:'product'}));
  else if(selected==='review'){
    questions=morningQuestions(p,now);
    const returningFamilies=new Set(questions.map(familyKey));
    for(const [b,choices] of [[1,[4,2,3,6,5]],[10,[5,2,3,10,4]]]){
      const a=choices.find(candidate=>!returningFamilies.has(familyKey({a:candidate,b})));
      questions.push({type:'product',a,b,reason:'warmup'});
    }
  }
  else if(selected==='learn')questions=focusFacts(p,now).map(q=>({...q,type:'product'}));
  else if(selected==='practice')questions=practiceQuestions(p,now);
  else questions=guidedChallenge(p,level,theme,now).questions;
  const route={id,day:dateKey(now),mode:selected,level,theme,cursor:0,built:false,complete:false,helpedIds:[],elapsedMs:0,questions:questions.map((q,i)=>({...q,id:id+':'+i})),answers:[]};
  p.guide.routes.push(route);p.guide.routes=p.guide.routes.slice(-180);return route;
}
export function saveDailyAnswer(p,routeId,result) {
  const r=p.guide?.routes.find(r=>r.id===routeId),q=r?.questions[r.cursor];
  if(!r||r.complete||r.mode==='learn'||!q)throw Error('No active question');
  const old=r.answers.find(x=>x.id===q.id);if(old)return old;
  const skipped=r.mode==='placement'&&result.skipped===true&&result.answer===null;
  if(!skipped&&(!Number.isInteger(result.answer)||result.answer<0||result.answer>999))throw Error('Invalid answer');
  const expected=challengeExpected(q),record={...asQuestion(q),id:q.id,answer:result.answer,expected,correct:!skipped&&result.answer===expected,helped:skipped||!!result.helped,independent:!skipped&&!result.helped,...(skipped?{skipped:true}:{}),elapsedMs:Math.max(0,Math.min(3600000,+result.elapsedMs||0)),at:result.at,timingVersion:2};
  if(Number.isNaN(Date.parse(record.at)))throw Error('Invalid time');r.answers.push(record);return record;
}
export function advanceDaily(p,routeId,now=new Date()) {
  const r=p.guide?.routes.find(r=>r.id===routeId);if(!r||r.complete)return false;
  if(r.mode==='learn'?!r.built:!r.answers.some(a=>a.id===r.questions[r.cursor]?.id))return false;
  r.cursor++;r.built=false;r.elapsedMs=0;
  if(r.cursor>=r.questions.length){r.complete=true;r.completedDay=dateKey(now);if(r.mode==='placement')p.guide.placedAt=now.toISOString();}
  return true;
}
export function cleanGuide(input) {
  if(!input||input.version!==1||!Array.isArray(input.routes)||input.routes.length>180)throw Error('Invalid daily guide');
  if(input.placedAt!==null&&(typeof input.placedAt!=='string'||Number.isNaN(Date.parse(input.placedAt))))throw Error('Invalid placement date');
  const ids=new Set();
  return {version:1,placedAt:input.placedAt,routes:input.routes.map(r=>{
    if(typeof r.id!=='string'||r.id.length>100||ids.has(r.id)||!MODES.includes(r.mode)||!dateOK(r.day)||![5,7,9].includes(r.level)||!['sky','rescue','space','bridge'].includes(r.theme)||!Array.isArray(r.questions)||r.questions.length<1||r.questions.length>11||!Array.isArray(r.answers)||r.answers.length>r.questions.length||!Number.isInteger(r.cursor)||r.cursor<0||r.cursor>r.questions.length)throw Error('Invalid daily route');
    ids.add(r.id);
    const questions=r.questions.map((q,i)=>{challengeExpected(q);if(q.id!==r.id+':'+i)throw Error('Invalid guided question');return {...asQuestion(q),id:q.id,...(q.returning?{returning:true}:{}),...(q.retry?{retry:true}:{}),...(['error','help','time','warmup','return','notyet'].includes(q.reason)?{reason:q.reason}:{})};});
    const answerIds=new Set(), answers=r.answers.map(a=>{
      const skipped=r.mode==='placement'&&a.skipped===true&&a.answer===null;
      const q=questions.find(q=>q.id===a.id);if(!q||answerIds.has(a.id)||!skipped&&(!Number.isInteger(a.answer)||a.answer<0||a.answer>999)||typeof a.helped!=='boolean'||!Number.isFinite(a.elapsedMs)||a.elapsedMs<0||a.elapsedMs>3600000||typeof a.at!=='string'||Number.isNaN(Date.parse(a.at)))throw Error('Invalid guided answer');
      answerIds.add(a.id);const expected=challengeExpected(q);return {...asQuestion(q),id:a.id,answer:a.answer,expected,correct:!skipped&&a.answer===expected,helped:skipped||a.helped,independent:!skipped&&!a.helped,...(skipped?{skipped:true}:{}),elapsedMs:a.elapsedMs,at:a.at,timingVersion:a.timingVersion===2?2:1};
    });
    if(r.complete&&(!dateOK(r.completedDay)||r.cursor!==questions.length||r.mode!=='learn'&&answers.length!==questions.length))throw Error('Incomplete guided route');
    return {id:r.id,day:r.day,mode:r.mode,level:r.level,theme:r.theme,cursor:r.cursor,built:!!r.built,complete:!!r.complete,helpedIds:Array.isArray(r.helpedIds)?[...new Set(r.helpedIds.filter(id=>questions.some(q=>q.id===id)))]:[],elapsedMs:Number.isFinite(r.elapsedMs)&&r.elapsedMs>=0&&r.elapsedMs<=3600000?r.elapsedMs:0,earned:Number.isInteger(r.earned)&&r.earned>=0&&r.earned<=1000?r.earned:0,...(r.complete?{completedDay:r.completedDay}:{}),questions,answers};
  })};
}
export function guideSummary(p,now=new Date()) {
  return {plan:dailyPlan(p,now),known:knownFacts(p).length,review:reviewItems(p,now),routes:guide(p).routes.filter(r=>r.complete).length,practiceReady:practiceReady(p,now)};
}
