import {defaultRelease, loadRelease} from './release-metadata.js?v=release-01k';
import {siteVideo} from '../shared/site-media.js';

const gallery = document.querySelector('.feature-icons');
const opener = document.querySelector('.dataset-opener');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let openerVisible = false;
function updateOpener() {
  if (openerVisible && !document.hidden) {
    if (opener.paused) opener.play().catch(() => {});
  } else opener.pause();
}
new IntersectionObserver(([entry]) => {
  openerVisible = entry.isIntersecting;
  updateOpener();
}).observe(opener);
document.addEventListener('visibilitychange', updateOpener);
const maps = ['Ancient', 'Anubis', 'Cache', 'Dust II', 'Inferno', 'Mirage', 'Nuke', 'Overpass'];
const mapPlacements = [
  [17, 20, 27, 15], [51, 16, 73, 19], [84, 24, 30, 33],
  [19, 49, 72, 37], [82, 50, 27, 65],
  [19, 77, 72, 68], [52, 83, 29, 83], [84, 77, 73, 86],
];
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const featureVideo = path => local ? path : siteVideo(path);
const modalityVideo = gallery.querySelector('[data-feature-video]');
modalityVideo.addEventListener('loadeddata', () => modalityVideo.setAttribute('data-ready', ''), {once:true});

function createAtlas(stage, sources, columns, labels, mapStack = false) {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  const timeline = stage.querySelector('[data-pov-timeline]');
  const tickLabels = [];

  const tiles = labels.map((label, index) => {
    const card = document.createElement('div');
    if (mapStack) {
      card.className = 'feature-sheet';
      const [x, y, narrowX, narrowY] = mapPlacements[index];
      card.style.setProperty('--map-x', `${x}%`);
      card.style.setProperty('--map-y', `${y}%`);
      card.style.setProperty('--map-narrow-x', `${narrowX}%`);
      card.style.setProperty('--map-narrow-y', `${narrowY}%`);
    } else {
      card.className = 'feature-pov-tile';
      card.style.setProperty('--layer', index);
      card.dataset.side = index < columns ? 'CT' : 'T';
      card.style.setProperty('--col', index % columns);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 135;
    const name = document.createElement('span');
    name.textContent = label;
    card.append(canvas, name);
    if (timeline) {
      const tick = document.createElement('span');
      tick.className = 'feature-pov-tick';
      card.append(tick);
      tickLabels.push(tick);
    }
    stage.append(card);
    return canvas.getContext('2d');
  });

  const rows = Math.ceil(tiles.length / columns);
  function paint(source, width, height) {
    const tileWidth = width / columns;
    const tileHeight = height / rows;
    tiles.forEach((context, index) => {
      context.drawImage(source, index % columns * tileWidth, Math.floor(index / columns) * tileHeight,
        tileWidth, tileHeight, 0, 0, context.canvas.width, context.canvas.height);
    });
  }

  const poster = new Image();
  poster.onload = () => {
    if (video.readyState < 2) {
      paint(poster, poster.naturalWidth, poster.naturalHeight);
      if (timeline) paintClock(sources.posterTime, sources.duration);
    }
  };
  poster.src = sources.poster;

  function paintClock(seconds, duration) {
    const tick = sources.firstTick + Math.round(seconds * 64);
    for (const label of tickLabels) label.textContent = `tick ${tick}`;
    timeline.style.setProperty('--pov-progress', `${Math.min(1, seconds / duration) * 100}%`);
  }

  function paintVideo(seconds = Math.floor(video.currentTime * 16) / 16) {
    if (video.readyState < 2) return;
    paint(video, video.videoWidth, video.videoHeight);
    if (timeline && video.duration > 0) paintClock(seconds, video.duration);
  }
  if (video.requestVideoFrameCallback) {
    function update(_, frame) {
      paintVideo(frame.mediaTime);
      video.requestVideoFrameCallback(update);
    }
    video.requestVideoFrameCallback(update);
  } else {
    video.addEventListener('timeupdate', () => paintVideo());
  }

  return playing => {
    if (playing) {
      if (!video.hasAttribute('src')) video.src = sources.local ? sources.video : featureVideo(sources.video);
      if (video.paused) video.play().catch(() => {});
    } else {
      video.pause();
    }
  };
}

const mapStage = gallery.querySelector('[data-feature-maps]');
const povStage = gallery.querySelector('[data-feature-povs]');
const featuredRound = await fetch('../cs10k/media/feature-round.json')
  .then(response => response.ok ? response.json() : null).catch(() => null);
const dust2 = {poster: 'data/feature-povs-10k.webp', video: 'data/feature-povs-10k.mp4', local: true};
const playMaps = createAtlas(mapStage, {
  poster: 'data/feature-maps.webp',
  video: 'data/feature-maps.mp4',
}, 4, maps, true);
const playPovs = createAtlas(povStage, {
  ...dust2,
  firstTick: featuredRound?.firstTick ?? 0,
  posterTime: 2,
  duration: 8,
}, 5, (featuredRound?.povs ?? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).map(pov => `P${String(pov).padStart(2, '0')}`));

const hours = gallery.querySelector('[data-feature-hours]');
const release = await loadRelease(defaultRelease).catch(() => null);
const number = new Intl.NumberFormat('en');
const totalHours = release ? Math.floor(release.pov_seconds / 3600) : Number(hours.textContent.replaceAll(',', ''));
gallery.querySelector('[data-feature-total-label]').textContent = `${number.format(totalHours)} `;
if (release?.synchronized_ticks != null) {
  const synchronizedHours = release.synchronized_ticks / release.tick_rate / 3600;
  gallery.querySelector('[data-feature-sync-hours]').textContent = number.format(Math.floor(synchronizedHours));
}
const comma = document.createElement('span');
comma.className = 'feature-comma';
comma.textContent = ',';
const reels = [10000, 1000, 100, 10, 1].map(place => {
  const window = document.createElement('span');
  window.className = 'feature-reel';
  const strip = document.createElement('span');
  for (const value of '01234567890') {
    const digit = document.createElement('span');
    digit.textContent = value;
    strip.append(digit);
  }
  window.append(strip);
  return {place, window, strip};
});
const digitWindows = reels.map(reel => reel.window);
digitWindows.splice(2, 0, comma);
hours.replaceChildren(...digitWindows);

function showHours(value) {
  for (const {place, window, strip} of reels) {
    const digits = value / place;
    const step = Math.floor(digits);
    const digit = step % 10;
    const fraction = digits - step;
    const roll = step >= Math.floor(totalHours / place) ? 0
      : place === 1 ? fraction : Math.max(0, (fraction - .8) / .2);
    strip.style.transform = `translateY(-${digit + roll}em)`;
    window.style.display = place === 1 || value >= place - .5 ? '' : 'none';
  }
  comma.style.display = value >= 999.5 ? '' : 'none';
}
showHours(0);

let hoursStart;
let hoursAnimation = null;
const hoursDuration = 2900;

function finishHours() {
  if (hoursAnimation !== null) cancelAnimationFrame(hoursAnimation);
  hoursAnimation = null;
  hours.textContent = number.format(totalHours);
  hours.setAttribute('data-complete', '');
}

function tickHours(now) {
  hoursStart ??= now;
  const progress = Math.min(1, Math.max(0, (now - hoursStart - 150) / (hoursDuration - 150)));
  if (progress >= 1) return finishHours();
  showHours(totalHours * progress ** 2.5);
  hoursAnimation = requestAnimationFrame(tickHours);
}

const hoursCard = hours.closest('figure');
const modalityCard = modalityVideo.closest('figure');
const inputsCard = gallery.querySelector('.feature-inputs-card');
const mapCard = mapStage.closest('figure');
const povCard = povStage.closest('figure');
const visible = new Set();

function updatePlayback() {
  const motion = !reducedMotion.matches && !document.hidden;
  const playing = motion && visible.has(gallery);
  if (playing) gallery.setAttribute('data-started', '');
  gallery.toggleAttribute('data-playing', playing);
  if (motion && (visible.has(modalityCard) || visible.has(inputsCard))) {
    if (!modalityVideo.hasAttribute('src')) modalityVideo.src = featureVideo(modalityVideo.dataset.src);
    if (modalityVideo.paused) modalityVideo.play().catch(() => {});
  } else {
    modalityVideo.pause();
  }
  playMaps(motion && visible.has(mapCard));
  playPovs(motion && visible.has(povCard));

  if (hours.hasAttribute('data-complete')) return;
  if (reducedMotion.matches) finishHours();
  else if (motion && visible.has(hoursCard) && hoursAnimation === null) hoursAnimation = requestAnimationFrame(tickHours);
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) visible.add(entry.target);
    else visible.delete(entry.target);
  }
  updatePlayback();
});
for (const element of [gallery, modalityCard, inputsCard, mapCard, povCard, hoursCard]) observer.observe(element);
reducedMotion.addEventListener('change', updatePlayback);
document.addEventListener('visibilitychange', updatePlayback);
updatePlayback();
