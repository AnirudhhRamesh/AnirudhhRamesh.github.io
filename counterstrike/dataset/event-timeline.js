export const timelineNames = new Map([
  ['player_death', 'Player killed'],
  ['bomb_planted', 'Bomb planted'],
  ['bomb_defused', 'Bomb defused'],
  ['bomb_exploded', 'Bomb exploded'],
]);

const utilityNames = new Map([
  ['smokegrenade_detonate', 'Smoke deployed'],
  ['smokegrenade_expired', 'Smoke cleared'],
  ['flashbang_detonate', 'Flash detonated'],
  ['hegrenade_detonate', 'HE detonated'],
  ['inferno_startburn', 'Molotov ignited'],
  ['decoy_started', 'Decoy activated'],
]);
const eventNames = new Map([...timelineNames, ...utilityNames]);

export function renderEventTracks(timeline, events, options) {
  const tracks = {kills:[], bomb:[], utility:[]};
  for (const event of events) {
    if (event.event === 'player_death') tracks.kills.push(event);
    else if (timelineNames.has(event.event)) tracks.bomb.push(event);
    else if (utilityNames.has(event.event)) tracks.utility.push(event);
  }
  for (const rail of timeline.querySelectorAll('[data-event-track]')) {
    renderEventMarkers(rail, tracks[rail.dataset.eventTrack], options);
  }
}

function renderEventMarkers(rail, events, {
  duration, timeForTick, onSeek, matched, playerId, spacing = 7,
}) {
  const lanes = [];
  const buttons = events.sort((a, b) => a.tick - b.tick).flatMap(event => {
      const seconds = timeForTick(event.tick);
      if (!(duration > 0 && seconds >= 0 && seconds <= duration)) return [];
      const position = seconds / duration * 100;
      let lane = lanes.findIndex(last => position - last >= spacing);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = position;

      const {attacker_id, player_id, assister_id} = event;
      const players = event.event === 'player_death' && attacker_id != null && player_id != null
        ? ` · P${attacker_id} → P${player_id}` : '';
      const assist = event.event === 'player_death' && assister_id != null ? ` · Assist P${assister_id}` : '';
      const role = event.event === 'player_death' && playerId != null
        ? player_id === playerId ? 'death' : attacker_id === playerId ? 'kill' : '' : '';
      const title = role === 'death' ? 'POV death' : role === 'kill' ? 'POV kill' : eventNames.get(event.event);
      const label = `${title}${players}${assist} · ${seconds.toFixed(1)}s`;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.event = event.event;
      if (role) button.dataset.povRole = role;
      button.toggleAttribute('data-matched', event.tick === matched?.tick && event.event === matched?.event);
      button.toggleAttribute('data-assist', Boolean(assist));
      button.title = label;
      button.setAttribute('aria-label', label);
      button.style.setProperty('--position', `${position}%`);
      button.style.setProperty('--lane', lane);
      button.onclick = () => onSeek(Math.max(0, seconds - 1));
      return [button];
    });
  rail.replaceChildren(...buttons);
  rail.style.setProperty('--lanes', Math.max(1, lanes.length));
}

let releaseEventIndex;
let releaseUtilityIndex;
export async function releaseRoundEvents(matchId, round) {
  releaseEventIndex ??= fetch('data/round-events-1k.json').then(response => response.json()).catch(() => null);
  const index = await releaseEventIndex;
  const match = index?.matches[matchId];
  if (!match) return null;
  return (match[round] ?? []).map(([tick, kind, player_id, attacker_id, assister_id]) => ({
    tick, event:index.event_types[kind], player_id, attacker_id, assister_id,
  }));
}

export async function releaseRoundUtility(matchId, round) {
  releaseUtilityIndex ??= fetch('data/search-timeline-1k.json?v=round-tracks').then(response => response.json()).catch(() => null);
  const index = await releaseUtilityIndex;
  const [players, utility] = index?.matches[matchId] ?? [];
  const events = (utility?.[round] ?? []).map(([tick, kind, player_id]) => ({
    tick, event:index.event_types[kind], player_id,
  }));
  return {players:players?.[round], events};
}
