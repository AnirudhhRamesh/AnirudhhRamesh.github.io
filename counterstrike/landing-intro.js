import {CENTER_TITLE_MS, CENTER_TITLE_FADE_MS, smoothJourney} from './mosaic-journey.js';

const SLIDE_MS = 880;
export const TITLE_SLIDE_START = CENTER_TITLE_MS - SLIDE_MS;

export function attachLandingIntro(surface, video, reduced, elapsedTime, onFinish) {
  const page = document.body;
  if (reduced.matches || location.hash || !page.classList.contains('dataset-home')) return;
  const header = page.querySelector('#dataset > .index-header');
  const chrome = [...page.querySelectorAll('.research-sidebar, #dataset > :not(.dataset-journey), .dataset-subsets, .index-footer')];
  const events = new AbortController();
  let active = true;
  let titleShown = false;
  let frame;
  page.classList.add('dataset-intro');
  chrome.forEach(element => { element.inert = true; });

  function pinTop() {
    if (!location.hash && (scrollX || scrollY)) window.scrollTo({top: 0, left: 0, behavior: 'instant'});
  }

  function finish() {
    if (!active) return;
    active = false;
    events.abort();
    cancelAnimationFrame(frame);
    surface.style.removeProperty('transform');
    page.classList.remove('dataset-intro');
    for (const property of ['veil', 'title-x', 'title-y', 'title-opacity']) page.style.removeProperty(`--intro-${property}`);
    chrome.forEach(element => { element.inert = false; });
    pinTop();
    onFinish();
  }

  function update() {
    if (!active) return;
    const elapsed = video.ended ? elapsedTime() : 0;
    const progress = (elapsed - TITLE_SLIDE_START) / SLIDE_MS;
    if (progress >= 1) return finish();
    const eased = smoothJourney(progress);
    const target = surface.parentElement.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const gutter = viewportWidth < 640 ? 12 : 24;
    const scale = Math.min((viewportWidth - 2 * gutter) / target.width, (innerHeight - 2 * gutter) / target.height);
    const x = (viewportWidth - target.width * scale) / 2 - target.left;
    const y = (innerHeight - target.height * scale) / 2 - target.top;
    surface.style.transform = `translate(${x * (1 - eased)}px, ${y * (1 - eased)}px) scale(${1 + (scale - 1) * (1 - eased)})`;
    page.style.setProperty('--intro-veil', 1 - eased);
    const origin = header.parentElement.getBoundingClientRect();
    page.style.setProperty('--intro-title-x', `${((viewportWidth - header.offsetWidth) / 2 - origin.left) * (1 - eased)}px`);
    page.style.setProperty('--intro-title-y', `${((innerHeight - header.offsetHeight) / 2 - origin.top) * (1 - eased)}px`);
    page.style.setProperty('--intro-title-opacity', smoothJourney(elapsed / CENTER_TITLE_FADE_MS));
    if (!titleShown && elapsed >= CENTER_TITLE_FADE_MS) {
      titleShown = true;
      document.dispatchEvent(new Event('landing-title-shown'));
    }
    if (video.ended) frame = requestAnimationFrame(update);
  }

  const options = {signal: events.signal};
  video.addEventListener('error', finish, options);
  video.addEventListener('ended', update, options);
  reduced.addEventListener('change', finish, options);
  window.addEventListener('resize', () => {
    if (!video.ended) update();
  }, options);
  window.addEventListener('hashchange', finish, options);
  window.addEventListener('scroll', pinTop, {...options, passive: true});
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') finish();
  }, options);
  pinTop();
  update();
  return { get active() { return active; }, finish };
}
