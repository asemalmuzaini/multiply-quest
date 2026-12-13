import {validateChallenge,questionHistory} from "./challenge.mjs";
import {cleanWorld} from "./world.mjs";
import {cleanGuide} from "./daily.mjs";
export const TABLES=[2,3,4,5,6,7,8,9,10],ORDER=[2,10,5,4,8,3,6,9,7],VERSION=1;
export const ITEMS=[{id:"camp",cost:0},{id:"garden",cost:12},{id:"cabin",cost:24},{id:"windmill",cost:36},{id:"bridge",cost:48,requires:10},{id:"treehouse",cost:65,requires:5},{id:"workshop",cost:80,requires:4},{id:"lighthouse",cost:95,requires:8},{id:"library",cost:110,requires:6},{id:"observatory",cost:130,requires:9},{id:"rocket",cost:150,requires:7}];
export function dayKey(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
export function dayGap(a,b){const n=s=>Date.UTC(...s.split("-").map((v,i)=>+v-(i===1?1:0)));return Math.round((n(b)-n(a))/86400000);}
export function normalizeNumber(v){const s=String(v).trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776);return /^\d{1,3}$/.test(s)?+s:null;}
const profile=(id,name,avatar)=>({id,name,avatar,coins:0,inventory:["camp"],decoration:"camp",facts:{},events:[],ledger:{},sessions:0,concept:Object.fromEntries(TABLES.map(a=>[a,false])),moods:[],missions:[]});
export function freshState(now=new Date()){return {version:1,createdAt:now.toISOString(),active:"p1",language:"en",sound:true,pin:null,profiles:[profile("p1","Abdulaziz","🦊"),profile("p2","Kholoud","🐼")]};}
export const factKey=(a,b)=>a+"x"+b;
export const getFact=(p,a,b)=>p.facts[factKey(a,b)];
export function touchFact(p,a,b,now=new Date()){if(!TABLES.includes(a)||!Number.isInteger(b)||b<1||b>10)throw Error("Invalid fact");const key=factKey(a,b);return p.facts[key]??=({a,b,taught:dayKey(now),successDays:[],lastSeen:null,lastRecallCorrect:null,due:dayKey(now),applied:false});}
function award(p,key,amount){if(p.ledger[key])return 0;p.ledger[key]=true;p.coins+=amount;return amount;}
export function markExplanation(p,q,now=new Date()){for(const[a,b]of [[q.a,q.b],...(q.c?[[q.c,q.d]]:[])]){const f=touchFact(p,a,b,now);f.lastExplained=dayKey(now);}}
export function teach(p,a,b,now=new Date()){const f=touchFact(p,a,b,now);markExplanation(p,{a,b},now);award(p,"lesson:"+factKey(a,b),5);return f;}
export function factStatus(p,a,b){const f=getFact(p,a,b);if(!f)return "new";if(f.lastRecallCorrect===false)return "review";if(f.successDays.length>=3&&f.successDays.some(d=>dayGap(f.taught,d)>=7))return "retained";return f.successDays.length?"independent":"learning";}
export function tableSummary(p,a){const s=Array.from({length:10},(_,i)=>factStatus(p,a,i+1));const applied=Object.values(p.facts).some(f=>f.a===a&&f.applied);return {covered:s.filter(x=>x!=="new").length,independent:s.filter(x=>["independent","retained"].includes(x)).length,retained:s.filter(x=>x==="retained").length,applied,concept:!!p.concept[a],mastered:s.every(x=>x==="retained")&&applied&&!!p.concept[a]};}
function lastIndex(p,a,b){for(let i=p.events.length-1;i>=0;i--)if(p.events[i].a===a&&p.events[i].b===b)return i;return -1;}
export function chooseFact(p,a,now=new Date()){const today=dayKey(now),fs=Object.values(p.facts).filter(f=>f.a===a).sort((x,y)=>x.due.localeCompare(y.due)||lastIndex(p,x.a,x.b)-lastIndex(p,y.a,y.b));const due=fs.find(f=>f.lastRecallCorrect===false)||fs.find(f=>f.successDays.length&&f.due<=today);return due?.b??[4,2,5,3,6,10,7,8,9,1].find(b=>!getFact(p,a,b))??fs.slice().sort((x,y)=>lastIndex(p,x.a,x.b)-lastIndex(p,y.a,y.b))[0]?.b??4;}
export function recordAnswer(p,q,raw,helped=false,elapsedMs=0,now=new Date()){
 if(typeof q.id!=="string"||!["recall","story","missing","model"].includes(q.kind))throw Error("Invalid question");
 const old=p.events.find(e=>e.id===q.id);if(old)return {...old,duplicate:true,reward:0};
 const answer=normalizeNumber(raw);if(answer===null)throw Error("Enter a whole number");
 const f=touchFact(p,q.a,q.b,now),expected=q.kind==="missing"?q.b:q.a*q.b;
 const e={id:q.id,a:q.a,b:q.b,kind:q.kind,answer,expected,correct:answer===expected,independent:!helped&&q.kind!=="model",day:dayKey(now),at:now.toISOString(),elapsedMs:Math.max(0,Math.min(3600000,+elapsedMs||0))};p.events.push(e);f.lastSeen=e.day;let reward=0;
 e.cold=f.lastExplained!==e.day&&p.facts[factKey(q.b,q.a)]?.lastExplained!==e.day;if(!e.correct||helped||q.kind==='model')markExplanation(p,q,now);
 if(q.kind==="recall"){f.lastRecallCorrect=e.correct&&!helped;if(f.lastRecallCorrect){const qualifies=e.cold||f.taught===e.day;if(qualifies&&!f.successDays.includes(e.day))f.successDays.push(e.day);const d=new Date(now);d.setDate(d.getDate()+(qualifies?[1,3,7,14,30][Math.max(0,Math.min(f.successDays.length-1,4))]:1));f.due=dayKey(d);reward+=award(p,"recall:"+factKey(q.a,q.b)+":"+e.day,3);}else f.due=e.day;}
 if(q.kind==="story"&&e.correct&&!helped){f.applied=true;reward+=award(p,"apply:"+factKey(q.a,q.b),4);}
 return {...e,reward,duplicate:false};
}
export function completeSession(p,a,b,now=new Date(),meta=null){if(meta?.id&&p.missions?.some(m=>m.id===meta.id))return 0;p.sessions++;if(meta?.id){p.missions??=[];p.missions.push({id:meta.id,a,day:dayKey(now),mode:meta.mode||"learn",correct:Math.max(0,+meta.correct||0),total:Math.max(0,+meta.total||0)});}return award(p,"session:"+a+":"+dayKey(now),4);}
export function purchase(p,id){const it=ITEMS.find(x=>x.id===id);if(!it)throw Error("Unknown item");if(!p.inventory.includes(id)){if(p.coins<it.cost||!itemUnlocked(p,it))return false;p.coins-=it.cost;p.inventory.push(id);}p.decoration=id;return true;}
export function stats(p){const e=p.events.filter(e=>e.independent);return {attempts:e.length,correct:e.filter(e=>e.correct).length,accuracy:e.length?Math.round(100*e.filter(e=>e.correct).length/e.length):null,helped:p.events.filter(e=>!e.independent).length,practiceMinutes:Math.round(p.events.reduce((s,e)=>s+e.elapsedMs,0)/6000)/10};}
const validDay=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s));
export function validateState(data){
 if(!data||data.version!==1||!Array.isArray(data.profiles)||data.profiles.length!==2||!["en","ar"].includes(data.language)||!["p1","p2"].includes(data.active))throw Error("Unsupported backup");
 const out=freshState();out.createdAt=typeof data.createdAt==="string"?data.createdAt:out.createdAt;out.language=data.language;out.active=data.active;out.sound=!!data.sound;
 if(data.pin!=null){if(typeof data.pin.salt!=="string"||!/^[a-f0-9]{64}$/.test(data.pin.hash))throw Error("Invalid parent settings");out.pin={salt:data.pin.salt.slice(0,100),hash:data.pin.hash};}
 data.profiles.forEach((p,i)=>{const d=out.profiles[i];if(p.id!==d.id||typeof p.name!=="string"||p.name.length>24||!["🦊","🐼","🐯","🐸","🐱","🤖","🦄"].includes(p.avatar)||!Number.isInteger(p.coins)||p.coins<0||p.coins>1000000||!Array.isArray(p.inventory)||!p.inventory.includes("camp")||p.inventory.some(id=>!ITEMS.some(x=>x.id===id))||!p.inventory.includes(p.decoration)||!Array.isArray(p.events)||p.events.length>20000||!p.facts||typeof p.facts!=="object")throw Error("Invalid learner record");
 Object.assign(d,{name:p.name==="Explorer "+(i+1)?d.name:p.name,avatar:p.avatar,coins:p.coins,inventory:[...new Set(p.inventory)],decoration:p.decoration,sessions:Number.isInteger(p.sessions)&&p.sessions>=0?p.sessions:0});
 for(const [k,f]of Object.entries(p.facts)){if(!TABLES.includes(f.a)||!Number.isInteger(f.b)||f.b<1||f.b>10||k!==factKey(f.a,f.b)||!validDay(f.taught)||!validDay(f.due)||!Array.isArray(f.successDays)||f.successDays.length>5000||f.successDays.some(x=>!validDay(x))||![null,true,false].includes(f.lastRecallCorrect))throw Error("Invalid fact record");d.facts[k]={a:f.a,b:f.b,taught:f.taught,due:f.due,successDays:[...new Set(f.successDays)],lastSeen:validDay(f.lastSeen)?f.lastSeen:null,lastRecallCorrect:f.lastRecallCorrect,applied:!!f.applied,...(validDay(f.lastExplained)?{lastExplained:f.lastExplained}:{})};}
 const ids=new Set();for(const e of p.events){if(typeof e.id!=="string"||e.id.length>120||ids.has(e.id)||!TABLES.includes(e.a)||!Number.isInteger(e.b)||e.b<1||e.b>10||!["recall","story","missing","model"].includes(e.kind)||!validDay(e.day)||!Number.isInteger(e.answer)||e.expected!==(e.kind==="missing"?e.b:e.a*e.b)||e.correct!==(e.answer===e.expected)||typeof e.independent!=="boolean"||e.kind==="model"&&e.independent||typeof e.elapsedMs!=="number"||e.elapsedMs<0||!Number.isFinite(e.elapsedMs)||e.elapsedMs>3600000)throw Error("Invalid practice record");ids.add(e.id);d.events.push({id:e.id,a:e.a,b:e.b,kind:e.kind,answer:e.answer,expected:e.expected,correct:e.correct,independent:e.independent,day:e.day,at:String(e.at).slice(0,30),elapsedMs:e.elapsedMs});if(e.timingVersion===2)d.events.at(-1).timingVersion=2;if(typeof e.swap==="boolean")d.events.at(-1).swap=e.swap;if(Number.isInteger(e.variant)&&e.variant>=0&&e.variant<4)d.events.at(-1).variant=e.variant;if(typeof e.challengeRound==="string"&&e.challengeRound.length<=120)d.events.at(-1).challengeRound=e.challengeRound;}
 if(p.ledger&&typeof p.ledger==="object")for(const [k,v]of Object.entries(p.ledger))if(k.length<140&&v===true&&!["__proto__","constructor","prototype"].includes(k))d.ledger[k]=true;
 for(const a of TABLES)d.concept[a]=p.concept?.[a]===true;d.moods=Array.isArray(p.moods)?p.moods.filter(m=>validDay(m.day)&&["easy","okay","hard"].includes(m.value)).slice(-1000):[];
 d.missions=Array.isArray(p.missions)?p.missions.filter(m=>typeof m.id==="string"&&m.id.length<120&&TABLES.includes(m.a)&&validDay(m.day)&&["learn","review","bonus"].includes(m.mode)&&Number.isInteger(m.correct)&&Number.isInteger(m.total)&&m.correct>=0&&m.correct<=m.total&&m.total<=20).slice(-2000).map(m=>({id:m.id,a:m.a,day:m.day,mode:m.mode,correct:m.correct,total:m.total})):[];
 if(p.challenge!==undefined)d.challenge=validateChallenge(p.challenge);if(p.world!==undefined)d.world=cleanWorld(p.world);
 if(p.guide!==undefined){try{d.guide=cleanGuide(p.guide);}catch{/* Rebuild guidance without discarding the learner's records. */}}
 const sourceEvents=new Map(p.events.map(e=>[e.id,e]));for(const event of d.events){const original=sourceEvents.get(event.id);if(typeof original.guideRoute==='string'&&original.guideRoute.length<=100)event.guideRoute=original.guideRoute;if(['product','factor','divide','plainStory'].includes(original.guideType))event.guideType=original.guideType;if(typeof original.cold==='boolean')event.cold=original.cold;}
 });return out;
}
export function tableReady(p,a){const s=tableSummary(p,a);return s.independent>=8&&s.applied;}
export function needsRecallRetry(questions,index){const q=questions[index];return q?.kind==="recall"&&!questions.slice(index+1).some(next=>next.kind==="recall"&&next.a===q.a&&next.b===q.b);}
export function tableUnlocked(p,a){const i=ORDER.indexOf(a);return i===0||Object.values(p.facts).some(f=>f.a===a)||i>0&&tableReady(p,ORDER[i-1]);}
export function itemUnlocked(p,item){return p.inventory.includes(item.id)||!item.requires||tableReady(p,item.requires);}
export function dueFacts(p,now=new Date()){const today=dayKey(now);return Object.values(p.facts).filter(f=>f.lastRecallCorrect===false||f.successDays.length&&f.due<=today);}
function lastTableIndex(p,a){for(let i=p.events.length-1;i>=0;i--)if(p.events[i].a===a)return i;return -1;}
export function journey(p,now=new Date()){
 const total=TABLES.map(a=>tableSummary(p,a)),due=dueFacts(p,now),unlocked=ORDER.filter(a=>tableUnlocked(p,a));
 const oldest=unlocked.slice().sort((a,b)=>lastTableIndex(p,a)-lastTableIndex(p,b))[0];
 const next=due.find(f=>tableUnlocked(p,f.a))?.a??unlocked.find(a=>!tableReady(p,a))??unlocked.find(a=>tableSummary(p,a).independent<10)??oldest;
 const tomorrow=Object.values(p.facts).filter(f=>f.due>dayKey(now)).map(f=>f.due).sort()[0]||null;
 return {introduced:total.reduce((s,t)=>s+t.covered,0),independent:total.reduce((s,t)=>s+t.independent,0),retained:total.reduce((s,t)=>s+t.retained,0),beacons:TABLES.filter(a=>tableReady(p,a)).length,due:due.length,next,tomorrow,doneToday:(p.missions||[]).some(m=>m.day===dayKey(now)),unlocked};
}
export function makeMission(p,a,now=new Date()){
 if(!TABLES.includes(a)||!tableUnlocked(p,a))throw Error("This island is not open yet");
 const focus=chooseFact(p,a,now),status=factStatus(p,a,focus),teaching=status==="new"||status==="review"||status==="learning";
 const pool=[...new Set([...Object.values(p.facts).filter(f=>f.a===a&&f.b!==focus).sort((x,y)=>lastIndex(p,a,x.b)-lastIndex(p,a,y.b)).map(f=>f.b),1,2,5,10,3,6,7,8,9,4])].filter(b=>b!==focus);
 const rotation=(p.missions||[]).length,pick=i=>pool[(i+rotation)%pool.length];
 const other1=pick(0),other2=pick(1),other3=pick(2),variant=rotation%4;
 const questions=[{a,b:focus,kind:"recall"},{a,b:other1,kind:"recall"},{a,b:other2,kind:"model"},{a,b:focus,kind:"recall",swap:true,returning:true},{a,b:other3,kind:"story",variant},{a,b:focus,kind:"missing"}];
 const review=dueFacts(p,now).some(f=>f.a===a&&f.b===focus);
 return {a,b:focus,teaching,mode:teaching?"learn":review?"review":"bonus",questions};
}
export function parentSummary(p,now=new Date()){
 const st=stats(p),recall=p.events.filter(e=>e.kind==="recall"&&e.independent),j=journey(p,now),history=questionHistory(p),last=history[0]?.day||null;
 const days=Array.from({length:7},(_,i)=>{const d=new Date(now);d.setDate(d.getDate()-6+i);const day=dayKey(d),ev=history.filter(e=>e.day===day);return {day,attempts:ev.length,correct:ev.filter(e=>e.independent&&e.correct).length};});
 return {...st,...j,last,helped:history.filter(q=>q.helped).length,practiceMinutes:Math.round(history.reduce((sum,q)=>sum+q.elapsedMs,0)/6000)/10,recallAccuracy:recall.length?Math.round(100*recall.filter(e=>e.correct).length/recall.length):null,days,practiceDays:new Set(history.map(e=>e.day)).size,needsHelp:Object.values(p.facts).filter(f=>f.lastRecallCorrect===false).slice(0,4),mood:p.moods.at(-1)?.value||null};
}
