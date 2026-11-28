const TYPES={
 player_death:'kills',player_hurt:'damage',grenade_thrown:'utility',
 bomb_beginplant:'utility',bomb_abortplant:'utility',bomb_planted:'utility',bomb_begindefuse:'utility',bomb_abortdefuse:'utility',bomb_defused:'utility',bomb_exploded:'utility',
 hegrenade_detonate:'utility',flashbang_detonate:'utility',smokegrenade_detonate:'utility',inferno_startburn:'utility'
};
const player=id=>id==null?'World':`P${id}`;
function description(event){
 if(event.event==='player_death')return `${player(event.attacker_id)} → ${player(event.player_id)}${event.headshot?' · headshot':''}`;
 if(event.event==='player_hurt')return `${player(event.attacker_id)} → ${player(event.player_id)} · ${event.dmg_health||0} HP${event.dmg_armor?` + ${event.dmg_armor} armor`:''}`;
 const names={grenade_thrown:'Grenade thrown',bomb_beginplant:'Plant started',bomb_abortplant:'Plant cancelled',bomb_planted:'Bomb planted',bomb_begindefuse:'Defuse started',bomb_abortdefuse:'Defuse cancelled',bomb_defused:'Bomb defused',bomb_exploded:'Bomb exploded',hegrenade_detonate:'HE detonation',flashbang_detonate:'Flash detonation',smokegrenade_detonate:'Smoke deployed',inferno_startburn:'Fire started'};
 return `${event.player_id==null?'':player(event.player_id)+' · '}${names[event.event]||event.event.replaceAll('_',' ')}`;
}
export function timelineGroups(events,{frame0_tick,fps=32,duration,pov}){
 const groups=new Map();
 for(const event of events||[]){
  const kind=TYPES[event.event],time=(event.tick-frame0_tick)/64;
  if(!kind||time<0||time>=duration||event.event==='player_hurt'&&!event.dmg_health&&!event.dmg_armor)continue;
  const key=`${kind}:${Math.floor(time/.22)}`;
  if(!groups.has(key))groups.set(key,{kind,time,seekTime:Math.min(duration-1/fps,Math.ceil(time*fps-1e-7)/fps),events:[],involvesPov:false,povDeath:false});
  const group=groups.get(key);group.events.push({...event,time,description:description(event)});
  group.involvesPov ||= event.player_id===pov||event.attacker_id===pov;
  group.povDeath ||= event.event==='player_death'&&event.player_id===pov;
 }
 return [...groups.values()].sort((a,b)=>a.time-b.time).map(group=>({...group,label:group.events.length===1?group.events[0].description:`${group.events.length} ${group.kind==='kills'?'kills':group.kind==='damage'?'hits':'events'}`}));
}
class GameEventTimeline extends HTMLElement{
 configure(data){
  this.data=data;this.groups=timelineGroups(data.events,data);
  this.innerHTML='<div class="event-timeline-heading"><span>Events</span><span class="event-current"></span></div><div class="event-timeline-grid"><div class="event-row-labels"><span>Kills</span><span>Damage</span><span>Utility</span></div><div class="event-tracks"><span class="event-playhead" aria-hidden="true"></span><div class="event-track" data-kind="kills"></div><div class="event-track" data-kind="damage"></div><div class="event-track" data-kind="utility"></div><div class="event-time-axis" aria-hidden="true"></div></div></div>';
  this.setAttribute('role','group');this.setAttribute('aria-label','Game events; select a marker to seek to that event');
  this.playhead=this.querySelector('.event-playhead');this.current=this.querySelector('.event-current');
  const axis=this.querySelector('.event-time-axis');
  for(let seconds=0;seconds<=Math.floor(data.duration);seconds++){
   const tick=document.createElement('span');tick.textContent=`${seconds}s`;tick.style.left=`${seconds/data.duration*100}%`;axis.append(tick);
  }
  for(const group of this.groups){
   const button=document.createElement('button');button.type='button';button.className='event-marker';
   const percent=group.time/data.duration*100;button.style.left=`${percent}%`;button.dataset.povDeath=String(group.povDeath);button.dataset.pov=String(group.involvesPov);
   button.title=group.events.map(event=>`${event.time.toFixed(2)}s · ${event.description}`).join('\n');button.setAttribute('aria-label',button.title);
   if(group.kind==='kills'){
    const label=document.createElement('span');label.className='event-kill-label';label.textContent=group.events.length===1?`${player(group.events[0].attacker_id)} → ${player(group.events[0].player_id)}`:group.label;button.append(label);
    if(percent<12)button.classList.add('event-start');if(percent>88)button.classList.add('event-end');
   }
   button.addEventListener('click',()=>this.dispatchEvent(new CustomEvent('eventseek',{detail:{time:group.seekTime},bubbles:true})));
   this.querySelector(`[data-kind="${group.kind}"]`).append(button);group.button=button;
  }
  this.updateTime(0);
 }
 updateTime(time){
  if(!this.playhead)return;
  this.playhead.style.left=`${Math.max(0,Math.min(1,time/this.data.duration))*100}%`;
  let current;
  for(const group of this.groups){
   const age=time-group.time;group.button.dataset.state=age<-.02?'future':age<.3?'active':'past';
   if(age>=-.02&&age<1.2&&(!current||group.kind==='kills'||current.kind!=='kills'))current=group;
  }
  this.current.textContent=current?.label||'';
 }
}
customElements.define('game-event-timeline',GameEventTimeline);
