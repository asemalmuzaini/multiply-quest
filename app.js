import {dailyPlan,missionReady,startDailyRoute,practiceReady} from './daily.mjs';
import {restoreGuidedSession,buildGuidedFact,answerGuided,nextGuidedQuestion,skipGuidedPlacement} from './daily-runtime.mjs';
import {dt} from './daily-ui.mjs';
import {freshState,validateState,teach,chooseFact,recordAnswer,completeSession,purchase,normalizeNumber,dayKey,makeMission,tableReady,needsRecallRetry,markExplanation} from "./engine.mjs";
import {SELECTABLE_CHALLENGE_LEVELS,challengeLevel,challengeResult,finishChallenge,saveChallengeAnswer,questionClock} from "./challenge.mjs";
import {worldChoice,moveBuilding,buyDecoration,rememberCompanion,cleanWorld} from "./world.mjs";
import {FamilySync} from "./sync.mjs";
import {STRINGS} from "./strings.mjs";import {renderUI} from "./ui.mjs";
const KEY="multiply-quest-progress-v1",app=document.getElementById("app");let state,storageHealthy=true;
let savedProgress=null;
try{savedProgress=localStorage.getItem(KEY);state=savedProgress?validateState(JSON.parse(savedProgress)):freshState();}catch{state=freshState();storageHealthy=false;}
const initialProfiles=state.profiles.map(person=>JSON.stringify(person));
let view=new URL(location.href).searchParams.has("parents")?"family":"home",session=null,modal=null,unlocked=false,offline=false,offlineFailed=false,lastFocus=null;
let cloud,waitingWorker=null,updateRequested=false,challengeSelection=null;
const clock=questionClock(),reviewLimits={};let explainTimer;
const motionAllowed=()=>p().world?.motion!==false&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
const storage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)};
const p=()=>state.profiles.find(p=>p.id===state.active);
const e=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function t(key,vars={}){let s=STRINGS[state.language][key]??STRINGS.en[key]??key;for(const [key,value]of Object.entries(vars))s=s.replaceAll("{"+key+"}",value);return s;}
const n=x=>new Intl.NumberFormat(state.language==="ar"?"ar-SA":"en-US",{useGrouping:false}).format(x);
function refreshProgress(){
 if(!storageHealthy)return true;
 let raw,latest,previous;
 try{
  raw=localStorage.getItem(KEY);
  if(raw===savedProgress)return true;
  // Keep the current progress available for backup if storage was cleared or unreadable.
  latest=validateState(JSON.parse(raw));
  if(savedProgress!==null)previous=validateState(JSON.parse(savedProgress));
 }catch{
  storageHealthy=false;
  render();
  return true;
 }
 const activeIndex=state.profiles.findIndex(person=>person.id===state.active);
 const savedActive=previous?JSON.stringify(previous.profiles[activeIndex]):initialProfiles[activeIndex];
 const activeChanged=JSON.stringify(latest.profiles[activeIndex])!==savedActive;
 const parentChanged=JSON.stringify(latest.pin)!==JSON.stringify(state.pin);
 // Preserve the active route object while another tab saves the other child's progress.
 if(!activeChanged)latest.profiles[activeIndex]=state.profiles[activeIndex];
 latest.active=state.active;
 latest.language=state.language;
 state=latest;
 savedProgress=raw;
 if(activeChanged&&(session||modal?.type==="edit")||parentChanged&&(unlocked||modal?.type==="pin")){
  clock.reset(false);
  session=null;
  modal=null;
  lastFocus=null;
  unlocked=false;
  view="home";
  render();
  toast(t("progressElsewhere"));
  return false;
 }
 if(view==="parents")render();
 return true;
}
function withProgress(action){
 const run=()=>{if(refreshProgress())return action();};
 // Keep the read, mutation and write in the same short origin-wide transaction.
 return navigator.locks?.request?navigator.locks.request(KEY,run):run();
}
function save(){
 if(!storageHealthy)return false;
 try{
  state.profiles.forEach(rememberCompanion);
  const raw=JSON.stringify(state);
  localStorage.setItem(KEY,raw);
  savedProgress=raw;
  cloud?.enqueue(state);
  return true;
 }catch{storageHealthy=false;toast(t("storageError"));return false;}
}
let toastTimer;function toast(text){const el=document.getElementById("toast");el.textContent=text;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),4500);}
function render(){document.documentElement.lang=state.language;document.documentElement.dir=state.language==="ar"?"rtl":"ltr";document.title=t("brand");app.innerHTML=renderUI({motionAllowed:motionAllowed(),challengeSelection,reviewLimits,t,n,e,p:p(),state,view,session,modal,offline,offlineFailed,storageHealthy,cloud:cloud?.info,updateAvailable:!!waitingWorker});if(modal&&!lastFocus){lastFocus=document.activeElement;requestAnimationFrame(()=>app.querySelector(".modal input,.modal button")?.focus());}scheduleExplanation();}
function scheduleExplanation(){clearTimeout(explainTimer);if(session?.explainer?.playing&&!modal&&(session.stage==="think"||session.helped||session.feedback&&!session.feedback.correct)&&motionAllowed()&&!document.hidden&&document.hasFocus()&&["practice","think"].includes(session.stage)){explainTimer=setTimeout(()=>{if(!session?.explainer)return;session.explainer.step=Math.min(3,session.explainer.step+1);if(session.explainer.step===3)session.explainer.playing=false;render();},2200);}}
function beginExplanation(){markExplanation(p(),session.questions[session.qIndex]);session.explainer={step:0,playing:motionAllowed()};}
function openModal(value){pauseAndSaveClock();modal=value;lastFocus=null;render();}
function closeModal(){modal=null;render();resumeQuestionClock();lastFocus?.focus();lastFocus=null;}
function leave(target){if(session&&view==="lesson"&&session.stage!=="finish"&&!confirm(t("quit")))return false;pauseAndSaveClock();session=null;view=target;modal=null;if(target!=="parents")unlocked=false;render();window.scrollTo({top:0});return true;}
function q(a,b,kind="recall",swap=false){return {id:crypto.randomUUID(),a,b,kind,swap};}
function start(a){if(dailyPlan(p()).mode==="review"){startDaily();return;}let plan;try{plan=makeMission(p(),a);}catch{toast(t("islandLocked",{n:n(a)}));return;}if(session&&session.stage!=="finish"&&!confirm(t("quit")))return;session={...plan,wasReady:tableReady(p(),a),id:crypto.randomUUID(),groups:0,stage:plan.teaching?"build":"practice",buildError:false,questions:plan.questions.map(item=>({...q(item.a,item.b,item.kind,item.swap),variant:item.variant,returning:item.returning})),qIndex:0,answer:"",helped:false,feedback:null,started:performance.now(),earned:0,retryCount:0,completed:false,mood:null};clock.reset(!document.hidden&&document.hasFocus());view="lesson";modal=null;render();window.scrollTo({top:0});}
function startDaily(mode=null,theme="rescue",level=challengeSelection||challengeLevel(p())){if(session&&session.stage!=="finish"&&!confirm(t("quit")))return;pauseAndSaveClock();const selectedLevel=Number(level);const route=startDailyRoute(p(),{id:crypto.randomUUID(),mode,theme,level:SELECTABLE_CHALLENGE_LEVELS.includes(selectedLevel)?selectedLevel:challengeLevel(p())});if(!route){leave("home");return;}session=restoreGuidedSession(route);view="lesson";modal=null;clock.reset(session.stage==="practice"&&!session.feedback&&!document.hidden&&document.hasFocus());save();render();window.scrollTo({top:0});}
function startChallenge(level=challengeLevel(p()),theme="sky"){if(!missionReady(p())){if(!practiceReady(p()))toast(dt({state},"practiceFirst"));startDaily();return;}startDaily("challenge",theme,level);}
function stampQuestion(question,round){const event=p().events.find(e=>e.id===question.id);if(event)Object.assign(event,{timingVersion:2,swap:!!question.swap,...(Number.isInteger(question.variant)?{variant:question.variant}:{}),...(round?{challengeRound:round}:{})});}
function changeAnswer(value){if(!session||session.stage!=="practice"||session.feedback)return;session.answer=value.slice(0,3);const input=document.getElementById("answer");if(input)input.value=session.answer;}
function answer(){if(!session||session.stage!=="practice"||session.feedback)return;const value=normalizeNumber(session.answer);if(value===null){toast(t("enterNumber"));return;}clock.pause();if(session.daily){const result=answerGuided(p(),session,value,clock.elapsed()+(session.route.elapsedMs||0));if(!result.correct)beginExplanation();save();render();return;}const question=session.questions[session.qIndex];if(session.challenge){const result=challengeResult(question,value,session.helped,clock.elapsed());if(["product","factor","divide"].includes(question.type)){const basic={...question,kind:question.type==="product"?"recall":"missing"};const recorded=recordAnswer(p(),basic,session.answer,session.helped,clock.elapsed());stampQuestion(basic,session.id);session.earned+=recorded.reward;}session.feedback=result;if(!result.correct)beginExplanation();session.answers.push(result);saveChallengeAnswer(p(),session);save();render();return;}const result=recordAnswer(p(),question,session.answer,session.helped,clock.elapsed());stampQuestion(question);session.feedback=result;if(!result.correct)beginExplanation();session.earned+=result.reward;if(!result.correct&&question.kind==="recall"&&session.retryCount<1&&needsRecallRetry(session.questions,session.qIndex)){session.questions.push({...q(question.a,question.b),returning:true});session.retryCount++;}save();render();}
function nextQuestion(){if(session?.daily){session=nextGuidedQuestion(p(),session);clock.reset(session.stage==="practice"&&!session.feedback&&!document.hidden&&document.hasFocus());save();render();window.scrollTo({top:0});return;}if(!session?.feedback)return;session.qIndex++;session.explainer=null;session.sceneComplete=false;session.answer="";session.helped=false;session.feedback=null;if(session.qIndex>=session.questions.length){session.stage="finish";clock.pause();if(!session.completed){if(session.challenge){session.result=finishChallenge(p(),session);session.earned+=session.result.reward;challengeSelection=null;}else{session.earned+=completeSession(p(),session.a,session.b,new Date(),{id:session.id,mode:session.mode,correct:p().events.filter(e=>session.questions.some(q=>q.id===e.id)&&e.correct).length,total:session.questions.length});session.beaconLit=!session.wasReady&&tableReady(p(),session.a);}session.completed=true;save();}navigator.storage?.persist?.().catch(()=>{});}else clock.reset(!document.hidden&&document.hasFocus());render();window.scrollTo({top:0});}
async function hash(pin,salt){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(salt+":"+pin));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
async function submitPin(){const raw=document.getElementById("parent-pin")?.value||"",pin=raw.replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776);if(!/^\d{4}$/.test(pin)){toast(t("pinWrong"));return;}if(state.pin){if(await hash(pin,state.pin.salt)!==state.pin.hash){toast(t("pinWrong"));return;}}else{const salt=crypto.randomUUID();state.pin={salt,hash:await hash(pin,salt)};save();}unlocked=true;modal=null;session=null;view="parents";render();window.scrollTo({top:0});}
function readAloud(){if(!("speechSynthesis"in window)){toast(t("voiceUnavailable"));return;}const lang=state.language==="ar"?"ar":"en",voices=speechSynthesis.getVoices(),voice=voices.find(v=>v.lang.toLowerCase().startsWith(lang)&&v.localService);if(!voice){toast(t("voiceUnavailable"));return;}const text=Array.from(document.querySelectorAll(".mission-question h1,.mission-question > p,.lesson-info h1,.lesson-info > p")).map(el=>el.textContent).join(". ");const speech=new SpeechSynthesisUtterance(text);speech.lang=voice.lang;speech.voice=voice;speech.rate=.85;speechSynthesis.cancel();speechSynthesis.speak(speech);}
function exportBackup(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="multiply-quest-backup-"+dayKey()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t("exportDone"));}
document.addEventListener("click",ev=>{
 const b=ev.target.closest("button[data-action]");
 if(!b||b.disabled)return;
 const action=b.dataset.action;
 // These actions require the click's user activation and do not write local progress.
 if(action.startsWith("cloud-")||["speak","import","export"].includes(action)){
  if(action!=="export"||refreshProgress())return handleAction(b,action);
  return;
 }
 const clickedSession=session,clickedModal=modal,clickedProfile=state.active;
 return withProgress(()=>{
  if(session===clickedSession&&modal===clickedModal&&state.active===clickedProfile)return handleAction(b,action);
 });
});
async function handleAction(b,action){
 if(action.startsWith("cloud-")){if(action==="cloud-copy-key"||action==="cloud-copy-code"){const value=action==="cloud-copy-key"?cloud.info.recoveryKey:cloud.info.invitation?.code;if(value)try{await navigator.clipboard.writeText(value);toast(t("copied"));}catch{toast(t("cloudProblem"));}return;}if(action==="cloud-download"){try{const data=cloud.download(b.dataset.device),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),link=document.createElement("a");link.href=url;link.download="multiply-quest-family-backup-"+dayKey()+".json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{toast(t("cloudProblem"));}return;}await cloud.act(action.slice(6));return;}
 if(action==="locked-island"){toast(t("islandLocked",{n:n(b.dataset.previous)}));return;}
 if(action==="update-app"){if(session&&session.stage!=="finish"&&!confirm(t("quit")))return;pauseAndSaveClock();updateRequested=true;waitingWorker?.postMessage("ACTIVATE_UPDATE");return;}
 if(action==="home"||action==="collection"){leave(action);return;}
 if(action==="language"){state.language=state.language==="en"?"ar":"en";try{localStorage.setItem("multiply-quest-language-"+state.active,state.language);}catch{}save();render();return;}
 if(action==="profiles"){openModal({type:"profiles"});return;}
 if(action==="select-profile"){if(session&&session.stage!=="finish"&&!confirm(t("quit")))return;pauseAndSaveClock();state.active=b.dataset.profile;challengeSelection=null;try{const lang=localStorage.getItem("multiply-quest-language-"+state.active);if(["en","ar"].includes(lang))state.language=lang;}catch{}session=null;modal=null;view="home";unlocked=false;save();render();return;}
 if(action==="edit-profile"){openModal({type:"edit",name:p().name,avatar:p().avatar});return;}
 if(action==="avatar"){modal.avatar=b.dataset.avatar;render();return;}
 if(action==="save-profile"){p().name=(document.getElementById("profile-name")?.value.trim()||p().name).slice(0,24);p().avatar=modal.avatar;save();closeModal();toast(t("profileSaved"));return;}
 if(action==="close"){closeModal();return;}
 if(action==="install"){openModal({type:"install"});return;}
 if(action==="parents"){if(session&&session.stage!=="finish"&&!confirm(t("quit")))return;if(unlocked){leave("parents");return;}openModal({type:"pin"});return;}
 if(action==="pin"){await submitPin();return;}
 if(action==="daily-start"){startDaily();return;}
 if(action==="daily-next"){nextQuestion();return;}
 if(action==="daily-not-yet"&&session?.daily){clock.pause();skipGuidedPlacement(p(),session,clock.elapsed()+(session.route.elapsedMs||0));nextQuestion();return;}
 if(action==="daily-build"&&session?.daily){if(buildGuidedFact(p(),session))beginExplanation();save();render();return;}
 if(action==="mission-start"){startChallenge(challengeSelection||challengeLevel(p()),b.dataset.theme);return;}
 if(action==="scene-go"&&session?.feedback?.correct){session.sceneComplete=true;render();return;}
 if(action.startsWith("explain-")&&session&&(session.helped||session.feedback&&!session.feedback.correct||session.stage==="think")){session.explainer??={step:0,playing:false};const x=session.explainer;if(action==="explain-back"){x.step=Math.max(0,x.step-1);x.playing=false;}if(action==="explain-next"){x.step=Math.min(3,x.step+1);x.playing=false;}if(action==="explain-replay"){x.step=0;x.playing=motionAllowed();}if(action==="explain-play"){if(x.step===3)x.step=0;x.playing=!x.playing&&motionAllowed();}render();return;}
 if(action==="world-choice"){if(worldChoice(p(),b.dataset.key,b.dataset.value)){save();render();}return;}
 if(action==="world-motion"){worldChoice(p(),"motion",!cleanWorld(p().world).motion);save();render();return;}
 if(action==="move-building"){if(moveBuilding(p(),b.dataset.item,Number(b.dataset.direction))){save();render();}return;}
 if(action==="buy-decoration"){if(buyDecoration(p(),b.dataset.item)){save();render();}return;}
 if(action==="challenge-level"){const level=Number(b.dataset.level);if(SELECTABLE_CHALLENGE_LEVELS.includes(level)){challengeSelection=level;render();}return;}
 if(action==="challenge-start"){startChallenge(b.dataset.level||challengeLevel(p()));return;}
 if(action==="review-more"&&(unlocked||view==="family")){reviewLimits[b.dataset.profile]=(reviewLimits[b.dataset.profile]||50)+50;render();return;}
 if(action==="start"){start(Number(b.dataset.table));return;}
 if(action==="add-group"&&session){session.groups=Math.min(10,session.groups+1);session.buildError=false;render();return;}
 if(action==="remove-group"&&session){session.groups=Math.max(0,session.groups-1);session.buildError=false;render();return;}
 if(action==="check-build"&&session){if(session.groups!==session.a){session.buildError=true;render();return;}const before=p().coins;teach(p(),session.a,session.b);session.earned+=p().coins-before;session.stage="think";beginExplanation();save();render();return;}
 if(action==="begin-practice"&&session){session.stage="practice";session.started=performance.now();clock.reset(!document.hidden&&document.hasFocus());render();return;}
 if(action==="digit"){changeAnswer(session.answer+b.dataset.value);return;}
 if(action==="backspace"){changeAnswer(session.answer.slice(0,-1));return;}
 if(action==="answer"){answer();return;}
 if(action==="hint"&&session){session.helped=true;if(session.daily){session.route.helpedIds??=[];const id=session.questions[session.qIndex].id;if(!session.route.helpedIds.includes(id))session.route.helpedIds.push(id);}beginExplanation();save();render();requestAnimationFrame(()=>document.querySelector(".learning-motion")?.scrollIntoView({block:"nearest",behavior:motionAllowed()?"smooth":"auto"}));return;}
 if(action==="next-question"){nextQuestion();return;}
 if(action==="speak"){readAloud();return;}
 if(action==="mood"&&session){session.mood=b.dataset.value;const current=p().moods.find(m=>m.day===dayKey());if(current)current.value=session.mood;else p().moods.push({day:dayKey(),value:session.mood});save();render();return;}
 if(action==="purchase"){if(purchase(p(),b.dataset.item)){save();render();toast(t("unlocked"));}else toast(t("need"));return;}
 if(action==="export"&&unlocked){exportBackup();return;}
 if(action==="import"&&unlocked){document.getElementById("backup-file").click();return;}
}
document.addEventListener("input",ev=>{if(ev.target.dataset.cloudField)cloud.info.form[ev.target.dataset.cloudField]=ev.target.value;if(ev.target.id==="profile-name"&&modal?.type==="edit")modal.name=ev.target.value;});
document.addEventListener("change",async ev=>{
 const el=ev.target;
 if(el.dataset.action==="concept")return withProgress(()=>{
  if(!unlocked)return;
  const person=state.profiles.find(p=>p.id===el.dataset.profile);
  person.concept[el.dataset.table]=el.checked;
  save();render();
 });
 if(el.id!=="backup-file"||!unlocked)return;
 const file=el.files[0];if(!file)return;
 try{
  if(file.size>2e6)throw Error();
  const incoming=validateState(JSON.parse(await file.text()));
  await withProgress(()=>{
   if(!unlocked||!confirm(t("importConfirm")))return;
   incoming.pin=state.pin;
   state=incoming;
   storageHealthy=true;
   const saved=save();
   render();
   if(saved)toast(t("importDone"));
  });
 }catch{toast(t("badBackup"));}finally{el.value="";}
});
document.addEventListener("keydown",ev=>{if(modal){if(ev.key==="Escape"){ev.preventDefault();closeModal();}if(ev.key==="Enter"&&modal.type==="pin"){ev.preventDefault();const pinModal=modal;return withProgress(()=>{if(modal===pinModal)return submitPin();});}if(ev.key==="Tab"){const all=[...document.querySelectorAll(".modal button:not(:disabled),.modal input")];const first=all[0],last=all.at(-1);if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last?.focus();}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first?.focus();}}return;}if(view!=="lesson"||session?.stage!=="practice"||session.feedback||ev.ctrlKey||ev.metaKey||ev.altKey)return;
 if(normalizeNumber(ev.key)!==null&&String(ev.key).length===1){ev.preventDefault();changeAnswer(session.answer+ev.key);}else if(ev.key==="Backspace"){ev.preventDefault();changeAnswer(session.answer.slice(0,-1));}else if(ev.key==="Enter"&&(document.activeElement.id==="answer"||document.activeElement===document.body)){ev.preventDefault();const currentSession=session;return withProgress(()=>{if(session===currentSession)answer();});}});
cloud=new FamilySync({storage,getState:()=>state,onChange:()=>render(),t});
render();
cloud.init();
const resumeQuestionClock=()=>{if(!document.hidden&&document.hasFocus()&&view==="lesson"&&session?.stage==="practice"&&!session.feedback)clock.resume();};
function pauseAndSaveClock(){clock.pause();const elapsed=clock.elapsed();if(elapsed>0&&session?.daily&&session.stage==="practice"&&!session.feedback){session.route.elapsedMs=Math.min(3600000,(session.route.elapsedMs||0)+elapsed);clock.reset(false);save();}}
function pauseInBackground(){clock.pause();return withProgress(pauseAndSaveClock);}
window.addEventListener("pagehide",pauseInBackground);
document.addEventListener("visibilitychange",()=>{if(document.hidden){clearTimeout(explainTimer);if(session?.explainer)session.explainer.playing=false;return pauseInBackground();}resumeQuestionClock();});
window.addEventListener("blur",pauseInBackground);window.addEventListener("focus",resumeQuestionClock);
window.addEventListener("storage",ev=>{if(ev.key===KEY||ev.key===null)refreshProgress();});
window.addEventListener("online",()=>cloud.flush());
window.addEventListener("focus",()=>{cloud.flush();if(view==="family"&&cloud.info.parent)cloud.act("refresh");});
if("serviceWorker"in navigator){
 navigator.serviceWorker.addEventListener("message",ev=>{if(ev.data?.type==="OFFLINE_READY"&&!waitingWorker){offline=true;offlineFailed=false;render();}else if(ev.data?.type==="OFFLINE_NOT_READY"){offline=false;offlineFailed=true;render();}});
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(updateRequested)location.reload();else navigator.serviceWorker.ready.then(reg=>reg.active?.postMessage("STATUS"));});
 navigator.serviceWorker.register("./sw.js").then(reg=>{const show=worker=>{waitingWorker=worker;offline=false;render();};if(reg.waiting)show(reg.waiting);reg.addEventListener("updatefound",()=>{const worker=reg.installing;worker?.addEventListener("statechange",()=>{if(worker.state==="installed"&&navigator.serviceWorker.controller)show(reg.waiting||worker);});});return navigator.serviceWorker.ready;}).then(reg=>{if(!waitingWorker)reg.active?.postMessage("STATUS");}).catch(()=>{offlineFailed=true;render();});
}else{offlineFailed=true;render();}
