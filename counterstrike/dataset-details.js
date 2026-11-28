import {weaponName} from './shared/video-hud.js';

function positionSubsetOverlay(list) {
  const trigger = list.parentElement.querySelector('button').getBoundingClientRect();
  const bounds = list.getBoundingClientRect();
  const left = Math.max(8, Math.min(trigger.left, document.documentElement.clientWidth - bounds.width - 8));
  const below = trigger.bottom + 4;
  list.style.left = `${left}px`;
  list.style.top = `${below + bounds.height <= innerHeight - 8 ? below : Math.max(8, trigger.top - bounds.height - 4)}px`;
}

function compactSubsetList(list, preferred) {
  const items = [...list.children];
  if (items.length < 2) return;
  const row = document.createElement('div');
  row.className = 'subset-facts';
  const chips = list.cloneNode(false);
  chips.classList.add('subset-chip-row');
  const previews = [...preferred, ...items.filter(item => !preferred.includes(item))].map(item => item.cloneNode(true));
  chips.append(...previews);

  const more = document.createElement('button');
  more.type = 'button';
  more.setAttribute('aria-label', `Show all ${list.children.length} ${list.classList.contains('dataset-modalities') ? 'modalities' : 'maps'}`);
  const moreCell = document.createElement('li');
  moreCell.className = 'subset-more';
  moreCell.append(more);
  chips.append(moreCell);
  list.before(row);
  row.append(chips, list);
  list.popover = 'auto';
  list.classList.add('subset-popover');
  more.popoverTargetElement = list;

  let width;
  function fit() {
    if (chips.clientWidth === width || !chips.clientWidth) return;
    width = chips.clientWidth;
    previews.forEach(chip => { chip.hidden = false; });
    moreCell.hidden = true;
    if (chips.scrollWidth <= width + 1) {
      if (list.matches(':popover-open')) list.hidePopover();
      return;
    }
    moreCell.hidden = false;
    let hidden = 0;
    do {
      previews[previews.length - ++hidden].hidden = true;
      more.textContent = `+${hidden} more`;
    } while (chips.scrollWidth > width + 1 && hidden < previews.length);
    if (list.matches(':popover-open')) positionSubsetOverlay(list);
  }
  new ResizeObserver(fit).observe(chips);
  fit();

  let closeTimer;
  const keepOpen = () => clearTimeout(closeTimer);
  const openOnHover = event => {
    if (event.pointerType !== 'mouse' || moreCell.hidden) return;
    keepOpen();
    list.showPopover();
    positionSubsetOverlay(list);
  };
  const closeOnLeave = event => {
    if (event.pointerType === 'mouse') closeTimer = setTimeout(() => list.hidePopover(), 150);
  };
  chips.addEventListener('pointerenter', openOnHover);
  chips.addEventListener('pointerleave', closeOnLeave);
  list.addEventListener('pointerenter', keepOpen);
  list.addEventListener('pointerleave', closeOnLeave);
  list.addEventListener('toggle', () => {
    if (list.matches(':popover-open')) positionSubsetOverlay(list);
    else keepOpen();
  });
}

export function prepareSubsets(subsets) {
  if (!HTMLElement.prototype.showPopover) return;
  for (const card of subsets.querySelectorAll('[data-scale-card]')) {
    const maps = card.querySelector('.dataset-map-labels');
    const share = item => parseFloat(item.querySelector('.share-ring').style.getPropertyValue('--share'));
    const largest = [...maps.children].reduce((best, item) => share(item) > share(best) ? item : best);
    compactSubsetList(maps, [largest]);
    const modalities = card.querySelector('.dataset-modalities');
    const primary = [...modalities.children].filter(item => ['RGB', 'Masks', 'Depth'].includes(item.textContent));
    compactSubsetList(modalities, primary);
  }
  function reposition() {
    const open = subsets.querySelector('.subset-popover:popover-open');
    if (open) positionSubsetOverlay(open);
  }
  document.addEventListener('scroll', reposition, {capture: true, passive: true});
  window.addEventListener('resize', reposition);
}

function drawStereoWave(wave, sample) {
  const {context, values, side, ink} = wave;
  const {width, height} = context.canvas;
  const bars = 32;
  const step = width / bars;
  context.clearRect(0, 0, width, height);
  context.fillStyle = ink;
  for (let i = 0; i < bars; i++) {
    const level = (values[sample - 2 * (bars - 1 - i)] ?? 0) / 255;
    const amplitude = Math.max(.5, level * (height / 2 - 1));
    const x = (side === 'left' ? i : bars - 1 - i) * step;
    context.globalAlpha = .68 + .32 * i / (bars - 1);
    context.fillRect(x, height / 2 - amplitude, step - 1.5, amplitude * 2);
  }
}

function watchRecordedFrames(video, fps, frameCount, startFrame, draw) {
  let previous = -1;
  function paint(seconds = video.currentTime) {
    const frame = Math.min(frameCount - 1, startFrame + Math.floor(seconds * fps + 1e-7));
    if (frame === previous) return;
    previous = frame;
    draw(frame, seconds);
  }
  if (video.requestVideoFrameCallback) {
    const update = (_, metadata) => {
      paint(metadata.mediaTime);
      video.requestVideoFrameCallback(update);
    };
    video.requestVideoFrameCallback(update);
  } else {
    video.addEventListener('timeupdate', () => paint());
  }
  video.addEventListener('seeked', () => paint());
  paint();
}

async function prepareRecordedInputs(illustration, preview) {
  const response = await fetch(new URL('media/modalities/segment-01-hud.json?v=pov-events', import.meta.url));
  if (!response.ok) throw new Error('Could not load Segment 01 actions and states');
  const {fps, actions, states, stereo, events, weapons, pov} = await response.json();
  const startFrame = Number(preview.dataset.sourceStartFrame ?? 0);
  const startTime = startFrame / fps;
  const controls = illustration.querySelector('[data-feature-controls]');
  const previewKeys = [...controls.querySelectorAll('[data-input]')];
  const mouse = controls.querySelector('[data-feature-mouse]');
  const health = controls.querySelector('[data-feature-health]');
  const armor = controls.querySelector('[data-feature-armor]');
  const waves = [...preview.closest('.feature-modalities').querySelectorAll('[data-feature-wave]')].map(canvas => {
    const side = canvas.dataset.featureWave;
    const values = stereo[side].slice(Math.round(startTime * stereo.rate));
    return {side, context:canvas.getContext('2d'), values, ink:getComputedStyle(canvas).color};
  });
  const eventList = illustration.querySelector('[data-feature-events]');
  const eventWindow = eventList.parentElement;
  function playerLabel(id) {
    const label = document.createElement('span');
    label.textContent = `P${id}`;
    if (id === pov) {
      label.className = 'feature-event-pov';
      label.title = 'Current POV';
    }
    return label;
  }
  const notices = events.filter(event => event.time >= startTime).map(event => {
    const element = document.createElement('li');
    element.dataset.event = event.type;
    element.hidden = true;
    const kill = event.type === 'player_death';
    const player = kill ? event.attacker_id : event.player_id;
    if (kill && event.player_id === pov) element.dataset.povOutcome = 'death';
    else if (kill && event.attacker_id === pov) element.dataset.povOutcome = 'kill';
    if (player != null) element.append(playerLabel(player));
    if (event.weapon_id != null) {
      const icon = document.createElement('img');
      icon.className = 'feature-event-weapon';
      icon.alt = weaponName(event.weapon_id, weapons);
      icon.title = icon.alt;
      icon.src = new URL(`shared/assets/weapons/${event.weapon_id}.svg`, import.meta.url);
      element.append(icon);
    }
    element.append(kill ? playerLabel(event.player_id) : event.label);
    eventList.append(element);
    return {time:event.time - startTime, element};
  });
  let visibleCount = 0;
  function fitEvents(slide = false) {
    const first = notices[0]?.element;
    const last = notices[visibleCount - 1]?.element;
    const overflow = last ? last.offsetTop + last.offsetHeight - eventWindow.clientHeight : 0;
    const firstFitting = overflow > 0
      ? notices.slice(0, visibleCount).find(({element}) => element.offsetTop >= overflow)?.element ?? last
      : first;
    eventList.toggleAttribute('data-sliding', slide && overflow > 0);
    eventList.style.setProperty('--event-offset', `${-(firstFitting?.offsetTop ?? 0)}px`);
  }
  new ResizeObserver(() => fitEvents()).observe(eventWindow);

  watchRecordedFrames(preview, fps, actions.fire.length, startFrame, (frame, seconds) => {
    previewKeys.forEach(key => key.toggleAttribute('data-active', Boolean(actions[key.dataset.input][frame])));
    mouse.toggleAttribute('data-fire', Boolean(actions.fire[frame]));
    mouse.toggleAttribute('data-alt-fire', Boolean(actions.rightclick[frame]));
    mouse.style.setProperty('--aim-x', `${-Math.tanh(actions.delta_yaw[frame] / 2) * 8}px`);
    mouse.style.setProperty('--aim-y', `${Math.tanh(actions.delta_pitch[frame] / 2) * 8}px`);
    health.textContent = states.health[frame];
    health.toggleAttribute('data-low', states.health[frame] <= 25);
    armor.textContent = states.armor_value[frame];

    waves.forEach(wave => drawStereoWave(wave, Math.floor(seconds * stereo.rate)));
    const nextCount = notices.filter(notice => notice.time <= seconds).length;
    if (nextCount !== visibleCount) {
      const slide = nextCount > visibleCount;
      visibleCount = nextCount;
      notices.forEach(({element}, index) => { element.hidden = index >= visibleCount; });
      fitEvents(slide);
    }
  });
}

export function attachDatasetFeatures(modalities) {
  const illustration = modalities.querySelector('.feature-inputs-art');
  const preview = modalities.querySelector('[data-feature-video]');
  if (!illustration || !preview) return;
  const template = modalities.querySelector('#feature-controls');
  illustration.querySelector('[data-feature-controls]').append(template.content.cloneNode(true));
  prepareRecordedInputs(illustration, preview).catch(console.warn);
}
