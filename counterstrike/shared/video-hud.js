// Shared by every website preview and the offline mosaic encoder. No DOM dependencies.
export const HUD_WIDTH = 1280;
export const HUD_HEIGHT = 720;
const weaponNames={mp9:'MP9',mp7:'MP7',mp5sd:'MP5-SD',mac10:'MAC-10',ump45:'UMP-45',p90:'P90',bizon:'PP-Bizon',awp:'AWP',aug:'AUG',usp_silencer:'USP-S',glock:'Glock-18',ak47:'AK-47',m4a1:'M4A4',m4a1_silencer:'M4A1-S',hkp2000:'P2000',galilar:'Galil AR',famas:'FAMAS',deagle:'Deagle',elite:'Dual Berettas',fiveseven:'Five-SeveN',tec9:'Tec-9',cz75a:'CZ75',revolver:'R8',p250:'P250',taser:'Zeus',ssg08:'SSG 08',sg556:'SG 553',g3sg1:'G3SG1',scar20:'SCAR-20',nova:'Nova',xm1014:'XM1014',mag7:'MAG-7',sawedoff:'Sawed-Off',m249:'M249',negev:'Negev',hegrenade:'HE Grenade',flashbang:'Flashbang',smokegrenade:'Smoke',incgrenade:'Incendiary',molotov:'Molotov',decoy:'Decoy',knife_t:'Knife',knife:'Knife',c4:'C4'};
export function weaponIntentKey(id){
 if(!id||id===65535)return null;
 if(id===44)return '6';if(id===43)return '7';if(id===45)return '8';if(id===47)return '9';if(id===46||id===48)return '0';if(id===49)return '5';
 if(id===31||id===42||id===59||id>=500)return '3';
 if([1,2,3,4,30,32,36,61,63,64].includes(id))return '2';
 if([7,8,9,10,11,13,14,16,17,19,23,24,25,26,27,28,29,33,34,35,38,39,40,60].includes(id))return '1';
 return null;
}
export function weaponIntentKeys(id){
 const slot=weaponIntentKey(id);
 return slot ? (id>=43&&id<=48 ? ['4',slot] : [slot]) : [];
}
const known = (value, max=65535) => Number.isInteger(value) && value >= 0 && value < max;
const number = (value, max=65535) => known(value,max) ? String(value) : '—';
export function weaponName(id, weapons={}) {
 const name=weapons[id];
 if(weaponNames[name])return weaponNames[name];
 if(name?.startsWith('knife_')||name==='bayonet'||id>=500&&id<65535)return 'Knife';
 return name ? name.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()) : '—';
}
export function roundClockText(state,clock){
 if(clock?.bomb_planted_tick!=null&&state.tick>=clock.bomb_planted_tick)return 'BOMB';
 let remaining=state.round_time_remaining;
 if(!Number.isFinite(remaining)&&clock&&Number.isFinite(state.tick)){
  const tick=Math.min(state.tick,clock.round_end_tick??state.tick);
  remaining=clock.duration_seconds-Math.max(0,tick-clock.live_start_tick)/64;
 }
 if(!Number.isFinite(remaining))return '—:—';
 const seconds=Math.ceil(Math.max(0,remaining)-1e-7);
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
const CORE_EVENTS=new Set(['player_death','bomb_planted','bomb_defused','bomb_exploded','round_end']);
export function eventTier(event){return CORE_EVENTS.has(event.event)?'core':'activity'}
export function eventLifetime(event){return event.event==='round_end'?512:eventTier(event)==='core'?384:192}
export function eventGroups(events,tick){
 const recent=events.filter(e=>e.tick<=tick&&tick-e.tick<eventLifetime(e));
 return {core:recent.filter(e=>eventTier(e)==='core').slice(-3).reverse(),activity:recent.filter(e=>eventTier(e)==='activity').slice(-3).reverse()};
}
export function roundWinText(event){
 const winner=event.winner;
 return winner==='T'||winner===2?'Terrorists win':winner==='CT'||winner===3?'Counter-Terrorists win':'Round ended';
}
export function rosterAtTick(data,tick){
 if(!data||!Number.isFinite(tick))return [];
 const frame=Math.floor((tick-data.frame0_tick)/data.frame_tick_stride);
 if(frame<0||frame>=data.frames)return [];
 return data.players.map(player=>({pov:player.pov,team:player.team,health:player.health[frame],armor:player.armor[frame],alive:player.alive[frame],pos_x:player.pos_x?.[frame],pos_y:player.pos_y?.[frame],yaw:player.yaw?.[frame]}));
}
function slot(id){if([1,2,3,4,30,32,36,61,63,64].includes(id))return 1;if(id===42||id===59||id>=500)return 2;if(id>=43&&id<=48)return 3;if(id===49)return 4;return 0}
export function inventoryEntries(ids){
 const counts=new Map();for(const id of ids||[])if(id&&id!==65535)counts.set(id,(counts.get(id)||0)+1);
 return [...counts].sort(([a],[b])=>slot(a)-slot(b)||a-b).map(([id,count])=>({id,count:id>=43&&id<=48?count:1}));
}
export function carriedEquipment(state,team){
 const side=state.team_num===2?'T':state.team_num===3?'CT':team;
 if(side==='CT'&&(state.has_defuser===1||state.has_defuser===true))return 'defuser';
 if(side==='T'&&(state.has_bomb===1||state.has_bomb===true))return 49;
 return null;
}
export function drawVideoHUD(ctx, action={}, state={}, options={}) {
 const {elapsed=0,weapons={},icons={},pov,round,events=[],startTick=state.tick,intent=action.weapon_select}=options;
 const scale=1.2, margin=20;
 ctx.clearRect(0,0,1280,720);ctx.save();ctx.textBaseline='top';ctx.lineJoin='round';
 const gradient=ctx.createLinearGradient(0,0,0,720);gradient.addColorStop(0,'rgba(0,0,0,.29)');gradient.addColorStop(.24,'rgba(0,0,0,0)');gradient.addColorStop(.65,'rgba(0,0,0,0)');gradient.addColorStop(1,'rgba(0,0,0,.46)');ctx.fillStyle=gradient;ctx.fillRect(0,0,1280,720);
 drawPlayerAnnotations(ctx, options.annotations, options.annotationFrame);
 drawMinimap(ctx, options.roster || [], pov, options.radar, margin, scale, options.map, state.last_place_name);
 const text=(value,x,y,size=14,color='#fff',align='left',weight=500)=>{ctx.font=`${weight} ${size}px Rajdhani, sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value),x,y)};
 const group=(x,y,fn)=>{ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);fn();ctx.restore()};
 const rect=(x,y,w,h,r=4)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r)};
 const icon=(id,x,y,w,h)=>{const img=icons[id];if(!img)return false;const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih)return false;const fit=Math.min(w/iw,h/ih);ctx.drawImage(img,x+(w-iw*fit)/2,y+(h-ih*fit)/2,iw*fit,ih*fit);return true};
 group(1260,margin,()=>{
  text(`TICK ${number(state.tick,4294967295)}`,0,0,12,'#d8e2eb','right');
  const team=state.team_num===2?'T':state.team_num===3?'CT':options.team;
  const side=team==='T'?'Terrorist':team==='CT'?'Counter-Terrorist':'';
  if(pov!==undefined&&pov!==null)text(`P${pov} ${side}`,0,20,16,'#d8e2eb','right');
  const mapName=options.mapName||'de_dust2';
  text(mapName.startsWith('de_')?mapName:'de_'+mapName.toLowerCase().replaceAll(' ',''),0,43,12,'#d8e2eb','right');
 });
 group(560,margin,()=>{
  text(round!==undefined?`Round ${round}`:'Round —',0,0,12,'#dce4eb','center');
  text('CT',-107,35,13,'#a7d4f5');text(number(state.ct_score,255),-68,20,38,'#a7d4f5','center',600);
  text(roundClockText(state,options.roundClock),0,27,27,'#fff','center',600);
  text(number(state.t_score,255),68,20,38,'#f0d697','center',600);text('T',107,35,13,'#f0d697','right');
  text('ROUND KILLS',-3,65,10,'#c7d2de','right');text(number(state.kills),3,61,17,'#fff','left',600);
  for(const side of ['CT','T']){
   const players=(options.roster||[]).filter(player=>player.team===side).sort((a,b)=>a.pov-b.pov).slice(0,5);
   players.forEach((player,index)=>{
    const x=(side==='CT'?-270:132)+index*28,y=24,w=26,h=26;
    const dead=player.alive===0||player.alive===false||player.health===0,current=Number(player.pov)===Number(pov),accent=player.color||(side==='CT'?'#a7d4f5':'#f0d697');
    ctx.save();ctx.globalAlpha=dead?.35:1;rect(x,y,w,h,0);ctx.fillStyle=current?(side==='CT'?'rgba(56,91,116,.86)':'rgba(104,84,39,.86)'):'rgba(14,21,29,.42)';ctx.fill();
    if(current){ctx.strokeStyle=accent;ctx.lineWidth=1.2;ctx.stroke()}
    ctx.textBaseline='middle';text(`P${player.pov}`,x+w/2,y+h/2,14,dead?'#bbc2c8':accent,'center',600);ctx.textBaseline='top';
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.fillRect(x,y+h,w,2);
    if(known(player.health,255)){ctx.fillStyle=player.health<=25?'#ee8179':accent;ctx.fillRect(x,y+h,w*Math.max(0,Math.min(100,player.health))/100,2)}
    if(dead){ctx.beginPath();ctx.moveTo(x+3,y+10);ctx.lineTo(x+w-3,y+10);ctx.strokeStyle='#a8b1ba';ctx.lineWidth=1;ctx.stroke()}
    ctx.restore();
   });
  }

 });
 group(margin,700,()=>{
  for(const [i,label,value]of [[0,'HEALTH',number(state.health,255)],[1,'ARMOR',number(state.armor_value,255)],[2,'HELMET',state.has_helmet===true||state.has_helmet===1?'YES':state.has_helmet===false||state.has_helmet===0?'NO':'—']]){
   text(label,i*90,-60,12,'#d9e1e9');text(value,i*90,-39,36,i===0&&state.health<=25?'#ff897d':'#fff','left',600);
  }
  const equipment=carriedEquipment(state,options.team);if(equipment!==null)icon(equipment,270,-37,28,30);
 });
 group(640,700,()=>{
  const selected=weaponIntentKeys(intent);
  const key=(label,bit,x,y,w=30,untracked=false,numeric=false)=>{
   const down=numeric?selected.includes(label):bit!==null&&Boolean(action.buttons&(1<<bit));
   rect(x,y,w,25,4);ctx.fillStyle=down?'#eef2f5':untracked?'rgba(17,24,32,.2)':'rgba(17,24,32,.47)';ctx.fill();ctx.strokeStyle=down?'#eef2f5':untracked?'rgba(255,255,255,.09)':'rgba(255,255,255,.22)';ctx.lineWidth=1;ctx.stroke();
   text(label,x+w/2,y+3,14,down?'#18232d':untracked?'rgba(188,198,207,.47)':'#eff3f7','center',600);
  };
  const left=-185;const top=-159;
  [...'1234567890'].forEach((name,i)=>key(name,null,left+i*28,top+18,25,false,true));
  const rows=[[[40,'Q',null],[74,'W',0],[108,'E',11],[142,'R',9]],[[50,'A',2],[84,'S',1],[118,'D',3],[152,'F',10]],[[0,'Shift',6,66],[70,'Z',null],[104,'X',null],[138,'C',null]],[[0,'Ctrl',5,44],[48,'Alt',null,44],[96,'Space',4,132]]];
  rows.forEach((row,i)=>row.forEach(([x,label,bit,w])=>key(label,bit,left+x,top+47+i*29,w||30,bit===null)));
  ctx.save();ctx.translate(111,-120);ctx.scale(74/80,120/130);
  ctx.beginPath();ctx.moveTo(40,5);ctx.bezierCurveTo(19,5,7,20,7,44);ctx.lineTo(7,88);ctx.bezierCurveTo(7,111,19,124,40,124);ctx.bezierCurveTo(61,124,73,111,73,88);ctx.lineTo(73,44);ctx.bezierCurveTo(73,20,61,5,40,5);ctx.fillStyle='rgba(17,26,35,.47)';ctx.fill();ctx.strokeStyle='#e3eaf0aa';ctx.lineWidth=1.4;ctx.stroke();
  for(const [bit,left]of [[7,true],[8,false]])if(action.buttons&(1<<bit)){ctx.beginPath();ctx.moveTo(left?38:42,7);ctx.bezierCurveTo(left?20:60,8,left?10:70,21,left?10:70,43);ctx.lineTo(left?10:70,51);ctx.lineTo(left?38:42,51);ctx.closePath();ctx.fillStyle='#edf2f6';ctx.fill()}
  ctx.strokeStyle='#d2dce366';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(40,8);ctx.lineTo(40,55);ctx.moveTo(10,54);ctx.lineTo(70,54);ctx.stroke();rect(36,18,8,19,4);ctx.fillStyle='#192431';ctx.fill();ctx.strokeStyle='#e1e8ef99';ctx.stroke();text('L',23,34,10,'#b5c0cc','center');text('R',57,34,10,'#b5c0cc','center');
  ctx.beginPath();ctx.arc(40,85,22,0,Math.PI*2);ctx.strokeStyle='#d0deed44';ctx.setLineDash([2,3]);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(23,85);ctx.lineTo(57,85);ctx.moveTo(40,68);ctx.lineTo(40,102);ctx.strokeStyle='#d0deed77';ctx.stroke();
  const x=40-Math.tanh((action.delta_yaw||0)/2)*18,y=85+Math.tanh((action.delta_pitch||0)/2)*18;ctx.beginPath();ctx.moveTo(40,85);ctx.lineTo(x,y);ctx.strokeStyle='#edf2f6';ctx.lineWidth=1.3;ctx.stroke();ctx.beginPath();ctx.arc(x,y,3.4,0,Math.PI*2);ctx.fillStyle='#edf2f6';ctx.fill();ctx.restore();
 });
 group(1260,700,()=>{
  const id=state.active_weapon_id,magazine=known(id,500)&&id>0&&![42,43,44,45,46,47,48,49,59].includes(id);
  let y=-28;
  const inventory=inventoryEntries(state.inventory_ids);
  let right=0;
  for(const item of inventory.reverse()){
   ctx.save();ctx.globalAlpha=item.id===id?1:.32;
   const drawn=icon(item.id,right-30,y+5,30,18);
   if(drawn){
    if(item.count>1){ctx.globalAlpha=item.id===id?1:.75;const badge=`${item.count}×`;ctx.font='600 10px Rajdhani, sans-serif';const width=ctx.measureText(badge).width;rect(right-width-1,y+1,width+2,12,2);ctx.fillStyle='rgba(12,18,25,.9)';ctx.fill();text(badge,right,y,10,'#fff','right',600)}
    right-=36;
   }else{ctx.font='500 12px Rajdhani, sans-serif';const width=ctx.measureText(weaponName(item.id,weapons)).width;text(weaponName(item.id,weapons),right,y+6,12,'#e0e7ed','right');right-=width+6}
   ctx.restore();
  }
  text('ACTIVE WEAPON',0,-52,12,'#d9e1e9','right');ctx.beginPath();ctx.moveTo(-190,-32);ctx.lineTo(0,-32);ctx.strokeStyle='rgba(255,255,255,.42)';ctx.lineWidth=.8;ctx.stroke();
  text(weaponName(id,weapons),0,-81,27,'#fff','right',600);ctx.font='600 27px Rajdhani, sans-serif';const nameWidth=ctx.measureText(weaponName(id,weapons)).width;icon(id,-nameWidth-84,-85,76,36);
  if(magazine){text(number(state.ammo_clip,255),-58,-136,30,'#fff','center',600);text('/',-35,-136,24,'#aab9c6','center');text(number(state.ammo_reserve,255),-12,-136,30,known(state.ammo_reserve,255)?'#fff':'#aab9c6','center',600);text('IN MAG',-58,-102,9,'#cbd7df','center');text('RESERVE',-12,-102,9,'#cbd7df','center')}
 });
 // Round outcomes, bomb events and kills stay separate from routine activity.
 const groups=eventGroups(events,state.tick);
 group(1260,margin+82*scale,()=>{
  let y=0;
  const player=id=>id==null?'P?':`P${Number(id)}`;
  const names={bomb_planted:'Bomb planted',bomb_defused:'Bomb defused',bomb_exploded:'Bomb exploded',grenade_thrown:'Grenade thrown',smokegrenade_detonate:'Smoke deployed',smokegrenade_expired:'Smoke cleared',inferno_startburn:'Fire started',inferno_expire:'Fire cleared',round_officially_ended:'Next round'};
  for(const tier of ['core','activity']){
   if(tier==='activity'&&groups.core.length&&groups.activity.length)y+=12;
   for(const e of groups[tier]){
    const core=tier==='core',win=e.event==='round_end',ct=e.winner==='CT'||e.winner===3;
    const ownKill=e.event==='player_death'&&pov!=null&&e.attacker_id!=null&&Number(e.attacker_id)===Number(pov)&&Number(e.player_id)!==Number(pov);
    const highlightCT=win?ct:state.team_num===3||options.team==='CT';
    const message=win?roundWinText(e):e.event==='player_death'?`${player(e.attacker_id)} › ${weaponName(e.weapon_id,weapons)} › ${player(e.player_id)}`:e.event==='player_hurt'?`${player(e.player_id)} · −${e.dmg_health??'?'} HP`:e.event==='weapon_fire'?`${player(e.player_id)} · Fired ${weaponName(e.weapon_id,weapons)}`:`${e.player_id!=null?player(e.player_id)+' · ':''}${names[e.event]||e.event.replaceAll('_',' ')}`;
    const age=state.tick-e.tick,height=win?44:core?35:22,size=win?20:core?16:12;
    ctx.save();ctx.translate(12*(1-Math.min(1,age/12)),y);ctx.globalAlpha=Math.min(1,Math.max(0,(eventLifetime(e)-age)/20),Math.max(0,age/12));
    rect(-240,0,240,height,5);ctx.fillStyle=(win||ownKill)?(highlightCT?'rgba(25,47,67,.9)':'rgba(72,57,23,.9)'):core?'rgba(14,21,29,.8)':'rgba(14,21,29,.5)';ctx.fill();
    if(win||ownKill){ctx.strokeStyle=highlightCT?'#8ec9f177':'#d8bb6877';ctx.lineWidth=1;ctx.stroke()}
    const color=(win||ownKill)?(highlightCT?'#b5e0ff':'#f4d895'):core?'#edf1f5':'#c5d1dc';
    let contentWidth;
    if(e.event==='player_death'){
     const attacker=player(e.attacker_id),victim=player(e.player_id);
     ctx.font='600 16px Rajdhani, sans-serif';
     const aw=ctx.measureText(attacker).width,vw=ctx.measureText(victim).width;
     const hasIcon=Boolean(icons[e.weapon_id]);
     const weaponWidth=hasIcon?44:ctx.measureText(weaponName(e.weapon_id,weapons)).width;
     const victimX=-10-vw,weaponX=victimX-10-weaponWidth,attackerX=weaponX-10-aw;
     text(attacker,attackerX,(height-16)/2-1,16,color,'left',600);
     if(hasIcon)icon(e.weapon_id,weaponX,(height-22)/2,44,22);
     else text(weaponName(e.weapon_id,weapons),weaponX,(height-16)/2-1,16,color,'left',600);
     text(victim,victimX,(height-16)/2-1,16,color,'left',600);
     contentWidth=aw+vw+weaponWidth+20;
    }else{
     text(message,-10,(height-size)/2-1,size,color,'right',core?600:500);
     ctx.font=`${core?600:500} ${size}px Rajdhani, sans-serif`;contentWidth=ctx.measureText(message).width;
    }
    text(Math.max(0,(e.tick-startTick)/64).toFixed(1)+'s',-contentWidth-20,(height-10)/2,core?10:9,'#aab8c7','right');
    ctx.restore();y+=height+5;
   }
  }
 });
 ctx.beginPath();for(const [x1,y1,x2,y2]of [[640,348,640,356],[640,364,640,372],[628,360,636,360],[644,360,652,360]]){ctx.moveTo(x1,y1);ctx.lineTo(x2,y2)}ctx.strokeStyle='#101820';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
 ctx.restore();
}


function drawMinimap(ctx, players, pov, image, margin, scale, map={}, areaName) {
 if(!image || !players.some(p=>Number.isFinite(p.pos_x)&&Number.isFinite(p.pos_y)))return;
 const size=150, originX=map.origin_x??-2476, originY=map.origin_y??3239, units=map.scale??4.4, resolution=map.size??1024;
 const currentPlayer=players.find(player=>Number(player.pov)===Number(pov));
 const follow=map.centered&&Number.isFinite(currentPlayer?.pos_x)&&Number.isFinite(currentPlayer?.pos_y);
 const zoom=Math.max(1,map.zoom||1),mapSize=size*zoom;
 const centerX=follow?(currentPlayer.pos_x-originX)*mapSize/(units*resolution):mapSize/2;
 const centerY=follow?(originY-currentPlayer.pos_y)*mapSize/(units*resolution):mapSize/2;
 const rotation=follow&&map.rotate?((currentPlayer.yaw||0)-90)*Math.PI/180:0;
 const cos=Math.cos(rotation),sin=Math.sin(rotation);
 ctx.save();ctx.translate(margin,margin);ctx.scale(scale,scale);
 ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip();
 ctx.fillStyle='rgba(11,17,24,.86)';ctx.fillRect(0,0,size,size);ctx.globalAlpha=.88;
 ctx.save();ctx.translate(size/2,size/2);ctx.rotate(rotation);ctx.drawImage(image,-centerX,-centerY,mapSize,mapSize);ctx.restore();ctx.globalAlpha=1;
 for(const player of [...players].sort((a,b)=>Number(a.pov===pov)-Number(b.pov===pov))){
  if(!Number.isFinite(player.pos_x)||!Number.isFinite(player.pos_y))continue;
  const dx=(player.pos_x-originX)*mapSize/(units*resolution)-centerX,dy=(originY-player.pos_y)*mapSize/(units*resolution)-centerY;
  const x=size/2+dx*cos-dy*sin,y=size/2+dx*sin+dy*cos;
  const current=Number(player.pov)===Number(pov),color=player.color||(player.team==='CT'?'#a7d4f5':'#f0d697');
  const dead=player.alive===0||player.alive===false||player.health===0;
  ctx.save();ctx.translate(x,y);
  if(dead){ctx.globalAlpha=.35;ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-2,-2);ctx.lineTo(2,2);ctx.moveTo(-2,2);ctx.lineTo(2,-2);ctx.stroke()}
  else{
   if(current){ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,6,0,Math.PI*2);ctx.stroke()}
   ctx.save();ctx.rotate(-(player.yaw||0)*Math.PI/180+rotation);ctx.fillStyle=current?'#fff':color;ctx.beginPath();ctx.moveTo(current?8:6,0);ctx.lineTo(2,-2.5);ctx.lineTo(2,2.5);ctx.closePath();ctx.fill();ctx.restore();
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,current?3.5:3,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#0b1118';ctx.lineWidth=1;ctx.stroke();
   if(current){ctx.font='600 9px Rajdhani, sans-serif';ctx.textAlign='left';ctx.fillStyle='rgba(11,17,24,.9)';ctx.fillRect(8,-6,21,13);ctx.fillStyle='#fff';ctx.fillText(`P${pov}`,10,-5)}
  }
  ctx.restore();
 }
 ctx.restore();
 if(typeof areaName==='string'&&areaName.trim()){
  const label=areaName.replace(/([a-z])([A-Z])/g,'$1 $2');
  ctx.save();ctx.font='600 16px Rajdhani, sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';
  const y=margin+size*scale+5,width=Math.min(size*scale,ctx.measureText(label).width+14);
  ctx.fillStyle='rgba(11,17,24,.86)';ctx.fillRect(margin,y,width,24);
  ctx.fillStyle='#eef2f5';ctx.fillText(label,margin+7,y+12,size*scale-14);ctx.restore();
 }
}

function drawPlayerAnnotations(ctx, data, frame){
 if(!data?.available||!Number.isFinite(frame))return;
 let lo=0,hi=data.frames.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(data.frames[mid][0]<=frame)lo=mid+1;else hi=mid}
 const row=data.frames[lo-1];if(!row?.[1])return;
 ctx.save();ctx.scale(1280/data.width,720/data.height);ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.font='600 15px Rajdhani, sans-serif';ctx.lineWidth=2;
 for(const player of row[2]||[]){const [x,y,right,bottom]=player.bbox;const color=player.visible?'#bce8bf':'#e5c391';ctx.strokeStyle=color;ctx.setLineDash(player.visible?[]:[6,5]);ctx.strokeRect(x,y,right-x,bottom-y);const label=`P${player.player_id} · ${player.visible?'visible':player.smoke_possible?'smoke uncertain':'occluded'}`;const labelY=Math.max(19,y-5);ctx.save();ctx.setLineDash([]);ctx.strokeStyle='rgba(12,16,20,.9)';ctx.lineWidth=3;ctx.strokeText(label,x+4,labelY);ctx.fillStyle=color;ctx.fillText(label,x+4,labelY);ctx.restore()}
 ctx.restore();ctx.save();ctx.font='500 14px Rajdhani, sans-serif';ctx.textAlign='left';ctx.textBaseline='top';
 const label='Visible: '+((row[2]||[]).filter(p=>p.visible).map(p=>`P${p.player_id} (${p.relation})`).join(' · ')||'none');ctx.fillStyle='rgba(12,16,20,.82)';ctx.fillRect(20,210,ctx.measureText(label).width+16,24);ctx.fillStyle='#e8ecef';ctx.fillText(label,28,215);ctx.restore();
}
