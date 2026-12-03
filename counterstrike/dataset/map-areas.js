import {siteVideo} from '../shared/site-media.js';
import {previewOrigin} from './round-player.js?v=subsets';

const size = 424;
const cellGrowth = 240;
const maxCellDelay = 250;
const previewTiming = new Map();

async function recordedPreview(example, release) {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  const params = new URLSearchParams({release, match:example.match, round:String(example.round).padStart(3, '0')});
  const key = params.toString();
  if (!previewTiming.has(key)) {
    previewTiming.set(key, fetch(`/__dev/round-preview/timing?${params}`, {signal:AbortSignal.timeout(20000)})
      .then(response => {
        if (!response.ok) throw new Error('Preview unavailable');
        return response.json();
      }).catch(error => {
        previewTiming.delete(key);
        throw error;
      }));
  }
  const {players} = await previewTiming.get(key);
  const player = players.find(player => player.pov === example.pov);
  if (!player) return null;
  return `${previewOrigin}/media?${new URLSearchParams({clip:player.id, mode:'rgb.mp4', preview:'1'})}`;
}

function loadOutline(map) {
  const image = new Image();
  image.src = `data/coverage/${map}-outline.webp`;
  return image.decode().then(() => image);
}

function clipTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function ease(progress) {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
}

export function createMapAreas(panel, popup, releaseHash, {pathPrefix = '', sourceRelease = pathPrefix.slice(0, -1), onLoad} = {}) {
  const stage = panel.querySelector('[data-area-stage]');
  const canvas = stage.querySelector('canvas');
  const context = canvas.getContext('2d');
  const trajectory = stage.querySelector('[data-area-trajectory]');
  const traceContext = trajectory.getContext('2d');
  const markers = stage.querySelector('[data-area-markers]');
  const status = panel.querySelector('[data-area-status]');
  const title = popup.querySelector('[data-area-name]');
  const detail = popup.querySelector('[data-area-example]');
  const video = popup.querySelector('video');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const {signal} = events;
  const cache = new Map();
  let mapData, active, timer, revealed, traceFrame, hoverRevision = 0, selection = 0;

  function showTrace(example) {
    const points = example?.trajectory;
    if (!points?.length || !traceContext) return;
    trajectory.hidden = false;
    const started = performance.now();
    function frame(now) {
      const count = points.length - 1;
      const progress = video.hidden || !video.src
        ? ((now - started) % 4200) / 2900
        : (video.currentTime - (example.video ? 0 : example.seconds)) / example.duration;
      const position = motion.matches ? count : count * Math.max(0, Math.min(1, progress));
      const step = Math.floor(position);
      const first = points[step];
      const next = points[Math.min(step + 1, count)];
      const end = first.map((value, index) => value + (next[index] - value) * (position - step));
      traceContext.clearRect(0, 0, size, size);
      traceContext.beginPath();
      traceContext.moveTo(...points[0]);
      for (let i = 1; i <= step; i++) traceContext.lineTo(...points[i]);
      traceContext.lineTo(...end);
      traceContext.lineJoin = traceContext.lineCap = 'round';
      traceContext.lineWidth = 6;
      traceContext.strokeStyle = '#0b151d';
      traceContext.stroke();
      traceContext.lineWidth = 3;
      traceContext.strokeStyle = '#eefaff';
      traceContext.stroke();
      traceContext.beginPath();
      traceContext.arc(...end, 4, 0, Math.PI * 2);
      traceContext.fillStyle = '#eefaff';
      traceContext.fill();
      if (!motion.matches) traceFrame = requestAnimationFrame(frame);
    }
    frame(started);
  }

  function draw(elapsed = 0, blend = 0) {
    if (!mapData) return;
    const {outline, grid, cells, areas} = mapData;
    const [x, y, width, height] = grid;
    context.clearRect(0, 0, size, size);
    context.drawImage(outline, 0, 0, size, size);
    for (const [ix, iy, area] of cells) {
      const left = x + ix * width;
      const top = y - (iy + 1) * height;
      let scale = 1;
      let opacity = active == null ? .72 : area === active ? .95 : .34;
      context.fillStyle = areas[area].color;
      if (revealed) {
        const visit = revealed.get(area);
        if (!visit) {
          opacity *= blend;
        } else if (elapsed - visit.time < maxCellDelay + cellGrowth) {
          const distance = Math.hypot(left + width / 2 - visit.x, top + height / 2 - visit.y);
          const delay = Math.min(maxCellDelay, distance * 3.2);
          scale = ease((elapsed - visit.time - delay) / cellGrowth);
          const background = opacity * blend;
          if (background > 0 && scale < 1) {
            context.globalAlpha = background;
            context.fillRect(left, top, width + .2, height + .2);
            opacity = (opacity - background) / (1 - background);
          }
          opacity *= scale;
        }
      }
      if (opacity === 0) continue;
      context.globalAlpha = opacity;
      context.fillRect(left + width * (1 - scale) / 2, top + height * (1 - scale) / 2,
        (width + .2) * scale, (height + .2) * scale);
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(outline, 0, 0, size, size);
    context.globalCompositeOperation = 'source-over';
    if (revealed) drawNames(areas, elapsed, blend);
  }

  function drawNames(areas, elapsed, blend) {
    const labels = [];
    context.save();
    context.font = '600 21px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 5;
    context.strokeStyle = '#0b151d';
    for (const {area, x, y, time} of [...revealed.values()].reverse()) {
      const age = Math.max(0, elapsed - time);
      if (age >= 1550 || labels.length >= 5) break;
      const {name, color} = areas[area];
      const halfWidth = context.measureText(name).width / 2 + 4;
      const left = Math.max(halfWidth, Math.min(size - halfWidth, x));
      const top = [y - 15, y + 16, y - 40].find(position => position > 13 && position < size - 13
        && labels.every(label => Math.abs(position - label.top) >= 24 || Math.abs(left - label.left) >= halfWidth + label.halfWidth));
      if (top == null) continue;
      labels.push({left, top, halfWidth});
      context.globalAlpha = ease(age / 180) * ease((1550 - age) / 300) * (1 - ease((blend - .55) / .45));
      context.fillStyle = '#f2f7fb';
      context.strokeText(name, left, top);
      context.fillText(name, left, top);
      context.fillStyle = color;
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function position() {
    if (popup.hidden || active == null) return;
    const stageBox = stage.getBoundingClientRect();
    if (stageBox.bottom < 0 || stageBox.top > window.innerHeight) return clear();
    const {width, height} = popup.getBoundingClientRect();
    const area = mapData.areas[active];
    const x = (area.point ?? area.example?.point)?.[0] ?? size / 2;
    const left = stageBox.left + stageBox.width * x / size - width / 2;
    popup.style.left = `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`;
    popup.style.top = `${Math.max(12, Math.min(stageBox.bottom + 8, window.innerHeight - height - 12))}px`;
  }

  function clear() {
    if (active == null) return;
    clearTimeout(timer);
    hoverRevision++;
    cancelAnimationFrame(traceFrame);
    trajectory.hidden = true;
    markers.querySelector('[aria-describedby]')?.removeAttribute('aria-describedby');
    active = null;
    popup.hidden = true;
    video.hidden = true;
    video.pause();
    video.onloadedmetadata = video.onloadeddata = video.ontimeupdate = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.removeAttribute('poster');
    draw();
  }

  function highlight(index) {
    if (revealed || active === index) return;
    clear();
    if (index == null) return;
    active = index;
    const revision = ++hoverRevision;
    const area = mapData.areas[index];
    const example = area.example;
    draw();
    showTrace(example);
    timer = setTimeout(async () => {
      title.textContent = area.name;
      detail.textContent = example ? `Round ${example.round + 1} · POV ${String(example.pov + 1).padStart(2, '0')} · ${clipTime(example.seconds)}` : '';
      video.hidden = true;
      markers.querySelector(`[data-area="${index}"]`)?.setAttribute('aria-describedby', popup.id);
      popup.hidden = false;
      position();
      if (!example) return;
      if (example.poster) video.poster = example.poster;
      if (motion.matches) {
        video.hidden = !example.poster;
        return;
      }
      try {
        let src = example.video;
        if (!src) src = await recordedPreview(example, sourceRelease);
        else if (!example.local) src = siteVideo(src);
        if (!src || revision !== hoverRevision) return;
        video.muted = true;
        video.loop = Boolean(example.video);
        video.preload = example.video ? 'none' : 'auto';
        video.onerror = () => { video.hidden = true; };
        if (example.video) video.hidden = false;
        else {
          video.onloadedmetadata = () => {
            video.currentTime = example.seconds;
          };
          const play = () => {
            if (revision !== hoverRevision || video.seeking || Math.abs(video.currentTime - example.seconds) > .2) return;
            video.hidden = false;
            position();
            video.play().catch(() => {});
          };
          video.onseeked = video.onloadeddata = play;
          video.ontimeupdate = () => {
            if (video.currentTime >= example.seconds + example.duration) video.currentTime = example.seconds;
          };
        }
        video.src = src;
        if (example.video) video.play().catch(() => {});
      } catch {}
    }, 140);
  }

  function indexAt(event) {
    const dot = event.target.closest('[data-area]');
    if (dot && !pathPrefix) return Number(dot.dataset.area);
    const box = canvas.getBoundingClientRect();
    const px = (event.clientX - box.left) * size / box.width;
    const py = (event.clientY - box.top) * size / box.height;
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    if (dot) {
      let nearest;
      let distance = Infinity;
      mapData.areas.forEach((area, index) => {
        const point = area.point ?? area.example?.point;
        if (!point) return;
        const offset = Math.hypot(point[0] - px, point[1] - py);
        if (offset < distance) {
          distance = offset;
          nearest = index;
        }
      });
      return nearest;
    }
    if (!mapData.alpha[(Math.floor(py) * size + Math.floor(px)) * 4 + 3]) return;
    return mapData.areaAt(px, py);
  }

  stage.addEventListener('pointermove', event => {
    if (mapData && event.pointerType !== 'touch') highlight(indexAt(event));
  }, {signal});
  stage.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch' && !stage.querySelector(':focus-visible')) clear();
  }, {signal});
  stage.addEventListener('click', event => {
    if (mapData && event.target === canvas) highlight(indexAt(event));
  }, {signal});
  stage.addEventListener('focusout', event => {
    if (!stage.contains(event.relatedTarget)) clear();
  }, {signal});
  window.addEventListener('scroll', position, {passive:true, signal});
  window.addEventListener('resize', position, {signal});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') clear();
  }, {signal});
  document.addEventListener('pointerdown', event => {
    if (!stage.contains(event.target)) clear();
  }, {signal});

  function renderMarkers(areas) {
    markers.replaceChildren();
    areas.forEach(({name, color, example, point = example?.point}, index) => {
      if (!point) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.area = index;
      button.setAttribute('aria-label', example ? `${name} clip` : name);
      button.style.setProperty('--place-color', color);
      button.style.left = `${point[0] * 100 / size}%`;
      button.style.top = `${point[1] * 100 / size}%`;
      button.tabIndex = markers.childElementCount === 0 ? 0 : -1;
      button.onfocus = () => highlight(index);
      button.onclick = event => highlight(event.detail ? indexAt(event) : index);
      markers.append(button);
    });
  }

  markers.addEventListener('keydown', event => {
    const direction = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1}[event.key];
    if (!direction) return;
    event.preventDefault();
    const current = event.target;
    const next = direction < 0 ? current.previousElementSibling : current.nextElementSibling;
    if (!next) return;
    current.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }, {signal});

  async function show(map, animate = false) {
    const existing = mapData?.map === map ? mapData : null;
    const current = ++selection;
    clear();
    revealed = animate ? new Map() : null;
    markers.hidden = animate;
    if (existing) {
      draw();
      return existing.areaAt;
    }
    mapData = null;
    markers.replaceChildren();
    panel.hidden = !map;
    stage.hidden = true;
    status.textContent = '';
    if (!map || !context) return;
    try {
      if (!cache.has(map)) {
        cache.set(map, Promise.all([
          loadOutline(map),
          fetch(`data/coverage/${pathPrefix}${map}-areas.json?v=heatmap-reveal`).then(response => {
            if (!response.ok) throw new Error('Map areas unavailable');
            return response.json();
          }),
        ]));
      }
      const [outline, data] = await cache.get(map);
      if (current !== selection) return;
      if (data.release_sha256 !== releaseHash) throw new Error('Map areas differ from the release');
      const cellIndex = new Map(data.cells.map(([x, y, area]) => [`${x},${y}`, area]));
      const [originX, originY, width, height] = data.grid;
      const areaAt = (x, y) => cellIndex.get(`${Math.floor((x - originX) / width)},${Math.floor((originY - y) / height)}`);
      context.clearRect(0, 0, size, size);
      context.drawImage(outline, 0, 0, size, size);
      mapData = {...data, outline, areaAt, map, alpha: context.getImageData(0, 0, size, size).data};
      draw();
      renderMarkers(data.areas);
      stage.hidden = false;
      onLoad?.(data);
      return areaAt;
    } catch {
      cache.delete(map);
      if (current === selection) status.textContent = 'Map areas unavailable';
    }
  }

  function reveal(visits, elapsed, blend) {
    if (!revealed || !mapData) return;
    for (const visit of visits) revealed.set(visit.area, visit);
    draw(elapsed, blend);
  }

  function finishReveal() {
    if (!revealed) return;
    revealed = null;
    markers.hidden = false;
    draw();
  }

  function dispose() {
    selection++;
    events.abort();
    clear();
  }

  return {show, reveal, finishReveal, dispose};
}
