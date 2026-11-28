const tickRate = 64;

function element(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export class CloudRoundLayers {
  constructor(video, grid, clip, weapons, onAudio) {
    this.video = video;
    this.grid = grid;
    this.clip = clip;
    this.weapons = weapons;
    this.onAudio = onAudio;
    this.requests = new AbortController();
    this.audio = new Audio();
    this.audio.preload = 'auto';
    grid.style.setProperty('--gap-x', `${100 * clip.gap / clip.width}%`);
    grid.style.setProperty('--gap-y', `${100 * clip.gap / clip.height}%`);
    this.tiles = clip.tracks.map(track => {
      const tile = element('div', 'viewer-cloud-tile');
      tile.dataset.team = track.team;
      const button = element('button', 'viewer-pov-audio');
      const label = element('span', 'viewer-pov-label');
      label.textContent = `P${String(track.pov).padStart(2, '0')}`;
      button.type = 'button';
      button.setAttribute('aria-label', `Listen to ${track.team} ${label.textContent}`);
      button.setAttribute('aria-pressed', 'false');
      button.onclick = event => {
        event.stopPropagation();
        const selected = this.selected === track ? null : track;
        if (selected && this.video.paused) this.video.play().catch(() => {});
        this.selectAudio(selected);
      };
      const hud = element('input-overlay');
      const boxes = element('canvas', 'viewer-cloud-boxes');
      const death = element('span', 'viewer-pov-death');
      death.setAttribute('role', 'img');
      death.setAttribute('aria-label', 'Player eliminated');
      boxes.width = clip.tileWidth;
      boxes.height = clip.tileHeight;
      hud.hidden = boxes.hidden = death.hidden = true;
      tile.append(boxes, hud, death, button, label);
      return {tile, button, hud, boxes, death, track, frame:-1};
    });
    grid.replaceChildren(...this.tiles.map(entry => entry.tile));
    grid.hidden = false;
    const listeners = {signal:this.requests.signal};
    if (clip.masked) {
      const maskVideo = element('video', 'viewer-mask-video');
      maskVideo.muted = true;
      maskVideo.playsInline = true;
      maskVideo.hidden = true;
      maskVideo.setAttribute('aria-hidden', 'true');
      grid.before(maskVideo);
      this.maskVideo = maskVideo;
      for (const event of ['loadedmetadata', 'loadeddata', 'canplay', 'seeked', 'playing']) {
        maskVideo.addEventListener(event, () => this.syncMask(), listeners);
      }
      maskVideo.addEventListener('error', () => {
        this.setMasks(false);
        maskVideo.removeAttribute('src');
        maskVideo.load();
        grid.dispatchEvent(new CustomEvent('layer-unavailable', {detail:'masks'}));
      }, listeners);
    }
    const update = () => this.paint(video.currentTime);
    for (const event of ['loadeddata','seeked','timeupdate','playing','pause','waiting','seeking','ratechange','ended','emptied']) {
      video.addEventListener(event, update, listeners);
    }
    for (const event of ['loadedmetadata', 'canplay', 'seeked']) this.audio.addEventListener(event, () => this.syncAudio(), listeners);
    this.scheduleFrame();
  }

  scheduleFrame() {
    if (!this.video.requestVideoFrameCallback || this.requests.signal.aborted) return;
    this.callback = this.video.requestVideoFrameCallback((_, frame) => {
      this.paint(frame.mediaTime);
      this.scheduleFrame();
    });
  }

  selectAudio(track) {
    this.audio.pause();
    this.audioStarting = null;
    this.selected = track;
    if (track) {
      this.lastAudioTrack = track;
      this.audio.src = track.audio;
      this.audio.playbackRate = this.video.playbackRate;
      const offset = (track.tick - this.clip.firstTick) / tickRate;
      this.audio.currentTime = Math.max(0, this.video.currentTime - offset);
      this.syncAudio();
    } else {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    for (const entry of this.tiles) {
      const selected = entry.track === track;
      entry.tile.toggleAttribute('data-audio', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    this.onAudio(Boolean(track));
  }

  toggleAudio() {
    this.selectAudio(this.selected ? null : this.lastAudioTrack ?? this.tiles[0].track);
  }

  syncAudio() {
    if (!this.selected || this.audio.readyState < 1) return;
    const {video, audio, selected} = this;
    const time = video.currentTime - (selected.tick - this.clip.firstTick) / tickRate;
    const active = time >= 0 && time < selected.frames * selected.stride / tickRate;
    audio.playbackRate = video.playbackRate;
    const playing = active && !video.paused && !video.seeking && !video.ended && video.readyState >= 3;
    if (!playing || audio.seeking) audio.pause();
    if (!active || audio.seeking) return;
    if (Math.abs(audio.currentTime - time) > .18) {
      audio.pause();
      audio.currentTime = time;
      return;
    }
    if (playing && audio.paused && audio.readyState >= 3) this.playAudio();
  }

  playAudio() {
    if (this.audioStarting) return;
    const starting = this.audio.play();
    this.audioStarting = starting;
    starting.catch(() => {}).finally(() => {
      if (this.audioStarting === starting) this.audioStarting = null;
    });
  }

  setMasks(enabled) {
    const mask = this.maskVideo;
    if (!mask) return;
    this.wantMasks = enabled;
    if (enabled && !mask.hasAttribute('src')) mask.src = this.clip.masked;
    this.syncMask();
    this.reportLoading('masks', enabled && mask.hidden);
  }

  reportLoading(name, loading) {
    this.grid.dispatchEvent(new CustomEvent('layer-loading', {detail:{name, loading}}));
  }

  syncMask() {
    const mask = this.maskVideo;
    if (!mask) return;
    const video = this.video;
    if (!this.wantMasks || video.seeking || video.readyState < 2) {
      mask.hidden = true;
      if (!mask.paused) mask.pause();
      return;
    }
    if (mask.readyState < 1 || mask.seeking) {
      mask.hidden = true;
      return;
    }

    const time = Math.min(video.currentTime, mask.duration);
    const playing = !video.paused && !video.ended && video.readyState >= 3;
    const tolerance = (playing ? 2.5 : 0.5) / this.clip.fps;
    if (Math.abs(mask.currentTime - time) > tolerance) {
      mask.hidden = true;
      mask.currentTime = time;
      return;
    }

    const ready = mask.readyState >= 2;
    if (ready && mask.hidden) this.reportLoading('masks', false);
    mask.hidden = !ready;
    mask.playbackRate = video.playbackRate;
    if (!playing && !mask.paused) mask.pause();
    if (playing && mask.paused && !mask.ended && !this.maskStarting) {
      this.maskStarting = true;
      mask.play().catch(() => {}).finally(() => { this.maskStarting = false; });
    }
  }

  setLayers({hud, boxes}) {
    this.wantHUD = hud;
    this.wantBoxes = boxes;
    for (const entry of this.tiles) {
      if (!hud) entry.hud.hidden = true;
      if (!boxes) entry.boxes.hidden = true;
      entry.frame = -1;
    }
    this.paint(this.video.currentTime);
    this.reportLoading('boxes', boxes && !this.boxFrames);
    if (hud && !this.labels && !this.loadingHUD) this.loadHUD();
    if (boxes && !this.boxFrames && !this.loadingBoxes) this.loadBoxes();
  }

  async loadHUD() {
    this.loadingHUD = true;
    try {
      const [response] = await Promise.all([
        fetch(this.clip.hud, {signal:this.requests.signal}),
        import('../shared/input-overlay.js'),
      ]);
      if (!response.ok) throw new Error('HUD labels unavailable');
      const {players, events} = await response.json();
      if (this.requests.signal.aborted) return;
      this.labels = new Map(players.filter(p => p.hud).map(p => [p.pov, {
        actions:Object.entries(p.hud.actions), states:Object.entries(p.hud.states),
      }]));
      this.events = events;
      for (const entry of this.tiles) entry.frame = -1;
      this.paint(this.video.currentTime);
    } catch (error) {
      if (!this.requests.signal.aborted) this.grid.dispatchEvent(new CustomEvent('layer-unavailable', {detail:'hud'}));
    } finally {
      this.loadingHUD = false;
    }
  }

  async loadBoxes() {
    this.loadingBoxes = true;
    try {
      const response = await fetch(this.clip.boxes, {signal:this.requests.signal});
      if (!response.ok) throw new Error('Boxes unavailable');
      this.boxFrames = await response.json();
      this.lastBoxFrame = -1;
      this.paint(this.video.currentTime);
    } catch (error) {
      if (!this.requests.signal.aborted) this.grid.dispatchEvent(new CustomEvent('layer-unavailable', {detail:'boxes'}));
    } finally {
      this.loadingBoxes = false;
      if (!this.requests.signal.aborted) this.reportLoading('boxes', false);
    }
  }

  paint(time) {
    this.syncAudio();
    this.syncMask();
    if (this.video.readyState < 2 || this.video.seeking) return;
    const frame = Math.max(0, Math.floor(time * this.clip.fps + 1e-7));
    const tick = this.clip.firstTick + Math.floor(frame * tickRate / this.clip.fps);
    for (const entry of this.tiles) {
      const {track, hud, death} = entry;
      death.hidden = track.deathTick == null || tick < track.deathTick;
      const labels = this.wantHUD && this.labels?.get(track.pov);
      if (!labels) continue;
      const index = Math.floor((tick - track.tick) / track.stride);
      if (index < 0 || index >= track.frames) { hud.hidden = true; continue; }
      if (index === entry.frame) continue;
      entry.frame = index;
      const at = fields => Object.fromEntries(fields.map(([key, values]) => [key, values[index]]));
      hud.update(at(labels.actions), at(labels.states), {
        matchId:this.clip.match_id, round:this.clip.round_idx, mapName:this.clip.map, radar:null,
        pov:track.pov, team:track.team, weapons:this.weapons, events:this.events, elapsed:time,
      });
      hud.hidden = false;
    }
    if (!this.wantBoxes || !this.boxFrames || this.lastBoxFrame === frame) return;
    this.lastBoxFrame = frame;
    this.tiles.forEach(({boxes}, index) => {
      const ctx = boxes.getContext('2d');
      ctx.clearRect(0, 0, boxes.width, boxes.height);
      ctx.lineWidth = 1;
      for (const [x0, y0, x1, y1, visible] of this.boxFrames[index]?.[frame] ?? []) {
        ctx.strokeStyle = visible ? '#72d6ff' : '#e8bf79';
        ctx.setLineDash(visible ? [] : [3, 2]);
        const sx = boxes.width / 1280;
        const sy = boxes.height / 720;
        ctx.strokeRect(x0 * sx, y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy);
      }
      boxes.hidden = false;
    });
  }

  dispose() {
    this.requests.abort();
    if (this.callback != null) this.video.cancelVideoFrameCallback(this.callback);
    this.selectAudio(null);
    if (this.maskVideo) {
      this.maskVideo.pause();
      this.maskVideo.removeAttribute('src');
      this.maskVideo.load();
      this.maskVideo.remove();
    }
    this.grid.hidden = true;
    this.grid.replaceChildren();
  }
}
