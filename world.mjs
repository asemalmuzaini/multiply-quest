import {challengeScore} from './challenge.mjs';
export const WORLD_SLOTS=['camp','garden','cabin','windmill','treehouse','workshop','library','observatory','lighthouse','rocket'];
export const PETS={unicorn:'🦄',fox:'🦊',dragon:'🐉',robot:'🤖'};
export const THEMES=['meadow','sunset','moon'];
export const OUTFITS=[{id:'none',stage:0},{id:'scarf',stage:1},{id:'hat',stage:2},{id:'crown',stage:3}];
export const DECORATIONS=[{id:'pond',cost:15},{id:'flags',cost:25},{id:'lanterns',cost:40}];
export function cleanWorld(input={}){
 const data=input&&typeof input==='object'?input:{};
 const validSlots=Array.isArray(data.slots)&&data.slots.length===WORLD_SLOTS.length&&new Set(data.slots).size===WORLD_SLOTS.length&&data.slots.every(id=>WORLD_SLOTS.includes(id));
 return {pet:Object.hasOwn(PETS,data.pet)?data.pet:'unicorn',outfit:OUTFITS.some(o=>o.id===data.outfit)?data.outfit:'none',theme:THEMES.includes(data.theme)?data.theme:'meadow',motion:data.motion!==false,petStage:Number.isInteger(data.petStage)?Math.max(0,Math.min(3,data.petStage)):0,slots:validSlots?[...data.slots]:[...WORLD_SLOTS],decorations:Array.isArray(data.decorations)?[...new Set(data.decorations.filter(id=>DECORATIONS.some(d=>d.id===id)))]:[]};
}
export function companionProgress(p){
 const quests=(p.challenge?.rounds||[]).filter(r=>r.complete!==false&&challengeScore(r).independent>=7).length;
 const independent=p.events.filter(e=>e.kind==='recall'&&e.correct&&e.independent),days=new Set(independent.map(e=>e.day)).size,facts=new Set(independent.map(e=>e.a+'x'+e.b)).size;
 const remembered=Object.values(p.facts).filter(f=>f.successDays.length>=3&&f.successDays.some(d=>(Date.parse(d)-Date.parse(f.taught))/86400000>=7)).length;
 const earned=remembered>=10?3:days>=3&&facts>=6?2:quests>=3?1:0;
 const stage=Math.max(earned,cleanWorld(p.world).petStage);
 return {stage,quests,days,facts,remembered};
}
export function rememberCompanion(p){const progress=companionProgress(p);if(!p.world&&progress.stage===0)return;p.world=cleanWorld(p.world);p.world.petStage=Math.max(p.world.petStage,progress.stage);}
export function worldChoice(p,key,value){
 const world=cleanWorld(p.world),progress=companionProgress(p);world.petStage=progress.stage;
 if(key==='pet'&&Object.hasOwn(PETS,value))world.pet=value;
 else if(key==='theme'&&THEMES.includes(value))world.theme=value;
 else if(key==='motion'&&typeof value==='boolean')world.motion=value;
 else if(key==='outfit'&&OUTFITS.some(o=>o.id===value&&o.stage<=progress.stage))world.outfit=value;
 else return false;
 p.world=world;return true;
}
export function moveBuilding(p,id,direction){
 if(!p.inventory.includes(id)||!WORLD_SLOTS.includes(id)||![-1,1].includes(direction))return false;
 const world=cleanWorld(p.world),index=world.slots.indexOf(id),target=(index+direction+world.slots.length)%world.slots.length;
 [world.slots[index],world.slots[target]]=[world.slots[target],world.slots[index]];p.world=world;rememberCompanion(p);return true;
}
export function buyDecoration(p,id){
 const item=DECORATIONS.find(d=>d.id===id);if(!item)return false;
 const world=cleanWorld(p.world);if(world.decorations.includes(id))return true;if(p.coins<item.cost)return false;
 p.coins-=item.cost;world.decorations.push(id);p.world=world;rememberCompanion(p);return true;
}
