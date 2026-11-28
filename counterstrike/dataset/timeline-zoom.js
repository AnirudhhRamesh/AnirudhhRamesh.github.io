const scales = [1, 2, 4, 8];

export function createTimelineZoom(controls, {viewport, seek, onZoom, video}) {
  const ruler = viewport.querySelector('[data-timeline-ruler]');
  const zoomOut = controls.querySelector('[data-timeline-zoom-out]');
  const zoomIn = controls.querySelector('[data-timeline-zoom-in]');
  const magnification = controls.querySelector('[data-timeline-zoom]');
  let level = zoomIn && zoomOut ? 1 : 0;
  let duration = 0;
  let current = 0;
  let scrubbing = false;

  function update(time, follow = false) {
    current = time;
    if (!scrubbing) seek.value = current;
    if (!(duration > 0)) {
      viewport.style.setProperty('--played', '0%');
      return;
    }
    const progress = current / duration;
    if (follow && !scrubbing && level > 0) {
      const position = 6 + (seek.clientWidth - 12) * progress;
      viewport.scrollLeft = position - (viewport.clientWidth - seek.offsetLeft) / 2;
    }
    viewport.style.setProperty('--played', `${100 * progress}%`);
  }

  function drawRuler() {
    const scale = scales[level];
    viewport.style.setProperty('--timeline-zoom', scale);
    if (magnification) magnification.value = `${scale}×`;
    if (zoomOut) zoomOut.disabled = level === 0;
    if (zoomIn) zoomIn.disabled = level === scales.length - 1;
    if (!(duration > 0)) {
      ruler.replaceChildren();
      viewport.scrollLeft = 0;
      return;
    }
    const interval = duration > 45 ? 10 : duration > 15 ? 5 : 1;
    const step = interval / scale;
    const ticks = [];
    for (let seconds = 0; seconds <= duration; seconds += step) {
      const tick = document.createElement('span');
      tick.style.setProperty('--position', `${100 * seconds / duration}%`);
      if (seconds % (interval / 4) === 0) tick.textContent = `${seconds}s`;
      tick.toggleAttribute('data-end', duration - seconds < step / 2);
      ticks.push(tick);
    }
    ruler.replaceChildren(...ticks);
  }

  function setZoom(next) {
    level = Math.max(0, Math.min(scales.length - 1, next));
    drawRuler();
    onZoom();
    update(current, true);
  }

  if (zoomOut) zoomOut.onclick = () => setZoom(level - 1);
  if (zoomIn) zoomIn.onclick = () => setZoom(level + 1);
  seek.addEventListener('pointerdown', () => { scrubbing = true; });
  for (const event of ['pointerup', 'pointercancel']) {
    window.addEventListener(event, () => { scrubbing = false; });
  }

  let frame;
  function followVideo() {
    if (video.paused || video.ended) return;
    update(video.currentTime, true);
    frame = requestAnimationFrame(followVideo);
  }
  video.addEventListener('playing', () => {
    cancelAnimationFrame(frame);
    followVideo();
  });
  for (const event of ['pause', 'waiting', 'ended', 'emptied']) {
    video.addEventListener(event, () => cancelAnimationFrame(frame));
  }

  return {
    get scale() { return scales[level]; },
    setDuration(seconds) {
      if (duration === seconds) return;
      duration = seconds;
      seek.max = duration;
      drawRuler();
    },
    update,
  };
}
