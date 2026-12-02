import {weaponName} from '../shared/video-hud.js';
import {siteVideo} from '../shared/site-media.js';
import {releaseMetadata} from './release-metadata.js?v=nuke-floors';
import {RoundPlayer, previewOrigin} from './round-player.js?v=pov-ids';
import {CloudRoundLayers} from './cloud-round-layers.js?v=pov-audio-sync';
import {releaseRoundEvents, releaseRoundUtility, renderEventTracks} from './event-timeline.js?v=event-lead-in';
import {createTimelineZoom} from './timeline-zoom.js?v=round-controls';
import {createMatchPicker} from './match-picker.js?v=round-skeleton';
import {createTrajectoryReveal} from './trajectory-reveal.js?v=tiny-nuke-floors';
import {createMapAreas} from './map-areas.js?v=tiny-heatmap-crossfade';
import {createFeaturePoses} from './feature-poses.js?v=clearer-layers';

const viewer = document.querySelector('.release-viewer');
const select = name => viewer.querySelector(`[data-${name}]`);
const number = new Intl.NumberFormat('en', {maximumFractionDigits: 1});
const formatHours = seconds => number.format(Math.floor(seconds / 3600));
const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const api = ['localhost', '127.0.0.1'].includes(location.hostname) ? previewOrigin : null;
const localOptions = api ? new URLSearchParams(location.search) : new URLSearchParams();
const cloudPilot = api && localOptions.get('preview') !== 'legacy'
  ? readJSON('data/cloudfront-preview-pilot.json').then(pilot => {
    const connection = document.createElement('link');
    connection.rel = 'preconnect';
    connection.href = new URL(pilot.base).origin;
    connection.crossOrigin = 'anonymous';
    document.head.append(connection);
    return pilot;
  }).catch(() => null)
  : Promise.resolve(null);
const releasePreviewBase = 'https://d139mm4b1v05x9.cloudfront.net/releases/cs-1k-v0/v1/';
const releasePreviewMatches = new Map();
const requestedSubset = new URLSearchParams(location.search).get('subset');
const tiny = requestedSubset === 'tiny' || (requestedSubset == null && location.hash === '#tiny');
const subset = tiny ? 'tiny' : '1k';
for (const link of document.querySelectorAll('[data-viewer-subset]')) {
  if (link.dataset.viewerSubset === subset) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
}
document.getElementById('tiny').hidden = !tiny;
select('release-totals').setAttribute('aria-label', tiny ? 'CounterStrike-Tiny totals' : 'CS-1K release totals');
const pageSize = 48;
async function readJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return response.json();
}

const weaponColors = ['#66b4ff', '#ff9b63', '#6ee2ae', '#bd9aff', '#f0ce6a', '#64d4e6', '#ef8ab2', '#9bd486', '#90a6fc', '#da93d4', '#aa9df7', '#76d1b0'];
const weaponPreviewIds = {
  T: new Set([
    1, 2, 3, 4, 7, 8, 9, 10, 11, 13, 16, 17, 19, 23, 24, 25, 27, 29, 30,
    31, 32, 33, 34, 36, 39, 40, 42, 43, 44, 45, 46, 47, 48, 49, 60, 61, 63, 64,
  ]),
  CT: new Set([
    1, 2, 3, 4, 7, 8, 9, 10, 13, 16, 17, 19, 23, 24, 25, 27, 30, 31,
    32, 33, 34, 35, 36, 40, 42, 43, 44, 45, 46, 47, 48, 60, 61, 63, 64,
  ]),
};
const mapColors = {
  de_ancient: '#8acd9c', de_anubis: '#e8bf79', de_cache: '#92b5ed', de_dust2: '#efa477',
  de_inferno: '#ec9296', de_mirage: '#c3a5ed', de_nuke: '#78c9cc', de_overpass: '#c5cc86',
};
const video = select('round-video');
const roundStage = video.closest('.viewer-round-stage');
const loadingPreview = 'Loading preview…';
const canvas = select('round-canvas');
const context = canvas.getContext('2d');
const seek = select('seek');
const roundTimeline = viewer.querySelector('.viewer-round-timeline');
const roundTracks = [...roundTimeline.querySelectorAll('[data-event-track]')];
const roundControls = select('player-controls');
const roundPlaybackControls = roundControls.querySelectorAll('button:not([data-copy-round-id]), .viewer-round-timeline');
setRoundControlsReady(false);
let roundMarkerData;
const timelineZoom = createTimelineZoom(roundControls, {
  viewport: roundTimeline,
  seek,
  video,
  onZoom: drawRoundMarkers,
});
const playButton = select('play');
const matchGrid = select('matches');
const roundLookup = select('round-lookup');
const copyRoundButton = select('copy-round-id');
const copyRoundStatus = select('round-copy-status');
const matchPicker = createMatchPicker({
  grid: matchGrid, popup: select('match-preview'), labelMap, allowLocalPreviews: Boolean(api),
  cloudPreview: findCloudPreview,
  onSelect(row, index) {
    chooseMatch(row, index);
    viewer.querySelector('.viewer-round-player').scrollIntoView({block: 'nearest'});
  },
});

const opening = {
  match_id:'09a299c61d', round_idx:0, src:siteVideo('data/first-round-1k.mp4'), firstTick:5155,
  // In display order, with CT above T. Players alive at round end have no death tick.
  deathTicks:[9184, 8587, 8941, 8302, 8903, 6326, 8270, 7742, null, null],
  // First padded frame for each eliminated POV in the bundled video.
  holdFromFrames:[2063, 1764, 1941, 1621, 1922, 634, 1605, 1342, null, null],
};
const firstMatchPreview = {
  match_id: 'ad8debc375', round_idx: 0, src: siteVideo('data/first-match-round-0.mp4'), firstTick: 5755,
  // POVs 1, 2, 3, 4, 9 (CT), then 0, 5, 6, 7, 8 (T).
  deathTicks: [9131, 9172, 8986, 6981, 9098, null, 9045, null, null, null],
};
const deathIcon = new Image();
deathIcon.addEventListener('load', () => drawFrame());
deathIcon.src = new URL('../shared/assets/player-death.svg?v=outline', import.meta.url).href;
const finalFrames = new Image();
finalFrames.addEventListener('load', () => drawFrame());
finalFrames.src = new URL('data/first-round-1k-final-frames.webp', import.meta.url).href;
let data, match, round, preview, page;
let nativePlayer, nativeAudio;
let mapFilter = null;
let showMapSelection;
let generation = 0;
let frameRequest;
let refreshTimer;
let previewLabel;
let lowBandwidth = false;
let previewTimer;
let cloudLayers;
let roundRequest = 0;
let initialRoundObserver;
const layers = {hud:true, masks:false, boxes:false};
const playbackSpeeds = [1, 1.5, 2, 4, .5];
let speedIndex = 0;

function cloudPreview(matchId, roundIndex, compact = lowBandwidth, published) {
  const catalog = data?.cloudPilot;
  const pilot = published ?? (catalog?.match === matchId ? catalog : catalog?.additionalMatches?.[matchId]);
  const clip = pilot?.rounds[roundIndex];
  if (!clip) return null;
  const lite = Boolean(compact && pilot.liteBase);
  const base = lite ? pilot.liteBase : pilot.base;
  const mediaBase = !lite && pilot.mediaBase ? pilot.mediaBase : base;
  const masked = !lite && clip.masked ? new URL(clip.masked, mediaBase).href : null;
  const hoverBase = lite ? base : pilot.hoverBase ?? base;
  const query = new URLSearchParams({match:matchId, round:String(roundIndex).padStart(3, '0')});
  return {
    match_id:matchId, round_idx:roundIndex, firstTick:clip.firstTick, cloud:true, lite, hasLite:Boolean(pilot.liteBase),
    src:new URL(clip.video, mediaBase).href, masked,
    tracks:!lite && clip.tracks?.map(track => ({...track, audio:new URL(track.audio, base).href})),
    boxes:!lite && clip.boxes ? (published ? new URL(clip.boxes, base).href : `/__dev/round-preview/boxes?${query}`) : null,
    hud:!lite && clip.hud ? (published ? new URL(clip.hud, base).href : `/__dev/round-preview/hud?${query}`) : null,
    fps:pilot.fps, width:pilot.width, height:pilot.height, gap:pilot.gap,
    tileWidth:pilot.tileWidth, tileHeight:pilot.tileHeight, map:pilot.map,
    hover:new URL(clip.hover, hoverBase).href,
    poster:new URL(clip.poster, hoverBase).href,
  };
}

async function findCloudPreview(matchId, roundIndex) {
  if (localOptions.get('preview') !== 'legacy') {
    const row = data?.matches.find(entry => entry.match_id === matchId);
    if (row) {
      let entry = releasePreviewMatches.get(matchId);
      if (!entry || entry.retryAt <= Date.now()) {
        const base = new URL(`map=${row.map}/match=${matchId}/`, releasePreviewBase);
        entry = {retryAt:Infinity};
        entry.manifest = fetch(new URL('manifest.json', base), {signal:AbortSignal.timeout(3000)})
          .then(response => response.ok ? response.json() : null)
          .then(manifest => manifest?.match === matchId && manifest.map === row.map
            ? {...manifest, base:base.href} : null)
          .catch(() => null)
          .then(manifest => {
            if (!manifest) entry.retryAt = Date.now() + 15000;
            return manifest;
          });
        releasePreviewMatches.set(matchId, entry);
      }
      const published = await entry.manifest;
      if (published?.rounds[roundIndex]) return cloudPreview(matchId, roundIndex, false, published);
    }
  }
  return cloudPreview(matchId, roundIndex);
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function labelMap(name) {
  if (name === 'de_dust2') return 'Dust II';
  const short = name.replace(/^de_/, '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}

function setPressed(node, value) {
  node.setAttribute('aria-pressed', String(value));
}

function renderOverview(release) {
  const totals = [
    ['POV-hours', tiny ? (release.pov_seconds / 3600).toFixed(2) : formatHours(release.pov_seconds)],
    ['Matches', number.format(release.matches.length)],
    ['Rounds', number.format(release.rounds)],
    ['Clips', number.format(release.clips)],
  ];
  select('release-totals').replaceChildren(...totals.map(([label, value]) => {
    const cell = element('div');
    cell.append(element('dt', label), element('dd', value));
    return cell;
  }));
}

function renderPie(entries, pie, legend) {
  const total = entries.reduce((sum, entry) => sum + entry.value, 0);
  let start = 0;
  const slices = entries.map(({value, color}) => {
    const end = start + value / total * 100;
    const slice = {color, start, end};
    start = end;
    return slice;
  });
  const ring = element('span', null, 'viewer-pie-ring');
  const center = element('span', null, 'viewer-pie-center');
  const badge = element('span', null, 'viewer-pie-badge');
  center.append(badge);
  pie.replaceChildren(ring, center);
  const rows = renderLegend(entries, total, legend);
  let active;
  function highlight(index) {
    if (active === index) return;
    active = index;
    const entry = index >= 0 ? entries[index] : entries[0];
    const colors = slices.map(({color, start, end}, position) => {
      const ink = index >= 0 && position !== index ? `color-mix(in srgb, ${color} 42%, #172431)` : color;
      return `${ink} ${start}% ${end}%`;
    });
    ring.style.background = `conic-gradient(${colors.join(', ')})`;
    rows.forEach((row, position) => row.toggleAttribute('data-highlighted', index === position));
    badge.hidden = index < 0;
    badge.textContent = entry.label;
    badge.style.color = entry.color;
  }
  pie.onpointermove = event => {
    const bounds = pie.getBoundingClientRect();
    const radius = bounds.width / 2;
    const x = event.clientX - bounds.left - radius;
    const y = event.clientY - bounds.top - radius;
    const distance = Math.hypot(x, y);
    if (distance > radius) {
      highlight(rows.indexOf(document.activeElement));
      return;
    }
    if (distance < radius * .65) return;
    const percent = (Math.atan2(x, -y) / (2 * Math.PI) * 100 + 100) % 100;
    highlight(slices.findIndex(slice => percent < slice.end));
  };
  pie.onpointerleave = () => highlight(rows.indexOf(document.activeElement));
  rows.forEach((row, index) => {
    row.tabIndex = 0;
    row.onfocus = row.onclick = row.onpointerenter = () => highlight(index);
    row.onblur = () => highlight(-1);
    row.onpointerleave = () => highlight(rows.indexOf(document.activeElement));
  });
  highlight(-1);
}

function renderLegend(entries, total, legend, barMaximum) {
  const rows = entries.map(({label, value, color, icon}) => {
    const row = element('li');
    if (color) row.style.setProperty('--slice', color);
    const share = 100 * value / total;
    if (icon) {
      const image = element('img');
      image.alt = '';
      image.src = icon;
      row.append(image);
    }
    const values = element('span', null, 'viewer-stat-values');
    values.append(element('span', value < 3600 ? '<1 h' : `${formatHours(value)} h`),
      element('strong', share < 0.05 ? '<0.1%' : `${number.format(share)}%`));
    row.append(element('span', label, 'viewer-stat-name'));
    if (barMaximum && label !== 'Other') {
      const track = element('span', null, 'viewer-weapon-track');
      track.style.setProperty('--weapon-width', `${share / barMaximum * 100}%`);
      track.setAttribute('aria-hidden', 'true');
      row.append(track);
    }
    row.append(values);
    return row;
  });
  legend.replaceChildren(...rows);
  return rows;
}

function addWeaponBreakdown(row, entries, total, maximum, preview) {
  row.classList.add('viewer-weapon-other-row');
  const trigger = element('button', 'Other');
  trigger.type = 'button';
  trigger.setAttribute('aria-controls', 'viewer-weapon-breakdown');
  const icon = element('span', null, 'viewer-weapon-other-icon');
  icon.setAttribute('aria-hidden', 'true');
  const name = row.querySelector('.viewer-stat-name');
  name.before(icon);
  name.replaceChildren(trigger);

  const overlay = element('ul', null, 'viewer-stat-legend viewer-weapon-ranked viewer-weapon-other-overlay');
  overlay.id = 'viewer-weapon-breakdown';
  overlay.tabIndex = 0;
  overlay.setAttribute('aria-label', 'Other weapons');
  const rows = renderLegend(entries, total, overlay, maximum);
  row.append(overlay);

  let selected = -1;
  function selectWeapon(index) {
    if (selected === index) return;
    selected = index;
    rows.forEach((item, position) => item.toggleAttribute('data-highlighted', index === position));
    preview(entries[index]);
  }

  rows.forEach((item, index) => {
    item.tabIndex = 0;
    item.onpointerenter = event => { if (event.pointerType !== 'touch') selectWeapon(index); };
    item.onfocus = item.onclick = () => selectWeapon(index);
  });
  overlay.onpointerleave = () => selectWeapon(rows.indexOf(document.activeElement));

  function show(open) {
    if (!open) selectWeapon(-1);
    overlay.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
  }

  row.onpointerenter = event => { if (event.pointerType !== 'touch') show(true); };
  row.onpointerleave = () => { if (!row.contains(document.activeElement)) show(false); };
  trigger.onfocus = trigger.onclick = () => show(true);
  row.onfocusout = event => { if (!row.contains(event.relatedTarget)) show(false); };
  row.onkeydown = event => {
    if (event.key !== 'Escape' || overlay.hidden) return;
    trigger.focus();
    show(false);
  };
  show(false);
}

function renderWeaponStats(teams, names, fps) {
  const counts = {Combined: new Map(), T: new Map(), CT: new Map()};
  const icons = new Map();
  const weaponIds = new Map();
  const previewVideo = select('weapon-preview');
  let visible = false;
  let activePreview;
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && activePreview != null) previewVideo.play().catch(() => {});
    else previewVideo.pause();
  });
  observer.observe(previewVideo);

  function showWeaponPreview(entry, side) {
    const {label} = entry;
    const id = weaponIds.get(label);
    if (side === 'Combined') {
      side = (counts.CT.get(label) ?? 0) > (counts.T.get(label) ?? 0) ? 'CT' : 'T';
      if (!weaponPreviewIds[side].has(id)) side = side === 'T' ? 'CT' : 'T';
    }
    const preview = weaponPreviewIds[side].has(id) ? `${side.toLowerCase()}-${id}` : null;
    if (activePreview === preview) return;
    activePreview = preview;
    if (!preview) {
      previewVideo.removeAttribute('src');
      previewVideo.removeAttribute('poster');
      previewVideo.setAttribute('aria-label', 'Weapon POV preview');
      previewVideo.load();
      return;
    }
    const path = `data/weapon-previews/${preview}`;
    previewVideo.poster = `${path}.webp`;
    previewVideo.src = siteVideo(`${path}.mp4`);
    previewVideo.setAttribute('aria-label', `${label} in hand · ${side}`);
    if (visible) previewVideo.play().catch(() => {});
  }

  for (const side of ['T', 'CT']) {
    for (const [key, frames] of Object.entries(teams[side].active_weapon_frames)) {
      const id = Number(key);
      const label = id === 0 ? 'No weapon' : id === 65535 ? 'Unknown'
        : id === 42 || id === 59 ? 'Knife' : names[id] ? weaponName(id, names) : `Item ${id}`;
      const displayId = label === 'Knife' ? 42 : id;
      if (names[id]) icons.set(label, `../shared/assets/weapons/${displayId}.svg`);
      weaponIds.set(label, displayId);
      for (const group of [counts.Combined, counts[side]]) {
        group.set(label, (group.get(label) ?? 0) + frames);
      }
    }
  }
  const labels = [...counts.Combined].sort((a, b) => b[1] - a[1]).map(([label], index) => [label, weaponColors[index % weaponColors.length]]);
  const colors = new Map(labels);
  const largestShare = Math.max(...Object.values(counts).map(group => {
    const values = [...group.values()];
    return Math.max(...values) / values.reduce((sum, frames) => sum + frames, 0);
  }));
  const maximum = Math.ceil(largestShare * 10) * 10;
  const options = select('weapon-sides');
  const buttons = Object.keys(counts).map(side => {
    const button = element('button', side);
    button.type = 'button';
    setPressed(button, false);
    button.onclick = () => {
      for (const item of buttons) setPressed(item, item === button);
      const entries = [...counts[side]].sort((a, b) => b[1] - a[1])
        .map(([label, frames]) => ({label, value: frames / fps, color: colors.get(label), icon: icons.get(label)}));
      const top = entries.slice(0, 7);
      const other = entries.slice(7);
      const total = entries.reduce((sum, row) => sum + row.value, 0);
      if (other.length) {
        const value = other.reduce((sum, row) => sum + row.value, 0);
        top.push({label: 'Other', value, color: '#586878'});
      }
      const rows = renderLegend(top, total, select('weapon-legend'), maximum);
      function highlight(index) {
        rows.forEach((row, position) => row.toggleAttribute('data-highlighted', index === position));
        showWeaponPreview(top[index] ?? top[0], side);
      }
      rows.slice(0, Math.min(7, rows.length)).forEach((row, index) => {
        row.tabIndex = 0;
        row.onfocus = row.onclick = row.onpointerenter = () => highlight(index);
        row.onblur = () => highlight(-1);
        row.onpointerleave = () => highlight(rows.indexOf(document.activeElement));
      });
      if (other.length) addWeaponBreakdown(rows.at(-1), other, total, maximum, entry => showWeaponPreview(entry ?? top[0], side));
      highlight(-1);
    };
    return button;
  });
  options.replaceChildren(...buttons);
  buttons[0].click();
}

function renderCoverageMaps(maps, totalSeconds, releaseHash) {
  const minimap = select('minimap');
  const stage = select('minimap-stage');
  const gallery = select('minimap-gallery');
  const coverage = select('minimap-coverage');
  const floorTabs = select('minimap-floors');
  const floorButtons = [...floorTabs.querySelectorAll('button')];
  const nuke = maps.find(([name]) => name === 'de_nuke')?.[1];
  let floor = 'upper';
  const layout = stage.closest('.viewer-minimap-layout');
  const prefix = tiny ? 'tiny-' : '';
  const areas = createMapAreas(select('map-areas'), select('map-area-preview'), releaseHash, prefix);
  const animation = createTrajectoryReveal(select('minimap-trajectories'), minimap, releaseHash, areas, prefix);
  const imagePath = map => `data/coverage/${prefix}${map}.webp?v=hotspots`;
  const assetMap = (map, level = floor) => map === 'de_nuke' && nuke?.floors ? `${map}-${level}` : map;
  const coveredArea = maps.reduce((total, [, info]) => total + info.covered_area, 0);
  const navigationArea = maps.reduce((total, [, info]) => total + info.navigation_area, 0);
  const allCoverage = tiny ? maps[0][1].coverage_percent : coveredArea / navigationArea * 100;
  gallery.replaceChildren(...maps.map(([map]) => {
    const tile = element('div');
    const image = element('img');
    const name = labelMap(map);
    const asset = assetMap(map, 'upper');
    image.src = imagePath(asset);
    image.alt = `${name}${asset !== map ? ' · Upper' : ''} trajectory hotspots`;
    image.width = image.height = 424;
    tile.append(image, element('span', name));
    return tile;
  }));
  function showCoverage(map, percent) {
    const asset = assetMap(map);
    const isFloor = asset !== map;
    const name = map ? labelMap(map) : 'All maps';
    const displayName = isFloor ? `${name} · ${floor === 'upper' ? 'Upper' : 'Lower'}` : name;
    if (isFloor) percent = nuke.floors[floor].coverage_percent;
    coverage.textContent = `${number.format(percent)}% covered`;
    coverage.setAttribute('aria-label', `${displayName}, ${coverage.textContent}`);
    gallery.hidden = Boolean(map);
    stage.hidden = !map;
    floorTabs.hidden = !isFloor;
    for (const button of floorButtons) setPressed(button, button.dataset.floor === floor);
    layout.toggleAttribute('data-map-selected', Boolean(map));
    if (map) {
      const start = isFloor && floor === 'lower' ? 'from lower-floor entry points' : 'from T and CT spawns';
      stage.setAttribute('aria-label', `${displayName} trajectory hotspots ${start}`);
      minimap.src = imagePath(asset);
    }
    animation.show(asset, asset && imagePath(asset));
  }
  for (const button of floorButtons) {
    const activateFloor = () => {
      if (floorTabs.hidden || floor === button.dataset.floor) return;
      floor = button.dataset.floor;
      showCoverage('de_nuke', nuke.coverage_percent);
    };
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') activateFloor();
    });
    button.addEventListener('focus', activateFloor);
    button.addEventListener('click', activateFloor);
  }
  const options = [[null, {coverage_percent:allCoverage, pov_seconds:totalSeconds}], ...maps];
  let displayedMap;
  function previewCoverage(map) {
    if (displayedMap === map) return;
    displayedMap = map;
    showCoverage(map, map ? maps.find(([name]) => name === map)[1].coverage_percent : allCoverage);
  }
  function previewMap(map) {
    if (displayedMap === map) return;
    previewCoverage(map);
    renderMatches(map);
  }
  const mapPicker = select('minimap-maps');
  mapPicker.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') previewMap(mapFilter);
  });
  const mapButtons = options.map(([map, info]) => {
    const name = map ? labelMap(map) : 'All';
    const hours = formatHours(info.pov_seconds);
    const share = info.pov_seconds / totalSeconds * 100;
    const percent = `${number.format(share)}%`;
    const button = element('button');
    button.type = 'button';
    button.dataset.map = map ?? 'all';
    button.setAttribute('aria-label', `${name}, ${hours} POV-hours, ${percent} of dataset hours`);
    button.style.setProperty('--map-ink', mapColors[map] ?? '#a8e1fa');
    button.style.setProperty('--map-share', `${share}%`);
    const track = element('span', null, 'viewer-map-track');
    track.setAttribute('aria-hidden', 'true');
    button.append(element('span', name, 'viewer-map-name'), track,
      element('span', `${hours} h`, 'viewer-map-hours'), element('span', percent, 'viewer-map-share'));
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') previewMap(map);
    });
    button.addEventListener('click', () => {
      if (mapFilter !== map) {
        chooseMap(map);
        return;
      }
      const asset = assetMap(map);
      if (displayedMap !== map) previewMap(map);
      else if (asset && !animation.running) animation.show(asset, imagePath(asset));
    });
    return button;
  });
  mapPicker.replaceChildren(...mapButtons);
  showMapSelection = map => {
    for (const button of mapButtons) setPressed(button, button.dataset.map === (map ?? 'all'));
    previewCoverage(map);
  };
  if (tiny) mapFilter = maps[0][0];
  showMapSelection(mapFilter);
}

function renderDistribution(bins, chart) {
  const maximum = Math.max(1, ...bins.map(bin => bin.value));
  const selection = chart.closest('.viewer-stat').querySelector('.viewer-distribution-detail');
  chart.style.setProperty('--bins', bins.length);
  const rows = bins.map(({label, value, detail}, index) => {
    const row = element('li');
    const button = element('button');
    button.type = 'button';
    button.setAttribute('aria-label', detail);
    const track = element('span', null, 'viewer-distribution-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span', null, 'viewer-distribution-fill');
    fill.style.setProperty('--height', `${value / maximum * 100}%`);
    track.append(fill);
    button.append(track);
    if (label != null) button.append(element('span', label));
    const popup = element('span', detail, 'viewer-distribution-popup');
    popup.setAttribute('aria-hidden', 'true');
    popup.style.setProperty('--bin-center', `${(index + .5) / bins.length * 100}%`);
    row.append(button, popup);
    button.onclick = () => button.focus({preventScroll: true});
    button.onfocus = () => { selection.textContent = detail; };
    button.onblur = () => { selection.textContent = ''; };
    return row;
  });
  chart.replaceChildren(...rows);
}

function renderReleaseStats(release) {
  renderCoverageMaps(Object.entries(release.maps), release.pov_seconds, release.release_sha256);
  const sides = [['CT', '#80b9ff'], ['T', '#e8bf79']].map(([label, color]) =>
    ({label, color, value: release.teams[label].pov_seconds}));
  renderPie(sides, select('side-pie'), select('side-hours'));
  renderWeaponStats(release.teams, release.weapon_names, release.capture_fps);
  if (release.round_duration_distribution) {
    const {counts, bin_seconds: width} = release.round_duration_distribution;
    const binCount = Math.max(counts.length, Math.ceil(180 / width));
    const bins = Array.from({length: binCount}, (_, index) => {
      const value = counts[index] ?? 0;
      const range = `${formatTime(index * width)}–${formatTime((index + 1) * width)}`;
      return {value, detail: `${range} · ${number.format(value)} rounds`};
    });
    renderDistribution(bins, select('duration-bars'));
    const axis = [];
    for (let index = 0; index < binCount; index += 2) {
      const tick = element('span', formatTime(index * width));
      tick.style.left = `${index / binCount * 100}%`;
      tick.toggleAttribute('data-minor-tick', index > 0 && index * width % 60 !== 0);
      axis.push(tick);
    }
    axis.push(element('span', formatTime(binCount * width)));
    select('duration-axis').replaceChildren(...axis);
    select('duration-card').hidden = false;
  }
  if (release.alive_view_ticks) {
    const total = release.alive_view_ticks.reduce((sum, ticks) => sum + ticks, 0);
    const bins = release.alive_view_ticks.map((value, index) => {
      const seconds = value / release.tick_rate;
      const hours = seconds > 0 && seconds < 3600 ? '<1 h' : `${formatHours(seconds)} h`;
      return {label:index + 1, value,
        detail:`${index + 1} POV${index ? 's' : ''} · ${number.format(value / total * 100)}% · ${hours}`};
    });
    renderDistribution(bins, select('sync-bars'));
    select('sync-card').hidden = false;
  }
  const stats = select('release-stats');
  stats.hidden = false;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.dataset.inView = '';
      observer.unobserve(entry.target);
    }
  }, {threshold: .1});
  for (const card of stats.children) observer.observe(card);
}

function matchesForMap(map = mapFilter) {
  const matches = data?.matches ?? [];
  return map ? matches.filter(row => row.map === map) : matches;
}

function chooseMap(map) {
  mapFilter = map;
  showMapSelection(map);
  page = 0;
  const firstPage = matchesForMap().slice(0, pageSize);
  renderMatches();
  if (!firstPage.includes(match) && firstPage.length) {
    const first = firstPage.find(row => data.ready.get(row.match_id)?.includes(row.rounds[0])) ?? firstPage[0];
    chooseMatch(first);
  }
}

function renderMatches(map = mapFilter) {
  const all = matchesForMap(map);
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const selected = map === mapFilter;
  if (selected) page = Math.min(page, pages - 1);
  const visiblePage = selected ? page : 0;
  const start = visiblePage * pageSize;
  const rows = all.slice(start, start + pageSize);
  matchPicker.render(rows, data?.matchRounds);
  matchPicker.select(match?.match_id, round);
  const name = map ? `${labelMap(map)} ` : '';
  const range = pages > 1 ? `${number.format(start + 1)}–${number.format(start + rows.length)} of ` : '';
  select('pages').textContent = all.length ? `${range}${number.format(all.length)} ${name}matches` : data ? 'No matches' : '';
  select('page-prev').disabled = visiblePage === 0;
  select('page-next').disabled = !selected || visiblePage >= pages - 1;
}

function playBundled(clip, name, autoplay = true) {
  showPreview(clip, name);
  resumeRoundVideo = autoplay;
  updateRoundPlayback();
}

let roundInView = false;
let resumeRoundVideo = false;
function updateRoundPlayback() {
  if (!preview || nativePlayer) return;
  if (roundInView && !document.hidden) {
    if (resumeRoundVideo) {
      resumeRoundVideo = false;
      video.play().catch(() => {});
    }
  } else if (!video.paused && video.muted && !cloudLayers?.selected) {
    resumeRoundVideo = true;
    video.pause();
  }
}
new IntersectionObserver(([entry]) => {
  roundInView = entry.isIntersecting;
  updateRoundPlayback();
}).observe(roundStage);
document.addEventListener('visibilitychange', updateRoundPlayback);

async function chooseRound(index, {fullPOVs = false, startTime = 0, autoplay = true, deferUntilVisible = false} = {}) {
  initialRoundObserver?.disconnect();
  initialRoundObserver = null;
  const request = ++roundRequest;
  const selectedMatch = match;
  round = index;
  copyRoundButton.disabled = false;
  copyRoundStatus.textContent = '';
  matchPicker.select(match.match_id, index);
  if (deferUntilVisible) {
    initialRoundObserver = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && request === roundRequest && match === selectedMatch) chooseRound(index);
    }, {rootMargin:'240px'});
    initialRoundObserver.observe(roundStage);
    return;
  }
  const name = `${labelMap(match.map)} · ${match.match_id} · Round ${index + 1}`;
  showPreview(null, name, loadingPreview);
  const cloud = !fullPOVs && await findCloudPreview(match.match_id, index);
  if (request !== roundRequest || match !== selectedMatch) return;
  if (cloud) {
    playBundled({...cloud, startTime, autoplay}, name, autoplay);
    return;
  }
  const bundled = [firstMatchPreview, opening].find(clip => clip.match_id === match.match_id && clip.round_idx === index);
  if (bundled && (!api || bundled === opening)) {
    playBundled(bundled, name);
  } else if (api) {
    const grid = select('round-grid');
    const player = new RoundPlayer({
      grid, match:match.match_id, round:index, weapons:data.weapons,
      onAudio: playing => { nativeAudio = playing; select('mute').textContent = playing ? 'Mute' : 'Unmute'; },
      onTime: setTimeline,
      onPlaybackChange: setPlaybackButton,
      onMasks(ready, preparing) {
        const button = select('round-masks');
        button.hidden = !ready && !preparing;
        button.disabled = !ready;
        setPressed(button, nativePlayer.masked);
      },
    });
    nativePlayer = player;
    player.setRate(playbackSpeeds[speedIndex]);
    try {
      await player.load();
      if (nativePlayer !== player) return;
      grid.hidden = false;
      setRoundControlsReady(true);
      showPreviewStatus(name);
      showRoundEvents(match.match_id, index, player.options.startTick, player.duration, () => nativePlayer === player);
    } catch {
      if (nativePlayer !== player) return;
      if (bundled) playBundled(bundled, name);
      else showPreview(null, name, 'Preview unavailable');
    }
  } else {
    showPreview(null, name, 'Preview unavailable');
  }
}

function chooseMatch(row, index = row.rounds[0], options) {
  match = row;
  if (index != null) {
    chooseRound(index, options);
  } else {
    round = null;
    copyRoundButton.disabled = true;
    copyRoundStatus.textContent = '';
    matchPicker.select(row.match_id, null);
    showPreview(null, 'Round metadata pending');
  }
}

function setRoundControlsReady(ready) {
  for (const control of roundPlaybackControls) control.inert = !ready;
}

function setTimeline(current, duration) {
  const label = `${formatTime(current)} / ${formatTime(duration)}`;
  timelineZoom.setDuration(duration);
  timelineZoom.update(current, true);
  if (seek.getAttribute('aria-valuetext') !== label) seek.setAttribute('aria-valuetext', label);
}

async function showRoundEvents(matchId, roundIndex, firstTick, duration, isCurrent) {
  const [events, utility] = await Promise.all([
    releaseRoundEvents(matchId, roundIndex),
    releaseRoundUtility(matchId, roundIndex),
  ]);
  if (!isCurrent()) return;
  roundMarkerData = {events:[...(events ?? []), ...utility.events], firstTick, duration};
  drawRoundMarkers();
}

function drawRoundMarkers() {
  if (!roundMarkerData) return;
  const {events, firstTick, duration} = roundMarkerData;
  renderEventTracks(roundTimeline, events, {
    duration,
    timeForTick: tick => (tick - firstTick) / 64,
    onSeek(seconds) {
      seekRound(seconds);
      if (nativePlayer ? !nativePlayer.playing : video.paused) togglePlayback();
    },
    spacing: Math.min(7 / timelineZoom.scale, 2000 / roundTimeline.scrollWidth),
  });
}

function drawFrame(seconds = video.currentTime) {
  if (video.readyState < 2 || !preview || preview.cloud) return;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const width = canvas.width / 5;
  const height = canvas.height / 2;
  const size = height * .28;
  const tick = preview.firstTick + seconds * 64;
  const frame = Math.floor(seconds * 32 + 1e-7);
  context.save();
  context.fillStyle = 'rgba(3, 7, 9, .53)';
  preview.deathTicks.forEach((deathTick, tile) => {
    if (deathTick == null || tick < deathTick) return;
    const x = tile % 5 * width;
    const y = Math.floor(tile / 5) * height;
    if (finalFrames.naturalWidth && frame >= preview.holdFromFrames?.[tile]) {
      const sourceWidth = finalFrames.naturalWidth / 5;
      const sourceHeight = finalFrames.naturalHeight / 2;
      context.drawImage(finalFrames, (tile % 5) * sourceWidth, Math.floor(tile / 5) * sourceHeight,
        sourceWidth, sourceHeight, x, y, width, height);
    }
    context.fillRect(x, y, width, height);
    if (deathIcon.naturalWidth) context.drawImage(deathIcon, x + (width - size) / 2, y + (height - size) / 2, size, size);
  });
  context.restore();
}

function showPreviewStatus(label, message = '') {
  const status = select('preview-status');
  status.textContent = message || label;
  status.classList.toggle('feature-sr-only', !message);
  roundStage.toggleAttribute('data-loading', message === loadingPreview);
}

function activeVideoPreview() {
  return preview && video.currentSrc === new URL(preview.src, document.baseURI).href ? preview : null;
}

function recoverPreview(clip) {
  if (clip !== preview) return;
  if (!clip.cloud) {
    showPreview(null, previewLabel, 'Preview unavailable');
    return;
  }
  const compact = !clip.lite && cloudPreview(clip.match_id, clip.round_idx, true);
  if (compact?.lite) {
    playBundled({...compact, startTime:video.currentTime || clip.startTime, autoplay:clip.autoplay}, previewLabel, clip.autoplay);
  } else {
    chooseRound(clip.round_idx, {fullPOVs:true});
  }
}

function showPreview(clip, label, message = clip ? loadingPreview : label) {
  resumeRoundVideo = false;
  clearTimeout(previewTimer);
  if (frameRequest != null) video.cancelVideoFrameCallback(frameRequest);
  nativePlayer?.dispose();
  nativePlayer = null;
  nativeAudio = false;
  if (cloudLayers && (!clip?.tracks || cloudLayers.clip.match_id !== clip.match_id || cloudLayers.clip.round_idx !== clip.round_idx)) {
    cloudLayers.dispose();
    cloudLayers = null;
  }
  if (clip?.tracks && !cloudLayers) {
    cloudLayers = new CloudRoundLayers(video, select('cloud-cells'), clip, data.weapons, playing => {
      select('mute').textContent = playing ? 'Mute' : 'Unmute';
    });
  }
  select('round-grid').hidden = true;
  select('round-hud').hidden = !cloudLayers;
  select('round-masks').hidden = !clip?.masked;
  select('round-masks').disabled = false;
  for (const name of ['masks', 'boxes']) setLayerLoading(name, false);
  const boxes = select('round-boxes');
  boxes.disabled = !cloudLayers || !clip?.boxes;
  if (boxes.disabled) boxes.title = 'Bounding boxes unavailable for this preview';
  setPressed(select('round-hud'), layers.hud);
  setPressed(boxes, !boxes.disabled && layers.boxes);
  select('bundled-masks').hidden = !clip || clip.cloud;
  select('low-bandwidth').hidden = !clip?.hasLite;
  setPressed(select('low-bandwidth'), Boolean(clip?.lite));
  select('mute').hidden = Boolean(clip?.cloud && !cloudLayers);
  select('media').toggleAttribute('data-cloud-grid', Boolean(clip?.cloud));
  select('media').toggleAttribute('data-cell-grid', Boolean(cloudLayers));
  if (clip?.cloud) video.removeAttribute('crossorigin');
  else video.crossOrigin = 'anonymous';
  setPressed(select('round-masks'), Boolean(clip?.masked && layers.masks));
  video.pause();
  setPlaybackButton(false);
  roundMarkerData = null;
  for (const track of roundTracks) {
    track.replaceChildren();
    track.style.removeProperty('--lanes');
  }
  roundTimeline.scrollTop = 0;
  video.muted = true;
  select('mute').textContent = cloudLayers?.selected ? 'Mute' : 'Unmute';
  preview = clip;
  previewLabel = label;
  showPreviewStatus(label, message);
  select('media').hidden = true;
  setRoundControlsReady(Boolean(clip?.cloud));
  seek.disabled = Boolean(clip?.cloud);
  playButton.disabled = Boolean(clip?.cloud);
  setTimeline(0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!clip) {
    video.removeAttribute('src');
    video.load();
    return;
  }
  video.preload = 'auto';
  video.loop = !clip.cloud;
  video.src = clip.src;
  video.load();
  video.playbackRate = playbackSpeeds[speedIndex];
  if (clip.cloud) previewTimer = setTimeout(() => {
    if (preview === clip && video.readyState < 2) recoverPreview(clip);
  }, 12000);
}

function showSample() {
  playBundled(opening, 'Sample · Nuke · Round 1');
}

function drawWhilePlaying(_, frame) {
  if (!preview) return;
  drawFrame(frame.mediaTime);
  if (!video.paused) frameRequest = video.requestVideoFrameCallback(drawWhilePlaying);
}

function setPlaybackButton(playing) {
  const label = playing ? 'Pause' : 'Play';
  playButton.setAttribute('aria-label', label);
  playButton.title = label;
}

function togglePlayback() {
  resumeRoundVideo = false;
  if (nativePlayer) {
    if (nativePlayer.playing) nativePlayer.pause();
    else nativePlayer.play();
  } else if (!video.paused) video.pause();
  else {
    const clip = preview;
    video.play().catch(error => {
      if (clip && clip === preview && error.name !== 'AbortError' && video.error) recoverPreview(clip);
    });
  }
}
playButton.addEventListener('click', togglePlayback);
for (const surface of [select('round-grid'), select('media')]) {
  surface.addEventListener('click', togglePlayback);
  surface.addEventListener('keydown', event => {
    if (event.target !== surface || event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
    event.preventDefault();
    togglePlayback();
  });
}
video.addEventListener('play', () => {
  if (!nativePlayer) setPlaybackButton(true);
  if (!preview?.cloud && video.requestVideoFrameCallback) {
    frameRequest = video.requestVideoFrameCallback(drawWhilePlaying);
  }
});
video.addEventListener('pause', () => {
  if (!nativePlayer) setPlaybackButton(false);
  if (frameRequest != null) video.cancelVideoFrameCallback(frameRequest);
});
video.addEventListener('ended', () => {
  if (!nativePlayer) setPlaybackButton(false);
});
video.addEventListener('loadeddata', () => {
  if (!activeVideoPreview() || video.readyState < 2) return;
  clearTimeout(previewTimer);
  select('media').hidden = false;
  setRoundControlsReady(true);
  seek.disabled = false;
  playButton.disabled = false;
  showPreviewStatus(previewLabel);
  cloudLayers?.setLayers(layers);
  cloudLayers?.setMasks(layers.masks);
  drawFrame();
});
video.addEventListener('loadedmetadata', () => {
  const clip = activeVideoPreview();
  if (!clip) return;
  if (clip.startTime) video.currentTime = Math.min(clip.startTime, video.duration);
  showRoundEvents(clip.match_id, clip.round_idx, clip.firstTick, video.duration, () => preview === clip);
});
video.addEventListener('seeked', () => drawFrame());
video.addEventListener('error', () => {
  const clip = activeVideoPreview();
  if (clip && video.error) recoverPreview(clip);
});
video.addEventListener('durationchange', () => { if (Number.isFinite(video.duration)) setTimeline(video.currentTime, video.duration); });
video.addEventListener('timeupdate', () => {
  if (!video.requestVideoFrameCallback) drawFrame();
  if (Number.isFinite(video.duration)) setTimeline(video.currentTime, video.duration);
});
function seekRound(seconds) {
  if (nativePlayer) nativePlayer.seek(seconds);
  else if (Number.isFinite(video.duration)) {
    video.currentTime = seconds;
    setTimeline(seconds, video.duration);
  }
}
seek.addEventListener('input', () => seekRound(seek.valueAsNumber));
select('mute').onclick = () => {
  if (cloudLayers) return cloudLayers.toggleAudio();
  if (nativePlayer) {
    nativeAudio = !nativeAudio;
    nativePlayer.setAudio(nativeAudio);
    select('mute').textContent = nativeAudio ? 'Mute' : 'Unmute';
    return;
  }
  video.muted = !video.muted;
  select('mute').textContent = video.muted ? 'Unmute' : 'Mute';
};
select('round-masks').onclick = () => {
  if (cloudLayers && preview?.masked) {
    layers.masks = !layers.masks;
    setPressed(select('round-masks'), layers.masks);
    cloudLayers.setMasks(layers.masks);
    return;
  }
  if (!nativePlayer) return;
  nativePlayer.setMasks(!nativePlayer.masked);
  setPressed(select('round-masks'), nativePlayer.masked);
};
for (const layer of ['hud','boxes']) {
  const button = select('round-' + layer);
  button.onclick = () => {
    layers[layer] = !layers[layer];
    setPressed(button, layers[layer]);
    cloudLayers?.setLayers(layers);
  };
}
select('cloud-cells').addEventListener('layer-unavailable', event => {
  layers[event.detail] = false;
  const button = select('round-' + event.detail);
  setPressed(button, false);
  if (event.detail === 'boxes') {
    button.disabled = true;
    button.title = 'Bounding boxes unavailable for this preview';
  }
  cloudLayers?.setLayers(layers);
});
function setLayerLoading(name, loading) {
  const button = select('round-' + name);
  if (loading) {
    button.setAttribute('aria-busy', 'true');
    button.title = `Loading ${button.textContent.toLowerCase()}…`;
  } else {
    button.removeAttribute('aria-busy');
    button.removeAttribute('title');
  }
}
select('cloud-cells').addEventListener('layer-loading', ({detail}) => {
  setLayerLoading(detail.name, detail.loading);
});
const speedButton = select('playback-speed');
speedButton.onclick = () => {
  speedIndex = (speedIndex + 1) % playbackSpeeds.length;
  const speed = playbackSpeeds[speedIndex];
  speedButton.textContent = `${speed}×`;
  speedButton.setAttribute('aria-label', `Playback speed ${speed}×`);
  video.playbackRate = speed;
  nativePlayer?.setRate(speed);
};
select('low-bandwidth').onclick = () => {
  lowBandwidth = !preview?.lite;
  chooseRound(round, {startTime:video.currentTime, autoplay:!video.paused});
};

async function updateStatus(id) {
  if (id !== generation || !api) return;
  try {
    const query = new URLSearchParams({release:tiny ? 'recon' : subset});
    const response = await fetch(`${api}/api/viewer-matches?${query}`, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Dashboard unavailable');
    const status = await response.json();
    if (id !== generation) return;
    for (const row of data.matches) {
      const rounds = status.matches[row.match_id];
      if (rounds?.length) data.ready.set(row.match_id, [...new Set([...(data.ready.get(row.match_id) ?? []), ...rounds])]);
    }
    if (match && !initialRoundObserver && !preview && !nativePlayer && data.ready.get(match.match_id)?.includes(round)) {
      chooseRound(round);
    }
  } catch {}
  if (id === generation) refreshTimer = setTimeout(() => updateStatus(id), 15000);
}

async function loadViewer() {
  const id = ++generation;
  clearTimeout(refreshTimer);
  mapFilter = null;
  data = match = round = null;
  roundLookup.disabled = copyRoundButton.disabled = true;
  page = 0;
  renderMatches();
  select('feed').textContent = '';
  showPreview(null, '');
  try {
    const [release, matchRounds, pilot] = await Promise.all([
      tiny ? readJSON('data/coverage/release-tiny.json') : releaseMetadata,
      readJSON('data/match-rounds.json').catch(() => null), cloudPilot,
    ]);
    if (id !== generation) return;
    data = {
      ready: new Map([[opening.match_id, [opening.round_idx]], [firstMatchPreview.match_id, [firstMatchPreview.round_idx]]]),
      weapons: release.weapon_names,
      cloudPilot: pilot,
      matchRounds: matchRounds?.release_sha256 === release.release_sha256 ? matchRounds : null,
      matches: release.matches.map(([match_id, map, rounds]) => ({
        match_id, map, rounds,
      })),
    };
    select('feed').textContent = '';
    renderOverview(release);
    if (release.teams) renderReleaseStats(release);
    const requested = data.matches.find(row => row.match_id === localOptions.get('match'));
    const first = requested ?? data.matches.find(row => row.match_id === (pilot?.defaultMatch ?? pilot?.match)) ?? data.matches[0];
    if (first) page = Math.floor(data.matches.indexOf(first) / pageSize);
    renderMatches();
    if (first) chooseMatch(first, first.rounds[0], {deferUntilVisible: !requested});
    else showSample();
    roundLookup.disabled = !data.matches.length;
    updateStatus(id);
  } catch {
    select('feed').textContent = 'Overview data unavailable';
  }
}

select('page-prev').onclick = () => { page--; renderMatches(); };
select('page-next').onclick = () => { page++; renderMatches(); };
roundLookup.addEventListener('input', () => {
  const status = select('round-lookup-status');
  const value = roundLookup.value.trim();
  status.textContent = '';
  if (!value || !data) return;
  const parts = /^(?:match_)?([a-f0-9]{10})(?:__r(\d{3})(?:_{1,2}p\d{2})?)?$/i.exec(value);
  if (!parts) {
    status.textContent = 'Enter a match or round ID';
    return;
  }

  const [, matchId, indexText] = parts;
  const row = data.matches.find(entry => entry.match_id === matchId.toLowerCase());
  const index = indexText == null ? row?.rounds[0] : Number(indexText);
  if (!row || !row.rounds.includes(index)) {
    status.textContent = row ? 'Round not in this release' : 'Match not found';
    return;
  }

  if (mapFilter && row.map !== mapFilter) {
    mapFilter = null;
    showMapSelection?.(null);
  }
  page = Math.floor(matchesForMap().indexOf(row) / pageSize);
  renderMatches();
  if (match !== row || round !== index || initialRoundObserver) chooseMatch(row, index);
  matchGrid.querySelector(`[data-match="${row.match_id}"]`)?.scrollIntoView({block:'nearest'});
  status.textContent = `Round ${index + 1} selected`;
});
copyRoundButton.addEventListener('click', async () => {
  if (!match || round == null) return;
  const selectedMatch = match;
  const selectedRound = round;
  const id = `match_${match.match_id}__r${String(round).padStart(3, '0')}`;
  try {
    await navigator.clipboard.writeText(id);
    if (match === selectedMatch && round === selectedRound) copyRoundStatus.textContent = 'Copied';
  } catch {
    roundLookup.value = id;
    roundLookup.focus();
    roundLookup.select();
    select('round-lookup-status').textContent = 'Copy the selected ID';
  }
});
loadViewer();

const modalityVideo = document.querySelector('[data-feature-video]');
const featureStartFrame = Number(modalityVideo.dataset.sourceStartFrame ?? 0);
const features = [...document.querySelectorAll('[data-feature-tile], [data-feature-boxes-only], [data-feature-poses], [data-feature-cameras]')].map(tile => {
  const maskOverlay = tile.hasAttribute('data-feature-mask-overlay');
  return {
    column: Number(tile.dataset.featureTile), maskOverlay,
    boxes: tile.hasAttribute('data-feature-boxes-only'),
    poses: tile.hasAttribute('data-feature-poses'),
    cameras: tile.hasAttribute('data-feature-cameras'),
    context: tile.getContext('2d', {willReadFrequently:maskOverlay}),
  };
});
let featureBoxes;
let featurePoses;
readJSON('../media/modalities/segment-01-boxes.json').then(data => {
  featureBoxes = data;
  drawFeatures();
}).catch(() => {});
readJSON('data/feature-poses.json').then(data => {
  featurePoses = createFeaturePoses(data);
  drawFeatures();
}).catch(() => {});

function drawFeatureBoxes(context, seconds) {
  if (!featureBoxes) return;
  const {width, height} = context.canvas;
  const frame = Math.min(featureBoxes.frames.length - 1, featureStartFrame + Math.floor(seconds * featureBoxes.fps + 1e-7));
  const scaleX = width / featureBoxes.width;
  const scaleY = height / featureBoxes.height;
  const placed = [];
  const labelHeight = 21;
  context.save();
  context.lineWidth = 2;
  context.font = '600 18px Rajdhani, system-ui, sans-serif';
  context.textBaseline = 'middle';
  for (const [label, pov, bounds] of featureBoxes.frames[frame]) {
    const [left, top, right, bottom] = bounds.map((value, axis) => value * (axis % 2 ? scaleY : scaleX));
    const color = featureBoxes.palette[pov];
    const ink = color ? `rgb(${color.join(',')})` : '#d8e2eb';
    context.strokeStyle = ink;
    context.strokeRect(left, top, right - left, bottom - top);

    const labelWidth = context.measureText(label).width + 10;
    const preferredY = top - labelHeight - 3;
    const x = Math.max(1, Math.min(width - labelWidth - 1, left));
    const candidates = [preferredY, bottom + 3, 1, height - labelHeight - 1];
    for (const rect of placed) candidates.push(rect.top - labelHeight - 2, rect.bottom + 2);
    candidates.sort((a, b) => Math.abs(a - preferredY) - Math.abs(b - preferredY));
    const y = candidates.find(y => y >= 1 && y + labelHeight < height && !placed.some(rect =>
      x < rect.right && x + labelWidth > rect.left && y < rect.bottom && y + labelHeight > rect.top
    )) ?? Math.max(1, Math.min(height - labelHeight - 1, preferredY));
    placed.push({label, ink, left:x, top:y, right:x + labelWidth, bottom:y + labelHeight});

    if (y > bottom + 9 || y < preferredY - 6) {
      context.beginPath();
      context.moveTo(left + 2, y > top ? bottom : top);
      context.lineTo(x + 5, y > top ? y : y + labelHeight);
      context.stroke();
    }
  }
  for (const {label, ink, left, top, right} of placed) {
    context.fillStyle = '#0b1115bf';
    context.fillRect(left, top, right - left, labelHeight);
    context.fillStyle = ink;
    context.fillText(label, left + 5, top + labelHeight / 2);
  }
  context.restore();
}

function drawFeatures(seconds = modalityVideo.currentTime) {
  if (modalityVideo.readyState < 2) return;
  for (const {column, boxes, poses, cameras, maskOverlay, context} of features) {
    const {width, height} = context.canvas;
    if (Number.isNaN(column)) context.clearRect(0, 0, width, height);
    else context.drawImage(modalityVideo, column * 320, 0, 320, 180, 0, 0, width, height);
    if (maskOverlay) {
      const frame = context.getImageData(0, 0, width, height);
      const pixels = frame.data;
      // The video stores mask colors on black. Make the background clear for this layer.
      for (let i = 0; i < pixels.length; i += 4) {
        const peak = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
        pixels[i + 3] = Math.min(148, (peak - 12) * 9);
      }
      context.putImageData(frame, 0, 0);
    }
    if (boxes) drawFeatureBoxes(context, seconds);
    if (poses) featurePoses?.drawPoses(context, seconds);
    if (cameras) featurePoses?.drawCameras(context, seconds);
  }
}

// Keep the overlays aligned with the preview video.
if (modalityVideo.requestVideoFrameCallback) {
  const update = (_, frame) => {
    drawFeatures(frame.mediaTime);
    modalityVideo.requestVideoFrameCallback(update);
  };
  modalityVideo.requestVideoFrameCallback(update);
} else {
  modalityVideo.addEventListener('timeupdate', () => drawFeatures());
}
modalityVideo.addEventListener('loadeddata', () => drawFeatures());
modalityVideo.addEventListener('seeked', () => drawFeatures());
drawFeatures();
