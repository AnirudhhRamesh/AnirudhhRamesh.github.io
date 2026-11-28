import './input-overlay.js';
const asset=path=>new URL(path,import.meta.url);
const read=async path=>{const response=await fetch(asset(path));if(!response.ok)throw Error('Preview could not be loaded');return response.json()};
const catalogRequests=new Map();
const style=document.createElement('link');style.rel='stylesheet';style.href=asset('gameplay-preview.css');document.head.append(style);
export class GameplayPreview extends HTMLElement {
 connectedCallback(){
  if(this.initialized)return;this.initialized=true;this.loadId=0;this.visible=false;
  this.innerHTML=`<div class="gameplay-heading"><label>Gameplay <select aria-label="Choose gameplay clip"></select></label><span class="gameplay-info" role="status">Loading preview…</span></div><div class="gameplay-stage"><video muted playsinline loop preload="metadata"></video><input-overlay></input-overlay></div><div class="gameplay-controls"><button type="button" data-play>Play</button><input type="range" min="0" max="1" value="0" step="0.03125" aria-label="Playback position"><output>0:00 / 0:00</output><select data-speed aria-label="Playback speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select><button type="button" data-audio aria-pressed="false">Enable audio</button></div><div class="gameplay-chapters" aria-label="Jump to event"></div>`;
  this.video=this.querySelector('video');this.hud=this.querySelector('input-overlay');this.select=this.querySelector('.gameplay-heading select');this.seek=this.querySelector('input');
  this.select.addEventListener('change',()=>this.load(this.select.value));
  this.querySelector('[data-play]').onclick=()=>this.video.paused?this.video.play().catch(()=>{}):this.video.pause();
  this.querySelector('[data-audio]').onclick=()=>{this.video.muted=!this.video.muted;this.querySelector('[data-audio]').textContent=this.video.muted?'Enable audio':'Mute audio';this.querySelector('[data-audio]').setAttribute('aria-pressed',String(!this.video.muted))};
  this.querySelector('[data-speed]').onchange=event=>{this.video.playbackRate=Number(event.target.value)};
  this.seek.oninput=()=>{this.video.currentTime=Number(this.seek.value)};
  this.video.addEventListener('play',()=>{this.querySelector('[data-play]').textContent='Pause';this.schedule()});
  this.video.addEventListener('pause',()=>{this.querySelector('[data-play]').textContent='Play';this.cancelFrame()});
  this.video.addEventListener('seeked',()=>this.schedule());
  this.video.addEventListener('loadeddata',()=>{this.schedule();if(this.visible&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.video.play().catch(()=>{})});
  this.video.addEventListener('error',()=>{this.querySelector('.gameplay-info').textContent='Video unavailable. Try another clip.'});
  this.observer=new IntersectionObserver(entries=>{this.visible=entries[0].isIntersecting;if(this.visible){this.start();if(this.data&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.video.play().catch(()=>{})}else this.video.pause()},{rootMargin:'100px'});this.observer.observe(this);
 }
 async start(){if(this.started)return;this.started=true;try{const catalogURL=this.getAttribute('catalog') ? new URL(this.getAttribute('catalog'),document.baseURI).href : asset('preview-data/catalog.json').href; if(!catalogRequests.has(catalogURL))catalogRequests.set(catalogURL,read(catalogURL)); const catalog=await catalogRequests.get(catalogURL);for(const sample of catalog){const option=document.createElement('option');option.value=this.hasAttribute('catalog')?new URL(sample.path,catalogURL).href:sample.path;option.textContent=sample.label;this.select.append(option)}await this.load(this.select.options[0].value)}catch{this.querySelector('.gameplay-info').textContent='Preview unavailable'}}
 async load(path){
  const id=++this.loadId;this.video.pause();this.cancelFrame();this.querySelector('.gameplay-info').textContent='Loading clip…';
  try{const data=await read(path);if(id!==this.loadId)return;this.data=data;this.clip=data.clips[0];this.lastFrame=-1;this.select.value=path;
   this.video.addEventListener('loadedmetadata',()=>{if(id===this.loadId&&data.preview_start_time)this.video.currentTime=data.preview_start_time},{once:true});this.video.src=new URL(this.clip.src,asset(path));this.seek.max=data.duration;this.seek.step=1/data.preview_video_fps;this.seek.value=0;
   this.querySelector('.gameplay-info').textContent=`${data.full_round === false ? 'POV clip' : 'Full round'} · ${this.clip.team==='CT'?'Counter-Terrorist':'Terrorist'} P${this.clip.pov} · ${data.map.name}${this.clip.annotations?' · Geometric boxes and visibility estimates':''}`;
   this.querySelector('.gameplay-chapters').replaceChildren(...data.chapters.map(chapter=>{const button=document.createElement('button');button.type='button';button.textContent=chapter.label;button.onclick=()=>{this.video.currentTime=chapter.time;this.video.play().catch(()=>{})};return button}));
   this.render(0);
  }catch{if(id===this.loadId)this.querySelector('.gameplay-info').textContent='Clip unavailable. Try another clip.'}
 }
 schedule(){if(this.frameRequest!=null||!this.data)return;const show=(_,metadata)=>{this.frameRequest=null;this.render(metadata?.mediaTime??this.video.currentTime);if(!this.video.paused)this.schedule()};this.frameRequest=this.video.requestVideoFrameCallback?this.video.requestVideoFrameCallback(show):requestAnimationFrame(show)}
 cancelFrame(){if(this.frameRequest==null)return;if(this.video.cancelVideoFrameCallback)this.video.cancelVideoFrameCallback(this.frameRequest);else cancelAnimationFrame(this.frameRequest);this.frameRequest=null}
 render(seconds){
  if(!this.data)return;const d=this.data,c=this.clip,frame=Math.max(0,Math.min(c.actions.tick.length-1,Math.floor((seconds+1e-7)*d.fps)));
  if(frame!==this.lastFrame){const row=table=>Object.fromEntries(Object.entries(table).map(([key,values])=>[key,values[frame]]));let intent=0,selectionTick=c.actions.tick[frame];for(let i=frame;i>=Math.max(0,frame-3);i--){if(c.actions.weapon_select?.[i]>0&&c.actions.weapon_select[i]<65535){intent=c.actions.weapon_select[i];selectionTick=c.actions.tick[i];break}}
   this.hud.update(row(c.actions),row(c.states),{intent,selectionTick,matchId:d.match_id,sampleKey:d.sample_id,pov:c.pov,team:c.team,round:d.round_idx,roundClock:d.round_clock,rosterData:d.roster,map:d.map,mapName:d.map.name,annotations:c.annotations,annotationFrame:frame,weapons:d.weapons,events:d.events,startTick:c.actions.tick[0]});this.lastFrame=frame;
  }
  this.seek.value=seconds;const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;this.querySelector('output').textContent=`${time(seconds)} / ${time(d.duration)}`;
 }
 disconnectedCallback(){this.video?.pause();this.cancelFrame();this.observer?.disconnect()}
}
customElements.define('gameplay-preview',GameplayPreview);
