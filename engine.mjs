export const TABLES=[2,3],VERSION=1;
export const ITEMS=[{id:"camp",cost:0},{id:"garden",cost:12},{id:"cabin",cost:24},{id:"windmill",cost:36}];
export function dayKey(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
export function dayGap(a,b){const n=s=>Date.UTC(...s.split("-").map((v,i)=>+v-(i===1?1:0)));return Math.round((n(b)-n(a))/86400000);}
export function normalizeNumber(v){const s=String(v).trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776);return /^\d{1,3}$/.test(s)?+s:null;}
const profile=(id,name,avatar)=>({id,name,avatar,coins:0,inventory:["camp"],decoration:"camp",facts:{},events:[],ledger:{},sessions:0,concept:{2:false,3:false},moods:[]});
export function freshState(now=new Date()){return {version:1,createdAt:now.toISOString(),active:"p1",language:"en",sound:true,pin:null,profiles:[profile("p1","Explorer 1","🦊"),profile("p2","Explorer 2","🐼")]};}
export const factKey=(a,b)=>a+"x"+b;
export const getFact=(p,a,b)=>p.facts[factKey(a,b)];
export function touchFact(p,a,b,now=new Date()){if(!TABLES.includes(a)||!Number.isInteger(b)||b<1||b>10)throw Error("Invalid fact");const key=factKey(a,b);return p.facts[key]??=({a,b,taught:dayKey(now),successDays:[],lastSeen:null,lastRecallCorrect:null,due:dayKey(now),applied:false});}
function award(p,key,amount){if(p.ledger[key])return 0;p.ledger[key]=true;p.coins+=amount;return amount;}
export function teach(p,a,b,now=new Date()){const f=touchFact(p,a,b,now);award(p,"lesson:"+factKey(a,b),5);return f;}
export function factStatus(p,a,b){const f=getFact(p,a,b);if(!f)return "new";if(f.lastRecallCorrect===false)return "review";if(f.successDays.length>=3&&f.successDays.some(d=>dayGap(f.taught,d)>=7))return "retained";return f.successDays.length?"independent":"learning";}
export function tableSummary(p,a){const s=Array.from({length:10},(_,i)=>factStatus(p,a,i+1));const applied=Object.values(p.facts).some(f=>f.a===a&&f.applied);return {covered:s.filter(x=>x!=="new").length,independent:s.filter(x=>["independent","retained"].includes(x)).length,retained:s.filter(x=>x==="retained").length,applied,concept:!!p.concept[a],mastered:s.every(x=>x==="retained")&&applied&&!!p.concept[a]};}
export function chooseFact(p,a,now=new Date()){const today=dayKey(now),fs=Object.values(p.facts).filter(f=>f.a===a).sort((x,y)=>x.due.localeCompare(y.due));const due=fs.find(f=>f.lastRecallCorrect===false)||fs.find(f=>f.successDays.length&&f.due<=today);return due?.b??[4,2,5,3,6,10,7,8,9,1].find(b=>!getFact(p,a,b))??fs[0]?.b??4;}
export function recordAnswer(p,q,raw,helped=false,elapsedMs=0,now=new Date()){
 if(typeof q.id!=="string"||!["recall","story","missing"].includes(q.kind))throw Error("Invalid question");
 const old=p.events.find(e=>e.id===q.id);if(old)return {...old,duplicate:true,reward:0};
 const answer=normalizeNumber(raw);if(answer===null)throw Error("Enter a whole number");
 const f=touchFact(p,q.a,q.b,now),expected=q.kind==="missing"?q.b:q.a*q.b;
 const e={id:q.id,a:q.a,b:q.b,kind:q.kind,answer,expected,correct:answer===expected,independent:!helped,day:dayKey(now),at:now.toISOString(),elapsedMs:Math.max(0,Math.min(600000,+elapsedMs||0))};p.events.push(e);f.lastSeen=e.day;let reward=0;
 if(q.kind==="recall"){f.lastRecallCorrect=e.correct&&!helped;if(f.lastRecallCorrect){if(!f.successDays.includes(e.day))f.successDays.push(e.day);const d=new Date(now);d.setDate(d.getDate()+[1,3,7,14,30][Math.min(f.successDays.length-1,4)]);f.due=dayKey(d);reward+=award(p,"recall:"+factKey(q.a,q.b)+":"+e.day,3);}else f.due=e.day;}
 if(q.kind==="story"&&e.correct&&!helped){f.applied=true;reward+=award(p,"apply:"+factKey(q.a,q.b),4);}
 return {...e,reward,duplicate:false};
}
export function completeSession(p,a,b,now=new Date()){p.sessions++;return award(p,"session:"+a+":"+dayKey(now),4);}
export function purchase(p,id){const it=ITEMS.find(x=>x.id===id);if(!it)throw Error("Unknown item");if(!p.inventory.includes(id)){if(p.coins<it.cost)return false;p.coins-=it.cost;p.inventory.push(id);}p.decoration=id;return true;}
export function stats(p){const e=p.events.filter(e=>e.independent);return {attempts:e.length,correct:e.filter(e=>e.correct).length,accuracy:e.length?Math.round(100*e.filter(e=>e.correct).length/e.length):null,helped:p.events.filter(e=>!e.independent).length,practiceMinutes:Math.round(p.events.reduce((s,e)=>s+e.elapsedMs,0)/6000)/10};}
const validDay=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s));
export function validateState(data){
 if(!data||data.version!==1||!Array.isArray(data.profiles)||data.profiles.length!==2||!["en","ar"].includes(data.language)||!["p1","p2"].includes(data.active))throw Error("Unsupported backup");
 const out=freshState();out.createdAt=typeof data.createdAt==="string"?data.createdAt:out.createdAt;out.language=data.language;out.active=data.active;out.sound=!!data.sound;
 if(data.pin!=null){if(typeof data.pin.salt!=="string"||!/^[a-f0-9]{64}$/.test(data.pin.hash))throw Error("Invalid parent settings");out.pin={salt:data.pin.salt.slice(0,100),hash:data.pin.hash};}
 data.profiles.forEach((p,i)=>{const d=out.profiles[i];if(p.id!==d.id||typeof p.name!=="string"||p.name.length>24||!["🦊","🐼","🐯","🐸","🐱","🤖"].includes(p.avatar)||!Number.isInteger(p.coins)||p.coins<0||p.coins>1000000||!Array.isArray(p.inventory)||!p.inventory.includes("camp")||p.inventory.some(id=>!ITEMS.some(x=>x.id===id))||!p.inventory.includes(p.decoration)||!Array.isArray(p.events)||p.events.length>20000||!p.facts||typeof p.facts!=="object")throw Error("Invalid learner record");
 Object.assign(d,{name:p.name,avatar:p.avatar,coins:p.coins,inventory:[...new Set(p.inventory)],decoration:p.decoration,sessions:Number.isInteger(p.sessions)&&p.sessions>=0?p.sessions:0});
 for(const [k,f]of Object.entries(p.facts)){if(!TABLES.includes(f.a)||!Number.isInteger(f.b)||f.b<1||f.b>10||k!==factKey(f.a,f.b)||!validDay(f.taught)||!validDay(f.due)||!Array.isArray(f.successDays)||f.successDays.length>5000||f.successDays.some(x=>!validDay(x))||![null,true,false].includes(f.lastRecallCorrect))throw Error("Invalid fact record");d.facts[k]={a:f.a,b:f.b,taught:f.taught,due:f.due,successDays:[...new Set(f.successDays)],lastSeen:validDay(f.lastSeen)?f.lastSeen:null,lastRecallCorrect:f.lastRecallCorrect,applied:!!f.applied};}
 const ids=new Set();for(const e of p.events){if(typeof e.id!=="string"||e.id.length>120||ids.has(e.id)||!TABLES.includes(e.a)||!Number.isInteger(e.b)||e.b<1||e.b>10||!["recall","story","missing"].includes(e.kind)||!validDay(e.day)||!Number.isInteger(e.answer)||e.expected!==(e.kind==="missing"?e.b:e.a*e.b)||e.correct!==(e.answer===e.expected)||typeof e.independent!=="boolean"||typeof e.elapsedMs!=="number"||e.elapsedMs<0||e.elapsedMs>600000)throw Error("Invalid practice record");ids.add(e.id);d.events.push({id:e.id,a:e.a,b:e.b,kind:e.kind,answer:e.answer,expected:e.expected,correct:e.correct,independent:e.independent,day:e.day,at:String(e.at).slice(0,30),elapsedMs:e.elapsedMs});}
 if(p.ledger&&typeof p.ledger==="object")for(const [k,v]of Object.entries(p.ledger))if(k.length<140&&v===true&&!["__proto__","constructor","prototype"].includes(k))d.ledger[k]=true;
 for(const a of TABLES)d.concept[a]=p.concept?.[a]===true;d.moods=Array.isArray(p.moods)?p.moods.filter(m=>validDay(m.day)&&["easy","okay","hard"].includes(m.value)).slice(-1000):[];
 });return out;
}
