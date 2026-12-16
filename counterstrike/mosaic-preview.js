import {recentSelection} from './shared/input-overlay.js?v=lazy-update';
import {readRecords} from './shared/npy.js';
import {mosaicClipIndex, coreReleaseCell} from './mosaic-layout.js';
import {siteVideo} from './shared/site-media.js';

const assetURL = (path, dataset = '10k') => new URL(`cs${dataset}/${path}`, import.meta.url).href;
const manifestRequests = new Map();
const records = new Map();
let active, popup, stage, video, hud, loading;
let openTimer, closeTimer, frameRequest;
let request = 0;
let lastFrame = -1;

function setLoadingText(message, animated = false) {
  if (!animated) {
    loading.textContent = message;
    return;
  }
  const dots = document.createElement('span');
  dots.className = 'mosaic-loading-dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.innerHTML = '<span>.</span><span>.</span><span>.</span>';
  loading.replaceChildren(message, dots);
}

function loadManifest(dataset = '10k', staged = false) {
  const path = assetURL(staged ? `data/mosaic-stages.json?v=${dataset}` : 'data/mosaic-previews.json', dataset);
  if (!manifestRequests.has(path)) manifestRequests.set(path, fetch(path).then(response => {
    if (!response.ok) throw Error('Preview catalog could not be loaded.');
    return response.json();
  }).catch(error => {manifestRequests.delete(path); throw error;}));
  return manifestRequests.get(path);
}

async function readArray(path, dataset) {
  path = assetURL(path, dataset);
  if (!records.has(path)) {
    const promise = fetch(path).then(response => {
      if (!response.ok) throw Error('Labels could not be loaded.');
      return response.arrayBuffer();
    }).then(buffer => readRecords(buffer)).catch(error => { records.delete(path); throw error; });
    records.set(path, promise);
    if (records.size > 16) records.delete(records.keys().next().value);
  }
  return records.get(path);
}

function initialize() {
  if (popup) return;
  popup = document.createElement('section');
  popup.className = 'mosaic-preview';
  popup.hidden = true;
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'Gameplay with recorded actions and player state');
  popup.innerHTML = `<div class="stage mosaic-preview-stage" data-loading><video muted playsinline loop preload="auto"></video><p class="mosaic-preview-loading" role="status"></p></div>`;
  document.body.append(popup);
  stage = popup.querySelector('.mosaic-preview-stage');
  video = popup.querySelector('video');
  video.muted = true;
  loading = popup.querySelector('.mosaic-preview-loading');
  setLoadingText('Loading', true);
  video.addEventListener('timeupdate', update);
  video.addEventListener('seeked', update);
  video.addEventListener('play', tick);
  video.addEventListener('pause', cancelFrame);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active) { const surface = active.surface; close(); surface.focus({preventScroll: true}); }
  });
  document.addEventListener('pointerdown', event => {
    if (active && !popup.contains(event.target) && !active.surface.contains(event.target)) close();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
  window.addEventListener('scroll', () => { if (active) close(); }, {passive: true});
  window.addEventListener('resize', close);
}

function update(_, metadata) {
  if (!active?.actions || popup.hidden) return;
  const frame = Math.min(active.actions.count - 1, Math.floor((metadata?.mediaTime ?? video.currentTime) * active.clip.fps));
  if (frame === lastFrame) return;
  lastFrame = frame;
  hud.update(active.actions.frame(frame), active.states.frame(frame), {...recentSelection(active.actions,frame),elapsed: active.clip.start_seconds + (metadata?.mediaTime ?? video.currentTime), weapons: active.weapons, pov:active.clip.pov_idx, rosterPath:active.clip.roster_path, round:active.clip.round_idx, matchId:active.clip.match_id, sampleKey:active.clip.sample_key,team:active.clip.team,mapName:active.clip.map_name,roundClock:active.clip.round_clock,events:active.clip.events||[]});
  popup.dataset.frame = frame;
}

function cancelFrame() {
  if (frameRequest == null) return;
  if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(frameRequest);
  else cancelAnimationFrame(frameRequest);
  frameRequest = null;
}

function tick(_, metadata) {
  cancelFrame();
  if (!active || video.paused || popup.hidden) return;
  update(_, metadata);
  frameRequest = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
}

function close() {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  request++;
  cancelFrame();
  if (!active) return;
  const previous = active;
  active = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  popup.hidden = true;
  previous.surface.setAttribute('aria-expanded', 'false');
  previous.onActive(false);
}

function queueClose() {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  closeTimer = setTimeout(close, 240);
}

function tileAt(surface, point) {
  const rect = surface.getBoundingClientRect();
  const columns = Number(surface.dataset.columns || 1);
  const rows = Number(surface.dataset.rows || 1);
  const cellWidth = rect.width / columns, cellHeight = rect.height / rows;
  const corner = surface.dataset.anchor === 'lower-left';
  const originX = corner ? 0 : (rect.width - cellWidth) / 2;
  const originY = corner ? rect.height - cellHeight : (rect.height - cellHeight) / 2;
  const column = Math.floor((point.x - rect.left - originX) / cellWidth);
  const row = Math.floor((point.y - rect.top - originY) / cellHeight);
  const atlas = Number(surface.dataset.atlasGrid);
  if (atlas) {
    const x = column + Math.floor(atlas / 2);
    const y = row + Math.floor(atlas / 2);
    return x < 0 || y < 0 || x >= atlas || y >= atlas ? null : {index:y * atlas + x, dataset:surface.dataset.previewDataset || '10k', atlas};
  }
  const centered = Boolean(surface.closest('[data-center-journey]'));
  const core = surface.dataset.mixedDatasets === 'true' && (centered ? coreReleaseCell(column, row) : column >= 0 && column < 9 && row <= 0 && row > -7);
  const dataset = core ? '1k' : surface.dataset.previewDataset || '10k';
  const index = !centered && row === 0 && column === 0 ? 'featured' : mosaicClipIndex(column, row, corner, centered);
  return index === null ? null : {index, dataset};
}

async function open(surface, point, onActive) {
  if (surface.dataset.previewReady !== 'true') return;
  const bounds = surface.getBoundingClientRect();
  if (point.x < bounds.left || point.x > bounds.right || point.y < bounds.top || point.y > bounds.bottom) return;
  initialize();
  const tile = tileAt(surface, point);
  if (tile === null) {
    close();
    return;
  }
  const {index, dataset} = tile;
  if (active?.surface === surface && active.index === index && active.dataset === dataset) return;
  close();
  const id = ++request;
  active = {surface, index, dataset, onActive};
  onActive(true);
  surface.setAttribute('aria-expanded', 'true');
  popup.hidden = false;
  if (hud) hud.hidden = true;
  stage.setAttribute('data-loading', '');
  loading.hidden = false;
  setLoadingText('Loading', true);
  const width = Math.min(tile.atlas ? 400 : 720, innerWidth - 24);
  const height = width * 9 / 16;
  popup.style.width = `${width}px`;
  popup.style.left = `${Math.max(12, Math.min(innerWidth - width - 12, point.x + 20))}px`;
  popup.style.top = `${Math.max(12, Math.min(innerHeight - height - 12, point.y - height / 2))}px`;
  try {
    const manifest = await loadManifest(dataset, Boolean(tile.atlas));
    if (id !== request) return;
    const clip = index === 'featured' ? manifest.featured : manifest.clips[index];
    // Fetch media and labels together: a distant server should not delay video behind labels.
    active.clip = clip;
    popup.dataset.sample = clip.sample_key;
    const source = tile.atlas ? `media/hover-sharp/${clip.match}.mp4` : clip.video;
    const url = assetURL(source, tile.atlas ? clip.previewDataset ?? '10k' : dataset);
    video.onloadeddata = () => {
      if (id === request) {
        loading.hidden = true;
        stage.removeAttribute('data-loading');
      }
    };
    video.src = dataset === '1k' ? siteVideo(url) : url;
    video.currentTime = 0;
    const playback = video.play().catch(error => {
      if (id === request) { loading.hidden = false; stage.setAttribute('data-loading', ''); setLoadingText(error.message); }
    });
    if (!clip.actions || !clip.states) return;
    const [actions, states] = await Promise.all([readArray(clip.actions, dataset), readArray(clip.states, dataset)]);
    if (actions.count !== states.count) throw Error('Action and state frames do not match.');
    if (id !== request) return;
    if (!hud) {
      hud = document.createElement('input-overlay');
      hud.hidden = true;
      loading.before(hud);
    }
    Object.assign(active, {clip: {...clip, roster_path: clip.roster_path ? assetURL(clip.roster_path, dataset) : null}, actions, states, weapons: manifest.weapons});
    lastFrame = -1;
    hud.hidden = false;
    update();
    await playback;
  } catch (error) {
    if (id === request) { loading.hidden = false; stage.setAttribute('data-loading', ''); setLoadingText(error.message); }
  }
}

export function attachMosaicPreview(surface, onActive) {
  // Warm the tiny catalog while the intro plays, before the first hover.
  loadManifest(surface.dataset.previewDataset || '10k', Boolean(surface.dataset.atlasGrid)).catch(() => {});
  if (surface.dataset.mixedDatasets === 'true') loadManifest('1k').catch(() => {});
  surface.removeAttribute('aria-hidden');
  surface.setAttribute('role', 'button');
  surface.setAttribute('tabindex', '-1');
  surface.setAttribute('aria-disabled', 'true');
  surface.setAttribute('aria-label', 'Gameplay mosaic. After the zoom finishes, hover or tap a tile for a preview. Press Enter to preview.');
  surface.setAttribute('aria-haspopup', 'dialog');
  surface.setAttribute('aria-expanded', 'false');
  const point = event => ({x: event.clientX, y: event.clientY});
  surface.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || surface.dataset.previewReady !== 'true') return;
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    openTimer = setTimeout(() => open(surface, point(event), onActive), 60);
  });
  surface.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') queueClose(); });
  surface.addEventListener('click', event => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    open(surface, point(event), onActive);
  });
  surface.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    const rect = surface.getBoundingClientRect();
    open(surface, {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2}, onActive);
  });
}
