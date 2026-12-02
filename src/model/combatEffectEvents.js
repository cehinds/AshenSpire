import { STANCE_EFFECTS, STATUS_EFFECTS, PROC_EFFECTS } from '../content/combatDefenseEffects.js';
import {resolveCard} from './registries.js';
import {combatEffectPlan,combatEffectTags} from './combatEffects.js';
import { CombatVisualPlans } from './combatVisualBindings.js';
const lookup=(map,key)=>Object.hasOwn(map,key)?map[key]:null;

// Co-op entities share the engine id "player". Presentation uses the actual
// seat identities recorded at resolution, including spells cast on an ally.
export function combatEffectReceipt(event){
 return {...event,sourceId:event.sourcePlayerId||event.sourceId,targetId:event.targetPlayerId||(event.targetId==='player'&&event.playerId)||event.targetId};
}

// Authored target/travel clips follow confirmed outcomes of the latest matching
// card, independently of where the stock artwork plays. Block/heal receipts
// omit source IDs, so only accept them inside that card's receipt segment.
export function presentationTargetIds(events=[],ownerId,cardId){
 const receipts=events.map(combatEffectReceipt);
 const start=receipts.findLastIndex(e=>e.type==='cardPlayed'&&(e.playerId||e.sourceId||'player')===ownerId&&e.cardId===cardId);
 if(start<0)return [];
 const targets=new Set();
 for(const e of receipts.slice(start+1)){
  if(['cardPlayed','playerTurnStart','playerTurnEnd','enemyTurnStart','enemyTurnEnd','enemyMoveStarted'].includes(e.type))break;
  if(!e.targetId||e.sourceId&&e.sourceId!==ownerId)continue;
  if((['damageDealt','blockGained','healed'].includes(e.type)&&e.amount>0)||(e.type==='statusApplied'&&e.stacks>0))targets.add(e.targetId);
 }
 return [...targets];
}

// Receipt-driven overlays: attempted/resisted buildup and paired HP receipts
// do not create a second proc burst. No state or combat mechanics are changed.
export function combatEffectForEvent(event={}){
 let kind=null,targetId=event.targetId;
 if(event.type==='stanceEntered'){
  kind=lookup(STANCE_EFFECTS,event.stance);targetId=event.playerId||'player';
 }else if(event.type==='statusApplied' && event.stacks>0){
  kind=lookup(STATUS_EFFECTS,event.status);
 }else if(event.type==='procBurst')kind=lookup(PROC_EFFECTS,event.status);
 else if(event.type==='enemyStaggered')kind='staggerBreak';
 else if(event.type==='procResisted' && event.blocked>0)kind='resist';
 else if(event.type==='dodgeRolled' && event.success){kind='dodge';targetId=event.sourceId;}
 // The Dodge Roll card no longer rolls (2026-10-05): its Poise guard is the dodge visual's cue.
 else if(event.type==='meterGuardGained' && event.dodge && event.meter==='poise' && event.amount>0)kind='dodge';
 else if(event.type==='damageDealt' && event.blocked>0)kind=event.barrierVisual?(event.blockRemaining===0?'barrierBreak':'barrierHit'):(event.defenseVisual||'physicalGuard');
 return kind&&targetId?{kind,targetId}:null;
}

// Local presentation memory. No combat state is mutated, including on skips.
// Only a confirmed block gain from a barrier card establishes its visual.
export function decorateCombatEffects(events,registries,barriers=new Map()){
 let defenseCast=null;
 return events.map(raw=>{
  const event = {...raw, authoredVisualPlans: CombatVisualPlans(combatEffectReceipt(raw), registries)};
  if(event.type==='cardPlayed'){
   const card=resolveCard(registries,{cardId:event.cardId,profileId:event.profileId,upgraded:event.upgraded});
   const kind=combatEffectPlan({...card,cardTags:combatEffectTags(registries,card)})?.kind;
   defenseCast=['barrier','magicGuard','arcaneWard','physicalGuard','parry','guardPulse','ward'].includes(kind)?kind:null;
  }
  if(['playerTurnStart','enemyMoveStarted','enemyTurnStart'].includes(event.type))defenseCast=null;
  if(event.type==='playerTurnStart')barriers.delete(event.playerId||'player');
  if(event.type==='blockGained'&&event.amount>0&&defenseCast)barriers.set(event.targetId,defenseCast);
  if(event.type==='damageDealt'){
   const defenseVisual=barriers.get(event.targetId),barrierVisual=defenseVisual==='barrier';
   if(event.blockRemaining===0)barriers.delete(event.targetId);
   return {...event,barrierVisual,defenseVisual};
  }
  if(['enemyDied','playerDowned'].includes(event.type))barriers.delete(event.targetId);
  return event;
 });
}
