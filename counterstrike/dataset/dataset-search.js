import {releaseRoundEvents, releaseRoundUtility, renderEventTracks, timelineNames} from './event-timeline.js?v=event-lead-in';
import {createTimelineZoom} from './timeline-zoom.js?v=smooth-timeline';
import {drawVideoHUD, weaponName} from '../shared/video-hud.js';
import {requestPublicSearch} from './public-search.js?v=direct';
import {loadRelease, releaseOrder, releases} from './release-metadata.js?v=release-01k';

const panel = document.querySelector('#dataset-search');
const form = panel.querySelector('form');
const input = form.elements.namedItem('text');
const submit = form.querySelector('button');
const results = panel.querySelector('[data-search-results]');
const status = panel.querySelector('[data-search-status]');
const details = panel.querySelector('[data-search-details]');
const queryCode = details.querySelector('code');
const queryTokens = new RegExp([
  String.raw`(?<c>--[^\n]*|/\*[\s\S]*?\*/)`,
  String.raw`(?<s>'(?:''|[^'])*'|"(?:\\.|""|[^"\\])*")`,
  String.raw`(?<m>\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)`,
  String.raw`(?<na>\?\d*|[:@$][a-z_]\w*)`,
  String.raw`(?<k>\b(?:WITH|RECURSIVE|SELECT|DISTINCT|AS|FROM|JOIN|LEFT|RIGHT|INNER|OUTER|CROSS|ON|WHERE|AND|OR|NOT|IN|IS|NULL|TRUE|FALSE|BETWEEN|LIKE|EXISTS|CASE|WHEN|THEN|ELSE|END|GROUP|HAVING|ORDER|BY|ASC|DESC|LIMIT|OFFSET|UNION|ALL|OVER|PARTITION|ROWS|RANGE|INTERSECT|EXCEPT)\b)`,
  String.raw`(?<nf>\b[a-z_]\w*(?=\s*\())`,
].join('|'), 'gi');
const preview = panel.querySelector('[data-search-preview]');
const video = preview.querySelector('video');
const hud = preview.querySelector('[data-search-hud]');
const context = hud.getContext('2d');
const masks = preview.querySelector('[data-search-masks]');
const boxes = preview.querySelector('[data-search-boxes]');
const maskContext = masks.getContext('2d');
const boxContext = boxes.getContext('2d');
const layerButtons = [...preview.querySelectorAll('[data-search-layer]')];
const moments = preview.querySelector('[data-search-moments]');
const previewStatus = preview.querySelector('[data-search-preview-status]');
const download = preview.querySelector('[data-search-download]');
const downloadBar = download.querySelector('progress');
const downloadText = download.querySelector('span');
const playback = preview.querySelector('.dataset-search-playback');
const playButton = preview.querySelector('[data-search-play]');
const speedButton = preview.querySelector('[data-search-speed]');
const seek = preview.querySelector('[data-search-seek]');
const timeline = preview.querySelector('.dataset-search-timeline');
const tracks = [...timeline.querySelectorAll('[data-event-track]')];
const elapsed = preview.querySelector('[data-search-time]');
const audio = preview.querySelector('[data-search-audio]');
const fullscreen = preview.querySelector('[data-search-fullscreen]');
const api = ['localhost', '127.0.0.1'].includes(location.hostname) ? `http://${location.hostname}:18993` : null;
const searchOrder = ['tiny', ...releaseOrder];
const membership = new Map();
const subsetPicker = panel.querySelector('[data-search-subsets]');
const subsetCheckboxes = new Map();
let selectedSubsets = new Set(searchOrder);
let lastPlan;
let queryQueue = Promise.resolve();
let searchRequest, clipRequest;
let hudData, hudFrame;
let selectedClip;
const overlays = {
  hud:{enabled:true, canvas:hud},
  masks:{enabled:false, canvas:masks},
  boxes:{enabled:false, canvas:boxes},
};
const speeds = [1, 1.5, 2, 3, 4, .5];
let speedIndex = 0;
let weaponNames = {};
loadRelease('1k').then(data => { weaponNames = data.weapon_names; }).catch(() => {});
const tickRate = 64;
let markerData;
const timelineZoom = createTimelineZoom(playback, {
  viewport: timeline,
  seek,
  video,
  onZoom() { if (markerData) showMarkers(...markerData); },
});

function togglePlayback() {
  if (playback.inert) return;
  if (video.paused) video.play().catch(() => {});
  else video.pause();
}

function updatePlayButton() {
  const label = video.paused ? 'Play' : 'Pause';
  playButton.setAttribute('aria-label', label);
  playButton.title = label;
}

playButton.onclick = togglePlayback;
speedButton.onclick = () => {
  speedIndex = (speedIndex + 1) % speeds.length;
  const rate = speeds[speedIndex];
  video.playbackRate = rate;
  speedButton.textContent = `${rate}×`;
  speedButton.setAttribute('aria-label', `Playback speed ${rate}×`);
};
video.onclick = togglePlayback;
for (const event of ['play', 'pause', 'ended']) video.addEventListener(event, updatePlayButton);
video.addEventListener('timeupdate', updateTimeline);
video.addEventListener('seeked', () => drawOverlays(video.currentTime));
if (!video.requestVideoFrameCallback) video.addEventListener('timeupdate', () => drawOverlays(video.currentTime));
seek.oninput = () => seekClip(seek.valueAsNumber);
audio.onclick = () => { video.muted = !video.muted; };
video.addEventListener('volumechange', () => { audio.setAttribute('aria-pressed', String(video.muted)); });
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = () => {
  const change = document.fullscreenElement ? document.exitFullscreen() : preview.requestFullscreen();
  change.catch(() => {});
};

function clipTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function updateTimeline() {
  if (!(video.duration > 0 && Number.isFinite(video.duration))) return;
  const current = video.currentTime;
  timelineZoom.update(current);
  const label = `${clipTime(current)} / ${clipTime(video.duration)}`;
  if (elapsed.textContent !== label) {
    elapsed.textContent = label;
    seek.setAttribute('aria-valuetext', label);
  }
}

function drawOverlays(time) {
  if (!hudData || !context) return;
  const {media, hit} = hudData;
  const frame = Math.min(media.frames - 1, Math.max(0, Math.floor(time * media.fps + 1e-6)));
  if (!masks.hidden) drawMasks(frame);
  if (!boxes.hidden) {
    boxContext.clearRect(0, 0, boxes.width, boxes.height);
    boxContext.font = '600 19px Rajdhani, sans-serif';
    boxContext.lineWidth = 2;
    for (const [id, x1, y1, x2, y2] of overlays.boxes.data.boxes[frame] ?? []) {
      const label = `P${String(id).padStart(2, '0')}`;
      boxContext.strokeStyle = '#a7d4f5';
      boxContext.strokeRect(x1, y1, x2 - x1, y2 - y1);
      boxContext.fillStyle = '#081019';
      boxContext.fillRect(x1, Math.max(0, y1 - 20), 36, 20);
      boxContext.fillStyle = '#a7d4f5';
      boxContext.fillText(label, x1 + 3, Math.max(15, y1 - 4));
    }
  }
  if (hud.hidden) return;
  const atFrame = fields => Object.fromEntries(Object.entries(fields).map(([key, values]) => [key, values[frame]]));
  drawVideoHUD(context, atFrame(media.actions), atFrame(media.states), {
    mapName: hit.map, pov: media.pov, team: media.team, round: hit.round_idx + 1,
    weapons: weaponNames, events: media.events, elapsed: time,
  });
}

function drawHUDFrame(_, frame) {
  drawOverlays(frame.mediaTime);
  if (hudData) hudFrame = video.requestVideoFrameCallback(drawHUDFrame);
}

function drawMasks(frame) {
  const {labels, colors, image} = overlays.masks.data;
  const length = masks.width * masks.height;
  const start = frame * length;
  const pixels = new Uint32Array(image.data.buffer);
  for (let index = 0; index < length; index++) pixels[index] = colors[labels[start + index]];
  maskContext.putImageData(image, 0, 0);
}

async function loadMasks(media, signal) {
  const response = await fetch(new URL(media.url, media.apiOrigin), {signal});
  if (!response.ok || !response.body) throw new Error('Masks unavailable');
  const raw = response.body.pipeThrough(new DecompressionStream('gzip'));
  const labels = new Uint8Array(await new Response(raw).arrayBuffer());
  if (labels.length !== media.width * media.height * media.frames) throw new Error('Masks unavailable');
  masks.width = media.width;
  masks.height = media.height;
  const palette = new Uint8ClampedArray(4 * media.palette.length);
  media.palette.forEach((rgb, id) => palette.set([...rgb, id ? 122 : 0], 4 * id));
  return {labels, colors:new Uint32Array(palette.buffer), image:maskContext.createImageData(media.width, media.height)};
}

function seekClip(seconds) {
  video.currentTime = seconds;
  updateTimeline();
  timelineZoom.update(video.currentTime, true);
}

function showMarkers(events, hit, offset, playerId) {
  if (!Number.isFinite(offset) || !(video.duration > 0)) return;
  markerData = [events, hit, offset, playerId];
  const knownMatch = events.some(event => event.tick === hit.tick && event.event === hit.event);
  const clipEvents = !knownMatch && timelineNames.has(hit.event) ? [...events, {tick:hit.tick, event:hit.event}] : events;
  renderEventTracks(timeline, clipEvents, {
    duration: video.duration,
    timeForTick: tick => (tick - hit.tick) / tickRate + offset,
    onSeek(seconds) {
      seekClip(seconds);
      if (video.paused) togglePlayback();
    },
    matched: hit,
    playerId,
    spacing: 7 / timelineZoom.scale,
  });
}

async function loadMarkers(hit, media, signal) {
  showMarkers(media.events ?? [], hit, media.time, media.player_id);
  if (media.shard) return;
  if (!Number.isFinite(media.time)) return;
  const [events, utility] = await Promise.all([
    releaseRoundEvents(hit.match_id, hit.round_idx),
    releaseRoundUtility(hit.match_id, hit.round_idx),
  ]);
  if (signal.aborted) return;
  const player = utility.players?.[Number(hit.clip_id.split('/').at(-1))];
  showMarkers([...(events ?? media.events ?? []), ...utility.events], hit, media.time, player);
}

function readRoute() {
  const params = new URLSearchParams(location.search);
  input.value = params.get('search_q') ?? input.defaultValue;
  const savedFilters = new URLSearchParams();
  for (const name of ['event', 'map', 'site', 'weapon', 'distance', 'smoke', 'sequence', 'kill_by', 'within_seconds', 'held_weapon', 'held_by']) {
    const value = params.get('search_' + name);
    if (value != null) savedFilters.set(name, value);
  }
  return savedFilters;
}

function mapName(map) {
  if (map === 'de_dust2') return 'Dust II';
  const name = map.replace(/^de_/, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

async function request(path, params, signal, payload) {
  const timeout = path === 'event-preview' ? 20000 : 240000;
  const options = {};
  if (payload) {
    options.method = 'POST';
    options.headers = {'Content-Type':'application/json'};
    options.body = JSON.stringify(payload);
  }
  const suffix = params ? '?' + params : '';
  const route = `/api/${path}${suffix}`;
  const response = api
    ? await fetch(api + route, {...options, signal:AbortSignal.any([signal, AbortSignal.timeout(timeout)])})
    : await requestPublicSearch(route, options, signal, timeout);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error || 'Search unavailable');
  body.apiOrigin = new URL(response.url).origin;
  return body;
}

async function waitForPreview(hit, signal, layer) {
  const params = new URLSearchParams({clip:hit.clip_id, tick:hit.tick});
  if (layer) params.set('layer', layer);
  for (let attempt = 0; attempt < 55 && !signal.aborted; attempt++) {
    const media = await request('event-preview', params, signal);
    if (media.state !== 'preparing') return media;
    await new Promise(resolve => setTimeout(resolve, attempt < 3 ? 350 : 1250));
  }
  throw new Error(layer ? 'Overlay unavailable' : 'Clip preparation timed out. Select the result to retry.');
}

function requestQuery(path, params, signal, payload) {
  // A superseded query can finish on the server before the next scope starts.
  const pending = queryQueue.then(() => {
    signal.throwIfAborted();
    return request(path, params, AbortSignal.timeout(240000), payload);
  });
  queryQueue = pending.catch(() => {});
  return pending;
}

function syncLayerControls() {
  for (const button of layerButtons) {
    const name = button.dataset.searchLayer;
    const layer = overlays[name];
    button.disabled = !selectedClip || !hudData || Boolean(layer.error);
    button.setAttribute('aria-pressed', String(layer.enabled && !button.disabled));
    if (layer.loading) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    button.title = layer.error || (layer.loading ? 'Loading overlay…' : '');
    layer.canvas.hidden = !hudData || !layer.enabled || (name !== 'hud' && !layer.data);
  }
}

for (const button of layerButtons) {
  button.onclick = () => {
    const name = button.dataset.searchLayer;
    const layer = overlays[name];
    layer.enabled = !layer.enabled;
    syncLayerControls();
    drawOverlays(video.currentTime);
    if (name !== 'hud' && layer.enabled) requestLayer(name);
  };
}

async function requestLayer(name) {
  const layer = overlays[name];
  if (layer.loading || layer.data || !selectedClip) return;
  const signal = clipRequest.signal;
  layer.loading = true;
  syncLayerControls();
  try {
    const media = await waitForPreview(selectedClip, signal, name);
    if (signal.aborted) return;
    const data = name === 'masks' && media.url ? await loadMasks(media, signal) : media.boxes ? media : null;
    if (signal.aborted) return;
    if (!data) throw new Error('Overlay unavailable for this clip');
    layer.data = data;
  } catch (error) {
    if (!signal.aborted) layer.error = error.message;
  } finally {
    if (!signal.aborted) {
      layer.loading = false;
      syncLayerControls();
      drawOverlays(video.currentTime);
    }
  }
}

function clearPreview() {
  clipRequest?.abort();
  previewStatus.textContent = '';
  download.inert = true;
  playback.inert = true;
  markerData = null;
  hudData = null;
  selectedClip = null;
  for (const layer of Object.values(overlays)) {
    layer.data = layer.error = null;
    layer.loading = false;
  }
  syncLayerControls();
  if (hudFrame != null) video.cancelVideoFrameCallback(hudFrame);
  hudFrame = undefined;
  for (const track of tracks) track.replaceChildren();
  video.onloadedmetadata = null;
  video.onerror = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function openResult(hit, button, weaponName) {
  moments.replaceChildren();
  const sequence = hit.event === 'plant_two_kills' || hit.moments?.length > 1;
  moments.hidden = !sequence;
  if (!sequence) {
    openClip(hit, button);
    return;
  }

  const actions = hit.moments?.map(moment => ({...moment, name:momentName(moment)})) ?? [
    {tick:hit.plant_tick, clip_id:hit.plant_clip_id, name:'Plant', event:'bomb_planted'},
    {tick:hit.first_kill_tick, clip_id:hit.first_kill_clip_id, name:'Kill 1', event:'player_death'},
    {tick:hit.second_kill_tick, clip_id:hit.second_kill_clip_id, name:'Kill 2', event:'player_death'},
  ];
  const evidence = hit.held_weapon_id ? {tick:hit.tick, clip_id:hit.clip_id, name:`${weaponName} in hand`} : null;
  if (evidence) actions.push(evidence);
  function play(action, index) {
    [...moments.children].forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
    openClip({match_id:hit.match_id, map:hit.map, round_idx:hit.round_idx, ...action}, button);
  }
  for (const [index, action] of actions.entries()) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = action.name;
    control.onclick = () => play(action, index);
    moments.append(control);
  }
  play(evidence ?? actions[0], evidence ? actions.length - 1 : 0);
}

function momentName(moment) {
  const weapon = moment.weapon_id ? weaponName(moment.weapon_id, weaponNames) : '';
  const event = timelineNames.get(moment.event) ?? (moment.event === 'weapon_fire'
    ? weapon ? `${weapon} fired` : 'Shot fired'
    : moment.event.replaceAll('_', ' ').replace(/^./, first => first.toUpperCase()));
  return moment.health == null ? event : `${event} · ${moment.health} HP`;
}

function showDownloadProgress(label, percent) {
  download.inert = false;
  if (percent) downloadBar.value = percent;
  else downloadBar.removeAttribute('value');
  downloadText.textContent = label;
}

function updateClipDownload() {
  let bufferedSeconds = 0;
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) bufferedSeconds += ranges.end(i) - ranges.start(i);
  const percent = Number.isFinite(video.duration) && video.duration > 0
    ? Math.min(100, Math.floor(bufferedSeconds / video.duration * 100))
    : 0;
  download.inert = Boolean(video.error) || video.ended || percent === 100
    || (video.readyState >= video.HAVE_FUTURE_DATA && video.networkState !== video.NETWORK_LOADING);
  if (download.inert) return;
  showDownloadProgress(percent > 0 ? `Buffered ${percent}%` : 'Downloading clip…', percent);
}

async function openClip(hit, button) {
  clearPreview();
  clipRequest = new AbortController();
  const signal = clipRequest.signal;
  for (const item of results.children) item.setAttribute('aria-pressed', String(item === button));
  downloadBar.setAttribute('aria-label', 'Clip buffer');
  video.preload = hit.preview ? 'auto' : 'metadata';
  video.onerror = () => {
    playback.inert = true;
    download.inert = true;
    previewStatus.textContent = 'Playback unavailable';
  };
  function playPreview(src, media) {
    for (const event of ['loadstart', 'progress', 'loadedmetadata', 'canplay', 'waiting', 'playing', 'suspend', 'ended']) {
      video.addEventListener(event, updateClipDownload, {signal});
    }
    video.onloadedmetadata = () => {
      if (signal.aborted) return;
      timelineZoom.setDuration(video.duration);
      updateTimeline();
      updatePlayButton();
      playback.inert = false;
      timelineZoom.update(video.currentTime, true);
      loadMarkers(hit, media, signal);
      if (media.actions && media.states && context) {
        hudData = {media, hit};
        selectedClip = hit;
        syncLayerControls();
        drawOverlays(video.currentTime);
        for (const name of ['masks', 'boxes']) if (overlays[name].enabled) requestLayer(name);
        if (video.requestVideoFrameCallback) hudFrame = video.requestVideoFrameCallback(drawHUDFrame);
      }
      video.play().catch(() => {});
    };
    function loadVideo() {
      video.src = src;
      video.playbackRate = speeds[speedIndex];
      previewStatus.textContent = '';
      updateClipDownload();
    }
    if (hit.preview) {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || signal.aborted) return;
        observer.disconnect();
        loadVideo();
      });
      observer.observe(preview);
      signal.addEventListener('abort', () => observer.disconnect(), {once:true});
    } else loadVideo();
  }
  if (hit.preview) {
    playPreview(new URL(hit.preview.url, import.meta.url).href, hit.preview);
    return;
  }

  const started = performance.now();
  downloadBar.setAttribute('aria-label', 'Preparing clip');
  showDownloadProgress('Preparing clip…');
  const elapsedTimer = setInterval(() => {
    if (!signal.aborted) showDownloadProgress(`Preparing clip… ${Math.floor((performance.now() - started) / 1000)}s`);
  }, 1000);
  try {
    const preparation = AbortSignal.any([signal, AbortSignal.timeout(75000)]);
    const media = await waitForPreview(hit, preparation);
    if (signal.aborted) return;
    if (!media.url) throw new Error('Clip unavailable');
    downloadBar.setAttribute('aria-label', 'Clip buffer');
    playPreview(new URL(media.url, media.apiOrigin).href, media);
  } catch (error) {
    if (!signal.aborted) {
      download.inert = true;
      previewStatus.textContent = error.name === 'TimeoutError'
        ? 'Clip preparation timed out. Select the result to retry.'
        : error.message;
    }
  } finally {
    clearInterval(elapsedTimer);
  }
}

function showRawQuery(sql, params) {
  const text = sql + '\n\nParameters: ' + JSON.stringify(params);
  const highlighted = document.createDocumentFragment();
  let position = 0;
  for (const match of text.matchAll(queryTokens)) {
    highlighted.append(text.slice(position, match.index));
    const token = document.createElement('span');
    token.className = Object.keys(match.groups).find(name => match.groups[name] !== undefined);
    token.textContent = match[0];
    highlighted.append(token);
    position = match.index + match[0].length;
  }
  highlighted.append(text.slice(position));
  queryCode.replaceChildren(highlighted);
}

function isCachedExample(text) {
  return text.trim().toLowerCase().replace(/\s+/g, ' ') === input.defaultValue.toLowerCase();
}

function renderResults(response, hits) {
  showRawQuery(response.sql, response.params);
  details.inert = false;
  status.textContent = hits.length ? '' : 'No results in the selected subsets';
  results.replaceChildren(...hits.map(hit => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    const title = document.createElement('strong');
    title.textContent = `${mapName(hit.map)} · R${hit.round_idx} · P${String(hit.pov).padStart(2, '0')}`;
    const detail = document.createElement('small');
    detail.textContent = hit.event === 'plant_two_kills'
      ? `Plant → two kills · ${((hit.second_kill_tick - hit.plant_tick) / 64).toFixed(1)}s`
      : hit.moments ? hit.moments.map(momentName).join(' → ')
      : hit.match_id + ' · tick ' + hit.tick.toLocaleString();
    const scope = document.createElement('small');
    scope.textContent = hit.subsets.map(subset => releases[subset].name.replace('CounterStrike-', 'CS-')).join(' · ');
    button.append(title, detail, scope);
    const weapon = response.filters?.held_weapon ?? (hit.held_weapon_id === 1 ? 'deagle' : 'Weapon');
    const weaponName = weapon.charAt(0).toUpperCase() + weapon.slice(1);
    button.onclick = () => openResult(hit, button, weaponName);
    return button;
  }));
  if (results.firstElementChild) results.firstElementChild.click();
  else {
    clearPreview();
    moments.hidden = true;
  }
}

function roundsFor(subset) {
  if (!membership.has(subset)) {
    membership.set(subset, loadRelease(subset).then(release =>
      new Map(release.matches.map(([match, , rounds]) => [match, new Set(rounds)]))));
  }
  return membership.get(subset);
}

async function scopedHits(response, selected) {
  const available = response.subsets ?? searchOrder;
  const scopes = selected.filter(subset => available.includes(subset));
  const rounds = await Promise.all(scopes.map(roundsFor));
  return response.results.flatMap(hit => {
    const subsets = scopes.filter((subset, i) => rounds[i].get(hit.match_id)?.has(hit.round_idx));
    return subsets.length ? [{...hit, subsets}] : [];
  });
}

function setAnimatedStatus(label) {
  const dots = document.createElement('span');
  dots.className = 'search-loading-dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.innerHTML = '<span>.</span><span>.</span><span>.</span>';
  status.replaceChildren(label, dots);
}

async function search(text, savedFilters, seedOnly = false) {
  searchRequest?.abort();
  searchRequest = null;
  const selected = searchOrder.filter(subset => selectedSubsets.has(subset));
  submit.disabled = selected.length === 0;
  if (!selected.length) {
    status.textContent = 'Select a subset to search';
    return;
  }

  searchRequest = new AbortController();
  const {signal} = searchRequest;
  submit.disabled = true;
  const cached = isCachedExample(text);
  setAnimatedStatus(text && !cached && lastPlan?.text !== text ? 'Generating query' : 'Searching selected subsets');
  try {
    const example = cached ? await fetch('data/default-search.json?v=low-health-galil', {signal}).then(response => {
      if (!response.ok) throw new Error('Cached preview unavailable');
      return response.json();
    }) : null;
    const params = new URLSearchParams(savedFilters);
    for (const subset of selected) params.append('subset', subset);
    let response;
    if (seedOnly && example) response = example;
    else if (example || (text && lastPlan?.text === text)) {
      response = await requestQuery('event-search', params, signal, {plan:example?.filters ?? lastPlan.plan});
    } else if (text) response = await requestQuery('event-search/generate', params, signal, {text});
    else response = await requestQuery('event-search', params, signal);

    if (signal.aborted) return;
    if (text && response.filters?.steps) lastPlan = {text, plan:response.filters};
    const available = response.subsets ?? searchOrder;
    const hits = await scopedHits(response, selected);
    if (signal.aborted) return;

    if (example && selected.includes('1k') && !seedOnly) {
      for (const hit of hits) {
        const cachedHit = example.results.find(row => row.clip_id === hit.clip_id && row.tick === hit.tick);
        if (cachedHit) hit.preview = cachedHit.preview;
      }
    }
    renderResults(response, hits);
    if (seedOnly) status.textContent = hits.length ? 'Example result · Run to search the selected subsets' : 'Run to search the selected subsets';
    else if (selected.some(subset => !available.includes(subset))) {
      status.textContent = 'Some selected subsets are not indexed on this search server';
    }
  } catch (error) {
    if (!signal.aborted) status.textContent = error.name === 'TimeoutError' ? 'Search timed out' : error.message;
  } finally {
    if (searchRequest?.signal === signal) {
      searchRequest = null;
      submit.disabled = !selectedSubsets.size;
    }
  }
}

function saveSubsets(url) {
  const selected = searchOrder.filter(subset => selectedSubsets.has(subset));
  if (selected.length === searchOrder.length) url.searchParams.delete('search_subsets');
  else url.searchParams.set('search_subsets', selected.join(','));
}

function updateSubsetCheckboxes() {
  for (const [subset, checkbox] of subsetCheckboxes) {
    checkbox.checked = selectedSubsets.has(subset);
  }
}

for (const subset of searchOrder) {
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  label.append(checkbox, releases[subset].name);
  subsetCheckboxes.set(subset, checkbox);
  subsetPicker.append(label);
  checkbox.onchange = () => {
    if (checkbox.checked) selectedSubsets.add(subset);
    else selectedSubsets.delete(subset);
    const url = new URL(location.href);
    saveSubsets(url);
    history.replaceState(null, '', url);
    submit.disabled = Boolean(searchRequest) || !selectedSubsets.size;
  };
}

form.onsubmit = event => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || !selectedSubsets.size) return;
  const url = new URL(location.href);
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('search_')) url.searchParams.delete(key);
  }
  saveSubsets(url);
  url.searchParams.set('search_q', text);
  url.hash = panel.id;
  if (url.href !== location.href) history.pushState(null, '', url);
  search(text);
};

function restoreSearch() {
  const params = new URLSearchParams(location.search);
  const saved = params.get('search_subsets');
  selectedSubsets = saved == null ? new Set(searchOrder) : new Set(saved.split(',').filter(subset => searchOrder.includes(subset)));
  updateSubsetCheckboxes();
  const filters = readRoute();
  if (filters.has('event')) search('', filters);
  else if (params.has('search_q')) search(input.value);
  else search(input.value, undefined, true);
}
window.addEventListener('popstate', restoreSearch);
restoreSearch();
