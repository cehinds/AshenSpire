import { cardCutoutUrl } from '../layeredCardArt.js';
import {cardTagRailHtml} from './cardTagSymbols.js';
import {CARD_COMPONENTS} from '../../content/cardComponents.generated.js';
import {assetUrl} from '../assetmap.js';
import {esc} from './tooltip.js';
import { UI_COMPONENTS as UI } from '../models/UiComponentId.js';
import {playingCardArt} from '../cardArtwork.js';
import {
  cardFooterWords,
  cardSigilsHtml,
} from './combatSigilView.js';
import {fitIllustratedCards} from './illustratedCardFitter.js';
import {rankAnchor} from './cardLayout.js';
import {cardArtLayersHtml} from '../cardArtLayers.js';
import {FACE_EFFECT_LINES} from '../../model/cardFaceProjection.js';
import {uiConfig} from '../../config/generated/ui.js';
import {cardArtStyle,CARD_ART_LEGACY,CARD_ART_REVIEWED} from '../cardArtStyle.js';

export function illustratedArtwork(ref, id, {large=false,equipmentArt=null,extended,definition,preview,registries,style}={}) {
  const override=CARD_COMPONENTS.cards[id]?.layers.find(l=>l.bind==='artwork')?.href;
  const existing=playingCardArt(ref,{large,extended,definition,preview,registries,style});
  const mode=style??cardArtStyle();
  if(!existing&&definition&&Object.hasOwn(definition,'cardTags')&&mode!==CARD_ART_LEGACY&&mode!==CARD_ART_REVIEWED)return null;
  // The shipped layout's older painting is part of Legacy. User component
  // overrides are still applied afterward by applyCardAppearance.
  if(existing?.kind==='simple')return {...existing,equipment:false};
  if(existing?.extended)return {...existing,equipment:false};
  if(override)return {path:override,kind:'illustrated',equipment:false};
  if(existing?.kind==='official')return {...existing,equipment:false};
  if(equipmentArt)return {path:equipmentArt,kind:'equipment',equipment:true};
  return existing?{...existing,equipment:false}:null;
}


// Owner 2026-11-04: the parchment rules box is taller by this fraction (config:
// components.card.components.rulesFace.rulesBoxGrow), taken from the artwork
// window it overlaps. The box grows upward; its bottom edge, the title band, the
// cost badges and the type band stay where they were.
export const rulesBoxGrow=()=>Math.max(0,Number(uiConfig.components.card.components?.rulesFace?.rulesBoxGrow)||0);
const growBox=(l,grow)=>{const lift=l.h*grow;return {...l,y:l.y-lift,h:l.h+lift};};
const polygon='polygon(12% 4%,88% 4%,95% 11%,95% 90%,88% 96.6%,12% 96.6%,5.2% 90%,5.2% 11%)';
export const CARD_LAYERS=Object.freeze({background:1,art:2,backdrops:3,footerTrim:4,fills:5,trim:6,icons:7,text:8,rank:9});
// Complementary clips split the existing painted components without replacing
// their texture. Both pieces retain exactly the same authored image geometry.
const interiors={base:'6% 10%,12% 5%,88% 5%,94% 10%,94% 90%,88% 96%,12% 96%,6% 90%',panel:'5% 12%,95% 12%,95% 88%,5% 88%',flag:'12% 5%,88% 5%,88% 84%,50% 77%,12% 84%'};
// The panel interior clip: 12% top and bottom insets of the ORIGINAL height. After growth by 1/k the same
// design-px band is 12*k percent of the new height, so the frame keeps its thickness (sides stay 5%).
export function panelInterior(k=1){const t=(12*k).toFixed(2),b=(100-12*k).toFixed(2);return `5% ${t}%,95% ${t}%,95% ${b}%,5% ${b}%`;}
function componentPlane(l,position,body,clip,layer,id=l.id,cut=null){
  const mask=cut?`clip-path:polygon(${cut});`:'';
  return `<div class="ic-plane" data-card-layer="${layer}" style="z-index:${layer};${l.clip?`clip-path:${clip};`:''}"><div class="ic-layer" data-component="${esc(id)}" style="${position}${mask}">${body}</div></div>`;
}
// These braces belong to the base frame, leaving its original stone and metal
// visible beneath the action. The text layer adds no separate plaque.
const actionBaseFrame = `<svg class="card-base-action-frame" viewBox="0 0 360 540" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M16 460H344M16 458V483L48 525H312L344 483V458" fill="none" stroke="#17110b" stroke-width="5"/><path d="M17 460H343M17 458V483L49 525H311L343 483V458" fill="none" stroke="#a37b43" stroke-width="2.4"/><path d="M19 460H341M19 462V482L50 523H310L341 482V462" fill="none" stroke="#e0bc7c" stroke-width=".7"/><path d="M20 467 39 482 20 501M340 467 321 482 340 501" fill="none" stroke="#21180e" stroke-width="4"/><path d="M20 467 39 482 20 501M340 467 321 482 340 501" fill="none" stroke="#a98247" stroke-width="1.4"/></svg>`;
// A rule moved the printed SP price (a Core 2 reaction played from hand costs 1 less): the number reads up or down.
const shiftMark=(costs,text)=>costs.shift?`<span class="cost-shift" data-shift="${costs.shift<0?'down':'up'}">${text}</span>`:text;
export function illustratedCardHtml(model,{rules,painting,equipmentArtwork=false,artworkKind='illustrated',artworkPosition=null,artworkComposition=null,glyph,completeRules=false,rulesOverflow=false,roomyRules=null}){
  const doc=CARD_COMPONENTS.cards[model.id]||CARD_COMPONENTS.template;
  const clip=doc.clipPolygon?'polygon('+doc.clipPolygon.map(([x,y])=>`${x*100}% ${y*100}%`).join(',')+')':polygon;
  const values={name:esc(model.name),rules,tags:esc([model.type?.label, model.type?.subtype, model.type?.abilityLabel, model.type?.weaponArt].filter(Boolean).join(' · ')),action:esc(model.costs.variable?'X':model.costs.action),mana:esc(model.costs.mana??0),stamina:shiftMark(model.costs,esc(model.costs.variable?'X':model.costs.stamina??0))};
  const costLayout=Number(model.costs.mana)>0?'staminaMana':'staminaOnly';
  const costLayers=doc.costLayouts?.[costLayout]?.layers||{};
  const portraitArt=artworkComposition?.fit==='cover'||painting?.startsWith('assets/cards/extended/');
  // Ordinary effects have the same physical line budget in every view.
  const faceRules=/class="face-line"/.test(rules);
  let faceLineCount=0;
  const renderedRules=faceRules&&!completeRules?rules.replace(/<span class="face-line"([^>]*)>/g,(_match,attrs)=>{
    const overflow=faceLineCount++>=3;
    return `<span class="face-line"${attrs}${overflow?' data-face-overflow="true"':''}>`;
  }):rules;
  if(faceRules&&completeRules)faceLineCount=(rules.match(/class="face-line"/g)||[]).length;
  const layers=doc.layers.map(l=>({...l,...costLayers[l.id],...(portraitArt&&l.bind==='artwork'?{visible:true,fit:'cover',trim:null}: {})})).filter(l=>l.visible!==false).map(source=>{
    let l=equipmentArtwork&&source.bind==='artwork'?{...source,...doc.equipmentArtwork}:source;
    if(faceRules&&l.bind==='rules')l={...l,autoFit:true,maxLines:FACE_EFFECT_LINES};
    if(model.faceType&&l.bind==='tags')l={...l,fontSize:30,minFontSize:24,maxFontSize:30,fontWeight:'bold',maxLines:1,autoFit:true};
    if(model.sigils){
      // Raise the parchment as one piece, preserving its effect-text capacity.
      // The newly exposed stone is the action band's background.
      const lift=doc.height*.061;
      if(l.id==='panel'||l.bind==='rules')l={...l,y:l.y-lift};
      if(l.bind==='artwork')l={...l,h:l.h-lift};
      if(l.bind==='tags')l={...l,x:doc.width*.1,y:doc.height*.858,w:doc.width*.8,h:doc.height*.116};
    }
    if(l.id==='panel'||l.bind==='rules')l=growBox(l,rulesBoxGrow());
    const footer=l.bind==='tags'&&model.sigils;
    const position=`left:${l.x/doc.width*100}%;top:${l.y/doc.height*100}%;width:${l.w/doc.width*100}%;height:${l.h/doc.height*100}%;opacity:${l.opacity};filter:${footer||!l.hue||!Number.isFinite(l.hue)?'none':`hue-rotate(${l.hue}deg)`};transform:${footer||!l.rotation?'none':`rotate(${l.rotation}deg)`};`;
    let body='';
    if(l.bind==='tags'&&model.sigils){
      body=cardSigilsHtml(model.sigils);
    }else if(l.type==='image'){
      // Explicit null is an unresolved semantic art choice, not permission to
      // restore the layout's ID-specific Legacy painting.
      const href=l.bind==='artwork'?(painting===null?null:painting||l.href):l.href;
      if(href){
        const [x,y,w,h]=l.trim||[0,0,l.imageWidth||1,l.imageHeight||1];
        const crop=l.trim?`width:${l.imageWidth/w*100}%;height:${l.imageHeight/h*100}%;left:${-x/w*100}%;top:${-y/h*100}%;`:'width:100%;height:100%;left:0;top:0;';
        const composition=l.bind==='artwork'?artworkComposition:null;
        body=`<span class="ic-image"${composition?.kind==='simple'?' style="position:relative;display:block;width:100%;height:100%;overflow:hidden;isolation:isolate"':''}><img${l.bind==='artwork'?` class="playing-card-art" data-card-art="${esc(artworkKind)}"`:''} alt="" aria-hidden="true" src="${esc(composition?.componentArt ? cardCutoutUrl(href) : assetUrl(href))}" style="${crop}${l.bind==='artwork'&&artworkPosition?`object-position:${esc(artworkPosition)};`:''}${composition?.filter?`filter:${esc(composition.filter)};`:''}object-fit:${l.fit==='cover'?'cover':l.fit==='contain'||l.bind==='artwork'?'contain':'fill'}" />${composition?cardArtLayersHtml(composition):''}</span>`;
      }else body=`<span class="ic-glyph">${glyph}</span>`;
    }else{
      // The fuller reading rides inside the rules row as inert templates (they have no layout and no text); the fitter
      // swaps it in (as ordinary face lines: the templates' spans are only marked `data-reading-line`) where it fits at its floor font (illustratedCardFitter.js). The compact reading is what shows otherwise.
      const idle=html=>html.replace(/<span class="face-line"/g,'<span data-reading-line'),
        roomyPair=l.bind==='rules'&&faceRules&&!completeRules&&roomyRules?`<template data-face-roomy>${idle(roomyRules)}</template><template data-face-compact>${idle(renderedRules)}</template>`:'';
      const text=l.bind==='rules'?renderedRules+roomyPair:values[l.bind]??esc(l.text||'');
      // A rules row also carries a second size that a phone shrinks by --ic-rules-shrink (playtest 2026-11-17 item 39);
      // a browser without calc() keeps the first.
      const authoredSize=`${(l.fontSize||20)/doc.width*100}cqw`;
      const layerColor=l.color||'var(--parchment)';
      const font=`font-family:${esc(l.font||'Georgia')};font-size:${authoredSize};${l.bind==='rules'?`font-size:calc(${authoredSize} - var(--ic-rules-shrink, 0px));`:''}font-weight:${esc(l.fontWeight||'normal')};text-align:${esc(l.align||'center')};color:${esc(layerColor)};`;
      body=`<div class="ic-text" data-card-binding="${esc(l.bind||l.id)}" data-min-font="${l.minFontSize||l.fontSize||20}" data-max-font="${l.maxFontSize||l.fontSize||20}" data-auto-fit="${l.autoFit===true}" data-max-lines="${l.maxLines||1}"${faceRules&&l.bind==='rules'?' data-face-lines="true"':''} style="${font}${l.maxLines?`display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${Math.max(1,Math.floor(l.maxLines))};height:auto;`: ''}${l.outline?`text-shadow:1px 1px 0 ${esc(l.outline)},-1px -1px 0 ${esc(l.outline)};`:''}">${text}</div>`;
    }
    if(footer)return `<div class="ic-plane"><div class="ic-layer" data-component="${esc(l.id)}" style="${position}">${body}</div></div>`;
    if(interiors[l.id]){
      // The parchment's border keeps its thickness when the box grows (see panelInterior).
      let inside=interiors[l.id];
      if(l.id==='panel'&&l.h>source.h)inside=panelInterior(source.h/l.h);
      const outside=`evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,${inside},${inside.split(',')[0]}`;
      return componentPlane(l,position,body,clip,l.id==='base'?CARD_LAYERS.background:CARD_LAYERS.fills,l.id,inside)
        +componentPlane(l,position,body,clip,CARD_LAYERS.trim,l.id==='base'?'card-trim':`${l.id}-trim`,outside);
    }
    return componentPlane(l,position,body,clip,l.bind==='artwork'?CARD_LAYERS.art:l.type==='text'?CARD_LAYERS.text:CARD_LAYERS.icons);
  }).join('');
  const panel=doc.layers.find(l=>l.id==='panel');
  const panelTop=panel?growBox({...panel,y:panel.y-(model.sigils?doc.height*.061:0)},rulesBoxGrow()).y:doc.height*.58;
  const anchor=rankAnchor(doc,{...panel,y:panelTop});
  const r=anchor?.box,text=anchor?.text;
  const rank=model.rankBadge?`<span class="card-rank" data-card-layer="9" data-panel-inset="${r?(r.y-panelTop)/doc.height*100:0}" title="${esc(model.rankHelp)}" style="${r?`left:${r.x/doc.width*100}%;top:${r.y/doc.height*100}%;width:${r.w/doc.width*100}%;height:${r.h/doc.width*100}cqw;transform:none;`:''}"><span class="card-rank-bar" data-component="${UI.cardRankBar}" aria-hidden="true"></span><span class="card-rank-text" data-component="${UI.cardRankText}"${text?` style="position:absolute;left:${text.x}%;top:${text.y}%;width:${text.w}%;height:${text.h}%;display:grid;place-items:center;font-size:clamp(8px,${r.h*text.h/100/1.15/doc.width*100}cqw,20px);"`:''}>${esc(model.rankBadge)}</span></span>`:'';
  const backdrops=`<div class="card-title-fade" data-card-layer="3" aria-hidden="true"></div>${model.sigils?'<div class="card-footer-backdrop" data-card-layer="3" aria-hidden="true"></div>':''}`;
  const footerTrim=model.sigils?`<div class="ic-plane" data-card-layer="4" style="z-index:4">${actionBaseFrame}</div>`:'';
  return `<div class="illustrated-card-face" data-card-layout-id="${esc(model.id)}" data-cost-layout="${costLayout}" aria-label="${esc(model.name)}" data-design-width="${doc.width}" data-full-rules="${completeRules}" data-rules-hidden="${!completeRules&&(rulesOverflow||faceLineCount>3)}" data-rules-overflow="${!completeRules&&(rulesOverflow||faceLineCount>3)}" style="--illustrated-ratio:${doc.width}/${doc.height}">${layers}${backdrops}${footerTrim}${cardTagRailHtml(model.sideTags, model.range, {footerWords:cardFooterWords(model.sigils)})}${rank}</div>`;
}

export { fitIllustratedCards };
