import {siteVideo} from '../shared/site-media.js';

const size = 424;
const cellGrowth = 240;
const maxCellDelay = 250;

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

export function createMapAreas(panel, popup, releaseHash, prefix = '') {
  const stage = panel.querySelector('[data-area-stage]');
  const canvas = stage.querySelector('canvas');
  const context = canvas.getContext('2d');
  const markers = stage.querySelector('[data-area-markers]');
  const status = panel.querySelector('[data-area-status]');
  const title = popup.querySelector('[data-area-name]');
  const detail = popup.querySelector('[data-area-example]');
  const video = popup.querySelector('video');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cache = new Map();
  let mapData, active, timer, revealed, selection = 0;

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
    const x = mapData.areas[active].example?.point[0] ?? size / 2;
    const left = stageBox.left + stageBox.width * x / size - width / 2;
    popup.style.left = `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`;
    popup.style.top = `${Math.max(12, Math.min(stageBox.bottom + 8, window.innerHeight - height - 12))}px`;
  }

  function clear() {
    if (active == null) return;
    clearTimeout(timer);
    markers.querySelector('[aria-describedby]')?.removeAttribute('aria-describedby');
    active = null;
    popup.hidden = true;
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    draw();
  }

  function highlight(index) {
    if (revealed) return;
    if (active === index) return;
    clear();
    if (index == null) return;
    active = index;
    draw();
    timer = setTimeout(() => {
      const area = mapData.areas[index];
      const example = area.example;
      title.textContent = area.name;
      detail.textContent = example ? `Round ${example.round + 1} · POV ${String(example.pov + 1).padStart(2, '0')} · ${clipTime(example.seconds)}` : 'Clip unavailable';
      video.hidden = !example;
      if (example) {
        video.poster = example.poster;
        if (!motion.matches) {
          video.muted = true;
          video.src = siteVideo(example.video);
          video.play().catch(() => {});
        }
      }
      markers.querySelector(`[data-area="${index}"]`)?.setAttribute('aria-describedby', popup.id);
      popup.hidden = false;
      position();
    }, 140);
  }

  function indexAt(event) {
    const dot = event.target.closest('[data-area]');
    if (dot) return Number(dot.dataset.area);
    const box = canvas.getBoundingClientRect();
    const px = (event.clientX - box.left) * size / box.width;
    const py = (event.clientY - box.top) * size / box.height;
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    if (!mapData.alpha[(Math.floor(py) * size + Math.floor(px)) * 4 + 3]) return;
    return mapData.areaAt(px, py);
  }

  stage.addEventListener('pointermove', event => {
    if (mapData && event.pointerType !== 'touch') highlight(indexAt(event));
  });
  stage.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch' && !stage.querySelector(':focus-visible')) clear();
  });
  stage.addEventListener('click', event => {
    if (mapData && event.target === canvas) highlight(indexAt(event));
  });
  stage.addEventListener('focusout', event => {
    if (!stage.contains(event.relatedTarget)) clear();
  });
  window.addEventListener('scroll', position, {passive: true});
  window.addEventListener('resize', position);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') clear();
  });
  document.addEventListener('pointerdown', event => {
    if (!stage.contains(event.target)) clear();
  });

  function renderMarkers(areas) {
    markers.replaceChildren();
    areas.forEach(({name, color, example}, index) => {
      if (!example) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.area = index;
      button.setAttribute('aria-label', `${name} clip`);
      button.style.setProperty('--place-color', color);
      button.style.left = `${example.point[0] * 100 / size}%`;
      button.style.top = `${example.point[1] * 100 / size}%`;
      button.tabIndex = markers.childElementCount === 0 ? 0 : -1;
      button.onclick = button.onfocus = () => highlight(index);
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
  });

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
          fetch(`data/coverage/${prefix}${map}-areas.json`).then(response => {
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

  return {show, reveal, finishReveal};
}
