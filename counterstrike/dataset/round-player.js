export const previewOrigin = 'http://127.0.0.1:8974';
export const indexedOrigin = 'https://dmievyerqtcch.cloudfront.net';
const tickRate = 64;
const teamOrder = ['CT', 'T'];

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

export class RoundPlayer {
  constructor({grid, release, match, round, weapons, indexed = false, onTime, onMasks, onDepth, onEvents, onPlaybackChange, onAudio}) {
    this.grid = grid;
    this.indexed = indexed;
    this.query = new URLSearchParams({release, match, round:String(round).padStart(3, '0')});
    this.options = {matchId:match, round, weapons, radar:null};
    this.onTime = onTime;
    this.onMasks = onMasks;
    this.onDepth = onDepth;
    this.onEvents = onEvents;
    this.onPlaybackChange = onPlaybackChange;
    this.onAudio = onAudio;
    this.rate = 1;
    this.requests = new AbortController();
    this.players = [];
    this.events = [];
    this.time = 0;
    this.startedAt = null;
    this.mode = 'rgb';
    this.showHUD = true;
    this.showBoxes = false;
    this.audio = new Audio();
    this.audio.preload = 'none';
  }

  async read(which) {
    const base = this.indexed ? `${indexedOrigin}/api/indexed-round` : '/__dev/round-preview';
    const response = await fetch(`${base}/${which}?${this.query}`, {signal:this.requests.signal});
    if (!response.ok) throw new Error('Preview unavailable');
    return response.json();
  }

  async load() {
    const [{players, map}, views] = await Promise.all([this.read('timing'), this.read('views')]);
    if (this.requests.signal.aborted) return;
    if (!teamOrder.every(team => players.filter(player => player.team === team).length === 5)) {
      throw new Error('Incomplete round preview');
    }
    this.options.mapName = map;
    const start = Math.min(...players.map(player => player.tick));
    this.options.startTick = start;
    this.duration = Math.max(...players.map(player => (player.tick - start) / tickRate + player.frames / player.fps));
    this.grid.replaceChildren(...teamOrder.map(team => {
      const row = node('div', 'viewer-team-row');
      row.dataset.team = team;
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', team);
      row.append(node('span', 'viewer-team-label', team));
      for (const player of players.filter(player => player.team === team).sort((a, b) => a.pov - b.pov)) {
        const tile = node('div', 'viewer-pov-tile');
        const video = node('video');
        video.playsInline = true;
        video.muted = true;
        video.preload = 'auto';
        video.playbackRate = this.rate;
        const label = `P${String(player.pov).padStart(2, '0')}`;
        video.setAttribute('aria-label', `${team} ${label}`);
        const overlay = node('input-overlay');
        const status = node('span', 'viewer-pov-status', 'Loading…');
        const death = node('span', 'viewer-pov-death');
        death.hidden = true;
        death.setAttribute('role', 'img');
        death.setAttribute('aria-label', 'Player eliminated');
        const audioButton = node('button', 'viewer-pov-audio');
        audioButton.type = 'button';
        audioButton.setAttribute('aria-label', `Listen to ${team} ${label}`);
        audioButton.setAttribute('aria-pressed', 'false');
        overlay.hidden = true;
        tile.append(video, status, overlay, death, audioButton, node('span', 'viewer-pov-label', label));
        row.append(tile);
        const view = {...player, video, overlay, death, audioButton, tile, offset:(player.tick - start) / tickRate, frame:-1};
        audioButton.onclick = event => {
          event.stopPropagation();
          this.setAudio(this.audioPlayer !== view, view);
          if (this.audioPlayer && !this.playing) this.play();
        };
        this.players.push(view);
        video.addEventListener('loadstart', () => {
          status.hidden = false;
          status.textContent = 'Loading…';
        });
        video.addEventListener('error', () => {
          status.hidden = false;
          status.textContent = 'Unavailable';
        });
        video.addEventListener('loadeddata', () => {
          if (this.requests.signal.aborted) return;
          status.hidden = true;
          this.sync(view, true);
          if (this.autoplay && this.players.every(player => player.video.readyState >= 2)) this.play();
        });
        video.addEventListener('seeked', () => this.updateHUD());
      }
      return row;
    }));
    this.autoplay = true;
    this.applyViews(views);
    this.onTime(this.time, this.duration);
    this.startTimer = setTimeout(() => {
      if (this.autoplay && this.players.some(player => player.video.readyState >= 2)) this.play();
    }, 4500);
    this.loadLabels();
  }

  async loadLabels() {
    try {
      const [{players, events}] = await Promise.all([this.read('labels'), import('../shared/input-overlay.js?v=lazy-update')]);
      if (this.requests.signal.aborted) return;
      for (const player of this.players) {
        player.deathTick = events.find(event => event.event === 'player_death' &&
          event.player_id === player.pov && event.tick >= player.tick)?.tick;
      }
      const labels = new Map(players.map(player => [player.id, player.hud]));
      this.events = events;
      this.onEvents?.(events);
      for (const player of this.players) {
        const hud = labels.get(player.id);
        if (!hud) continue;
        player.actions = Object.entries(hud.actions);
        player.states = Object.entries(hud.states);
      }
      this.updateHUD();
    } catch {}
  }

  applyViews(views) {
    this.views = views;
    const status = mode => {
      const states = this.players.map(player => views[player.id]?.[mode]?.state);
      const ready = states.every(state => state === 'ready');
      return [ready, !ready && states.some(state => state === 'preparing')];
    };
    const masks = status('rgb-masks');
    const depth = status('depth');
    this.onMasks(...masks);
    this.onDepth?.(...depth);
    this.setMode(this.mode);
    if (masks[1] || depth[1]) this.masksTimer = setTimeout(async () => {
      try {
        const updated = await this.read('views');
        if (!this.requests.signal.aborted) this.applyViews(updated);
      } catch {
        if (this.requests.signal.aborted) return;
        this.onMasks(masks[0], false);
        this.onDepth?.(depth[0], false);
      }
    }, 2500);
  }

  get depth() { return this.mode === 'depth'; }
  get masked() { return this.mode === 'rgb-masks'; }

  setMode(mode) {
    this.mode = mode;
    for (const player of this.players) {
      const view = this.views[player.id]?.[mode];
      if (!view?.url) continue;
      // Split the two rows between loopback hosts so the browser can open all ten streams.
      const host = player.team === 'T' ? 'localhost' : '127.0.0.1';
      const origin = (this.indexed ? indexedOrigin : previewOrigin).replace('127.0.0.1', host);
      const source = new URL(view.url, origin).href;
      if (player.video.src !== source) player.video.src = source;
    }
  }

  get playing() { return this.startedAt != null; }

  setRate(rate) {
    this.rate = rate;
    if (this.playing) this.startedAt = performance.now() - this.time * 1000 / rate;
    for (const {video} of this.players) video.playbackRate = rate;
    this.audio.playbackRate = rate;
  }

  play() {
    if (this.playing || !this.duration) return;
    this.autoplay = false;
    clearTimeout(this.startTimer);
    if (this.time >= this.duration) this.seek(0);
    this.startedAt = performance.now() - this.time * 1000 / this.rate;
    this.onPlaybackChange(true);
    this.animate();
  }

  pause() {
    this.autoplay = false;
    clearTimeout(this.startTimer);
    this.startedAt = null;
    this.buffering = false;
    cancelAnimationFrame(this.animation);
    for (const {video} of this.players) video.pause();
    this.audio.pause();
    this.onPlaybackChange(false);
  }

  seek(time) {
    this.time = Math.max(0, Math.min(time, this.duration));
    if (this.playing) this.startedAt = performance.now() - this.time * 1000 / this.rate;
    this.update(true);
  }

  setAudio(enabled, player = this.players[0]) {
    this.audioPlayer = enabled ? player : null;
    for (const entry of this.players) {
      const selected = entry === this.audioPlayer;
      entry.audioButton.setAttribute('aria-pressed', String(selected));
      entry.tile.toggleAttribute('data-audio', selected);
    }
    this.onAudio?.(Boolean(this.audioPlayer));
    if (!this.audioPlayer) {
      this.audio.removeAttribute('src');
      this.audio.load();
      return;
    }
    const params = new URLSearchParams({clip:player.id, mode:'audio.flac', preview:'1'});
    this.audio.src = this.indexed ? new URL(player.audio, indexedOrigin).href : `${previewOrigin}/media?${params}`;
    this.audio.onloadeddata = () => this.sync({...player, video:this.audio}, true);
    this.sync({...player, video:this.audio}, true);
  }

  sync(player, force = false) {
    const {video, offset, fps, frames} = player;
    if (video.readyState < 1) return;
    const time = this.time - offset;
    const target = Math.max(0, Math.min(time, (frames - 1) / fps, video.duration || Infinity));
    const drift = Math.abs(video.currentTime - target);
    const now = performance.now();
    const canCorrect = !video.seeking && video.readyState >= 3 && now - (player.lastCorrection ?? -Infinity) > 1200;
    if ((force && drift > .025) || (canCorrect && drift > .42)) {
      player.lastCorrection = now;
      video.currentTime = target;
    }
    const shouldPlay = this.playing && !this.buffering && time >= 0 && time < frames / fps;
    if (shouldPlay && video.paused && video.readyState >= 2) video.play().catch(() => {});
    else if (!shouldPlay && !video.paused) video.pause();
  }

  setHUD(visible) {
    this.showHUD = visible;
    for (const player of this.players) player.overlay.hidden = !visible || !player.actions;
    if (visible) this.updateHUD();
  }

  async setBoxes(visible) {
    this.showBoxes = visible;
    if (!visible) {
      for (const player of this.players) if (player.boxCanvas) player.boxCanvas.hidden = true;
      return;
    }
    this.boxes ??= this.read('boxes').catch(error => {
      this.boxes = null;
      throw error;
    });
    const frames = await this.boxes;
    if (this.requests.signal.aborted || !this.showBoxes) return;
    for (const player of this.players) {
      if (!player.boxCanvas) {
        player.boxCanvas = node('canvas', 'viewer-indexed-boxes');
        player.boxCanvas.setAttribute('aria-hidden', 'true');
        player.tile.append(player.boxCanvas);
      }
      player.boxCanvas.hidden = false;
      player.boxFrames = frames[player.pov];
      player.boxFrame = -1;
    }
    this.updateHUD();
  }

  drawBoxes(player, frame) {
    if (!this.showBoxes || !player.boxCanvas || player.boxFrame === frame) return;
    player.boxFrame = frame;
    const canvas = player.boxCanvas;
    if (canvas.width !== player.video.videoWidth || canvas.height !== player.video.videoHeight) {
      canvas.width = player.video.videoWidth;
      canvas.height = player.video.videoHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#ffe36d';
    ctx.fillStyle = '#ffe36d';
    ctx.lineWidth = 3;
    ctx.font = 'bold 22px sans-serif';
    for (const [id, x1, y1, x2, y2] of player.boxFrames?.[frame] ?? []) {
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      ctx.fillText(`P${String(id + 1).padStart(2, '0')}`, x1 + 3, Math.max(20, y1 - 3));
    }
  }

  updateHUD() {
    const tick = this.options.startTick + this.time * tickRate;
    for (const player of this.players) {
      player.death.hidden = player.deathTick == null || tick < player.deathTick;
      if (player.video.readyState < 2 || player.video.seeking) continue;
      const frame = Math.min(player.frames - 1, Math.floor(player.video.currentTime * player.fps + 1e-7));
      this.drawBoxes(player, frame);
      if (!this.showHUD || !player.actions) continue;
      if (frame === player.frame) continue;
      player.frame = frame;
      const action = Object.fromEntries(player.actions.map(([key, values]) => [key, values[frame]]));
      const state = Object.fromEntries(player.states.map(([key, values]) => [key, values[frame]]));
      player.overlay.update(action, state, {...this.options, pov:player.pov, team:player.team, events:this.events, elapsed:this.time});
      player.overlay.hidden = false;
    }
  }

  update(force = false) {
    for (const player of this.players) this.sync(player, force);
    if (this.audioPlayer) this.sync({...this.audioPlayer, video:this.audio}, force);
    this.updateHUD();
    this.onTime(this.time, this.duration);
  }

  animate() {
    if (!this.playing) return;
    const now = performance.now();
    const streams = this.players.filter(player =>
      !player.video.error && this.time >= player.offset && this.time < player.offset + player.frames / player.fps);
    const waiting = streams.some(({video}) => video.seeking || video.readyState < 2);
    if (waiting || this.buffering) this.startedAt = now - this.time * 1000 / this.rate;
    this.buffering = waiting;
    if (!waiting) this.time = Math.min(this.duration, (now - this.startedAt) * this.rate / 1000);
    this.update();
    if (this.time >= this.duration) this.pause();
    else this.animation = requestAnimationFrame(() => this.animate());
  }

  dispose() {
    this.requests.abort();
    clearTimeout(this.masksTimer);
    this.pause();
    this.setAudio(false);
    for (const {video} of this.players) {
      video.removeAttribute('src');
      video.load();
    }
    this.grid.replaceChildren();
  }
}
