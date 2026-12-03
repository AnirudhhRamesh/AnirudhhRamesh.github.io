import {siteVideo} from '../shared/site-media.js';

const reasons = {
  ct_killed: 'Team elimination',
  t_killed: 'Team elimination',
  bomb_defused: 'Bomb defused',
  bomb_exploded: 'Bomb exploded',
  time_ran_out: 'Time expired',
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function outcomeText([winner, reason]) {
  if (!winner) return 'Result unavailable';
  return `${winner} win · ${reasons[reason] ?? 'Round ended'}`;
}

export function createMatchPicker({grid, popup, labelMap, onSelect, allowLocalPreviews, cloudPreview, localPreview}) {
  const title = popup.querySelector('[data-preview-round]');
  const result = popup.querySelector('[data-preview-outcome]');
  const video = popup.querySelector('video');
  const status = popup.querySelector('[data-preview-message]');
  const cached = new Map();
  const cards = new Map();
  const local = allowLocalPreviews ? new URL(`http://${location.hostname}:8082/`) : null;
  let anchor, timer, request, metadata;

  function finishPreview(message = '') {
    popup.removeAttribute('data-loading');
    video.hidden = Boolean(message);
    status.textContent = message;
    status.hidden = !message;
    status.classList.remove('feature-sr-only');
  }

  video.addEventListener('error', () => {
    if (!anchor || !video.hasAttribute('src')) return;
    finishPreview('Preview unavailable');
  });

  function close() {
    clearTimeout(timer);
    request?.abort();
    if (!anchor) return;
    anchor.removeAttribute('data-hover');
    anchor.removeAttribute('aria-describedby');
    anchor = null;
    popup.hidden = true;
    popup.removeAttribute('data-loading');
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
  }

  function place() {
    if (!anchor || popup.hidden) return;
    const target = anchor.getBoundingClientRect();
    if (!anchor.isConnected || target.bottom < 0 || target.top > window.innerHeight) {
      close();
      return;
    }
    const {width, height} = popup.getBoundingClientRect();
    const left = (target.left + target.right - width) / 2;
    popup.style.left = `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`;
    popup.style.top = `${Math.max(12, Math.min(target.bottom + 8, window.innerHeight - height - 12))}px`;
  }

  async function readPreview(id, index, signal) {
    const cloud = await cloudPreview?.(id, index);
    if (cloud) return {url: cloud.hover, poster: cloud.poster};
    const key = `${id}-${index}`;
    if (metadata?.previews?.[id]?.includes(index)) {
      return {url: siteVideo(`data/match-previews/${key}.mp4`), poster: `data/match-previews/${key}.jpg`};
    }
    if (cached.has(key)) return cached.get(key);
    const current = await localPreview?.(id, index, signal);
    if (current) return current;
    if (!local) return {unavailable: 'Preview unavailable'};

    const query = new URLSearchParams({match: id, round: index, style: 'site'});
    const endpoint = new URL(`api/round-preview?${query}`, local);
    for (let attempt = 0; attempt < 60 && !signal.aborted; attempt++) {
      const response = await fetch(endpoint, {signal});
      const preview = await response.json();
      if (response.status !== 202) {
        if (preview.url) {
          const resolved = {url: new URL(preview.url, local).href, poster: new URL(preview.poster, local).href};
          cached.set(key, resolved);
          return resolved;
        }
        return preview;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    return {unavailable: 'Preview still preparing'};
  }

  function show(button, id, index, outcome) {
    if (anchor === button) return;
    close();
    anchor = button;
    button.dataset.hover = '';
    timer = setTimeout(async () => {
      const controller = new AbortController();
      request = controller;
      title.textContent = `Round ${index + 1}`;
      result.textContent = outcomeText(outcome);
      result.dataset.winner = outcome[0] ?? '';
      status.textContent = 'Preparing preview…';
      status.classList.add('feature-sr-only');
      status.hidden = false;
      video.hidden = true;
      popup.setAttribute('data-loading', '');
      popup.hidden = false;
      button.setAttribute('aria-describedby', popup.id);
      place();
      try {
        const {signal} = controller;
        const preview = await readPreview(id, index, signal);
        if (signal.aborted) return;
        if (!preview.url) {
          finishPreview(preview.unavailable ?? 'Preview unavailable');
          return;
        }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches && preview.poster) {
          const poster = new Image();
          poster.src = preview.poster;
          await poster.decode();
          if (signal.aborted) return;
          video.poster = preview.poster;
          finishPreview();
          return;
        }
        video.addEventListener('loadeddata', () => finishPreview(), {once:true, signal});
        if (preview.poster) video.poster = preview.poster;
        video.src = preview.url;
        video.play().catch(() => {});
      } catch {
        if (!controller.signal.aborted) finishPreview('Preview unavailable');
      }
    }, 170);
  }

  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, {passive: true});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });

  function render(rows, roundMetadata) {
    close();
    metadata = roundMetadata;
    cards.clear();
    grid.replaceChildren(...rows.map(row => {
      const id = row.match_id;
      const name = labelMap(row.map);
      const outcomes = metadata?.outcomes[id] ?? {};
      const card = element('article', 'viewer-match-card');
      card.dataset.map = row.map;
      card.dataset.match = id;
      const heading = element('button', 'viewer-match-heading');
      heading.type = 'button';
      heading.append(element('span', '', name), element('small', '', id));
      heading.onclick = () => onSelect(row, row.rounds[0]);
      const counts = element('div', 'viewer-match-summary');
      if (Object.keys(outcomes).length) {
        for (const side of ['CT', 'T']) {
          const wins = row.rounds.filter(index => outcomes[index]?.[0] === side).length;
          const score = element('span', '', `${wins} ${side}`);
          score.dataset.winner = side;
          score.setAttribute('aria-label', `${wins} ${side} round wins`);
          counts.append(score);
        }
      }
      counts.append(element('span', 'viewer-match-count', `${row.rounds.length} rounds`));
      const strip = element('div', 'viewer-match-sequence');
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', `${name} ${id} rounds`);
      const available = new Set(row.rounds);
      const enabled = [];
      const byRound = new Map();
      for (let index = 0; index <= (row.rounds.at(-1) ?? -1); index++) {
        const outcome = outcomes[index] ?? [];
        const button = element('button', 'viewer-match-round');
        button.type = 'button';
        button.disabled = !available.has(index);
        button.tabIndex = -1;
        button.dataset.round = index;
        button.dataset.winner = outcome[0] ?? '';
        button.setAttribute('aria-label', `Round ${index + 1} · ${button.disabled ? 'Not in release' : outcomeText(outcome)}`);
        if (!button.disabled) {
          enabled.push(button);
          byRound.set(index, button);
          button.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'touch') show(button, id, index, outcome);
          });
          button.addEventListener('pointerleave', () => {
            if (anchor === button && !button.matches(':focus-visible')) close();
          });
          button.addEventListener('focus', () => show(button, id, index, outcome));
          button.addEventListener('blur', () => {
            if (anchor === button) close();
          });
          button.onclick = () => {
            close();
            onSelect(row, index);
          };
        }
        strip.append(button);
      }
      if (enabled.length) enabled[0].tabIndex = 0;
      strip.addEventListener('keydown', event => {
        const direction = {ArrowLeft: -1, ArrowRight: 1}[event.key];
        if (!direction || !enabled.includes(event.target)) return;
        event.preventDefault();
        const next = enabled[enabled.indexOf(event.target) + direction];
        if (!next) return;
        event.target.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      });
      cards.set(id, {card, heading, byRound});
      card.append(heading, counts, strip);
      return card;
    }));
  }

  function select(match, round) {
    for (const [id, {card, heading, byRound}] of cards) {
      const current = id === match;
      card.toggleAttribute('data-selected', current);
      heading.setAttribute('aria-pressed', String(current));
      for (const [index, button] of byRound) {
        if (current && index === round) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      }
    }
  }

  return {render, select};
}
