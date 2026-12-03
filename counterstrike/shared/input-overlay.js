import {readRecords} from './npy.js';
import {drawVideoHUD, rosterAtTick, HUD_WIDTH, HUD_HEIGHT} from './video-hud.js';
const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./input-overlay.css',import.meta.url);document.head.append(style);
const assets={icons:{},clocks:{}};
let radarReady,clocksReady,ready;
function ensureAssets(){
 if(ready)return;
 radarReady=new Promise(resolve=>{const image=new Image();image.onload=()=>{assets.radar=image;resolve()};image.onerror=resolve;image.src=new URL('assets/de_dust2.webp',import.meta.url)});
 clocksReady=fetch(new URL('assets/round-clocks.json',import.meta.url)).then(response=>{if(!response.ok)throw Error('Round clocks unavailable');return response.json()}).then(clocks=>{assets.clocks=clocks}).catch(error=>console.warn('HUD clocks:',error));
 ready=(async()=>{
  await Promise.all([500,600].map(async weight=>{const font=new FontFace('Rajdhani',`url(${new URL(`assets/fonts/Rajdhani-${weight===500?'Medium':'SemiBold'}.woff2`,import.meta.url)}) format("woff2")`,{weight:String(weight)});await font.load();document.fonts.add(font)}));
  await clocksReady;
  const response=await fetch(new URL('assets/weapon-icons.json',import.meta.url));if(!response.ok)throw Error('Weapon icons unavailable');
  const index=await response.json();await Promise.all(Object.entries(index).map(([id,item])=>new Promise(resolve=>{const image=new Image();image.onload=()=>{assets.icons[id]=image;resolve()};image.onerror=resolve;image.src=new URL(`assets/${item.src}`,import.meta.url)})));
 })().catch(error=>console.warn('HUD assets:',error));
}
const rosterRequests=new Map();
function loadRoster(path){
 if(!rosterRequests.has(path))rosterRequests.set(path,fetch(new URL('../cs10k/'+path,import.meta.url)).then(response=>{if(!response.ok)throw Error('Roster unavailable');return response.json()}).catch(error=>{rosterRequests.delete(path);throw error}));
 return rosterRequests.get(path);
}
export class InputOverlay extends HTMLElement {
 connectedCallback(){
  if(this.canvas)return;
  this.setAttribute('aria-label','Recorded controls, weapon selection, health, armor, ten-player roster, inventory, ammunition, scores, minimap and available player annotations');
  this.canvas=document.createElement('canvas');this.canvas.width=HUD_WIDTH;this.canvas.height=HUD_HEIGHT;this.append(this.canvas);this.context=this.canvas.getContext('2d');
  this.selections=[];
 }
 update(action,state={},options={}){
  this.connectedCallback();
  if(!this.assetsBound){
   this.assetsBound=true;ensureAssets();
   radarReady.then(()=>{if(this.lastUpdate)this.draw()});
   clocksReady.then(()=>{if(this.lastUpdate)this.draw()});
   ready.then(()=>{if(this.lastUpdate)this.draw()});
  }
  const tick=state.tick??action.tick??0;
  const identity=`${options.sampleKey??''}:${options.pov??''}:${options.round??''}`;
  if(this.identity!==identity||tick<this.lastTick){this.selections=[];this.identity=identity}
  const target=options.intent??action.weapon_select,selectionTick=options.selectionTick??tick;
  if(target>0&&target<65535&&(!this.selections.length||this.selections.at(-1).tick!==selectionTick))this.selections.push({tick:selectionTick,id:target});
  this.selections=this.selections.filter(item=>tick-item.tick<8);this.lastTick=tick;
  if((this.rosterPath||null)!==(options.rosterPath||null)){
   this.rosterPath=options.rosterPath||null;this.rosterData=null;const path=this.rosterPath;
   if(path)loadRoster(path).then(data=>{if(this.rosterPath===path){this.rosterData=data;this.draw()}}).catch(error=>console.warn('Preview roster:',error));
  }
  this.lastUpdate=[action,state,{...options,intent:this.selections.at(-1)?.id??0}];this.draw();
 }
 draw(){const [action,state,options]=this.lastUpdate;const match=options.matchId||options.sampleKey?.match(/[a-f0-9]{10}/)?.[0];drawVideoHUD(this.context,action,state,{...options,roundClock:options.roundClock||assets.clocks[`${match}:${options.round}`],roster:options.roster||rosterAtTick(options.rosterData||this.rosterData,state.tick),icons:assets.icons,radar:options.radar !== undefined ? options.radar : assets.radar})}
}
customElements.define('input-overlay',InputOverlay);
export function recentSelection(records,frame){
 for(let i=frame;i>=Math.max(0,frame-3);i--){const row=records.frame(i);if(row.weapon_select>0&&row.weapon_select<65535)return{intent:row.weapon_select,selectionTick:row.tick}}
 return{intent:0};
}
export async function bindInputOverlay(video,overlay,clip,weapons={}){
 const load=async path=>{const response=await fetch(new URL(`../cs10k/${path}`,import.meta.url));if(!response.ok)throw Error('Recorded inputs could not be loaded.');return readRecords(await response.arrayBuffer())};
 const [actions,states]=await Promise.all([load(clip.actions),load(clip.states)]);if(actions.count!==states.count)throw Error('Action and state frames do not match.');
 let callback=null,lastFrame=-1;
 const update=(_,metadata)=>{callback=null;const seconds=metadata?.mediaTime??video.currentTime;const frame=Math.max(0,Math.min(actions.count-1,Math.floor((seconds+1e-7)*clip.fps)));if(frame!==lastFrame){overlay.update(actions.frame(frame),states.frame(frame),{...recentSelection(actions,frame),elapsed:clip.start_seconds+seconds,weapons,pov:clip.pov_idx,round:clip.round_idx,matchId:clip.match_id,sampleKey:clip.sample_key,rosterPath:clip.roster_path});overlay.hidden=false;lastFrame=frame}if(!video.paused&&!video.ended)schedule()};
 const schedule=()=>{if(callback!==null)return;callback=video.requestVideoFrameCallback?video.requestVideoFrameCallback(update):requestAnimationFrame(update)};
 const cancel=()=>{if(callback===null)return;if(video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(callback);else cancelAnimationFrame(callback);callback=null};
 const seek=()=>{lastFrame=-1;if(video.paused)update();else schedule()};
 video.addEventListener('play',schedule);video.addEventListener('pause',cancel);video.addEventListener('seeked',seek);update();
 return()=>{cancel();video.removeEventListener('play',schedule);video.removeEventListener('pause',cancel);video.removeEventListener('seeked',seek)};
}
