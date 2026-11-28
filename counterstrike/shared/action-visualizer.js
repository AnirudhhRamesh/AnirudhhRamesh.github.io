export const BUTTONS = ['forward', 'back', 'left', 'right', 'jump', 'duck', 'walk', 'fire', 'rightclick', 'reload', 'inspect', 'use'];

const weaponLabels = {ak47: 'AK-47', m4a1: 'M4A4', m4a1_silencer: 'M4A1-S', usp_silencer: 'USP-S', glock: 'Glock-18', hkp2000: 'P2000', ssg08: 'SSG 08', galilar: 'Galil AR', hegrenade: 'HE grenade', smokegrenade: 'Smoke', incgrenade: 'Incendiary', knife_t: 'Knife'};
const timeLabel = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;
const knownInteger = (value, maximum) => Number.isInteger(value) && value >= 0 && value < maximum;

// Hosts pass matching action and state records; file loading and playback stay outside this component.
export class ActionVisualizer extends HTMLElement {
  connectedCallback() {
    if (this.children.length) return;
    const key = (name, label, className = '') => `<span class="key ${className}" data-action="${name}" title="${name}">${label}</span>`;
    const healthIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>';
    const armorIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6z"/></svg>';
    const helmetIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14v-3a9 9 0 0 1 18 0v5h-8v-5H7v6H3zM13 16v6"/></svg>';
    this.innerHTML = `<section class="hud-scores" aria-label="Team scores and clip timing">
      <div class="hud-team av-team-t"><span>T</span><b data-readout="t-score">—</b></div>
      <div class="hud-clock"><span>CLIP ELAPSED</span><b data-readout="elapsed">00:00.00</b><span>TICK <strong data-readout="tick">—</strong></span></div>
      <div class="hud-team av-team-ct"><span>CT</span><b data-readout="ct-score">—</b></div>
      </section>
      <section class="hud-player" aria-label="Player health, armor and economy">
      <div class="hud-player-top"><b data-readout="balance">—</b><span data-readout="team">—</span><span class="av-alive" data-readout="alive">—</span></div>
      <div class="hud-vitals"><div class="hud-health"><span class="hud-stat-label">${healthIcon} HEALTH</span><b data-readout="health">—</b></div><div class="hud-armor"><span class="hud-stat-label">${armorIcon} ARMOR</span><b data-readout="armor">—</b></div><div class="hud-helmet"><span class="hud-stat-label">${helmetIcon} HELMET</span><b data-readout="helmet">—</b></div></div>
      </section>
      <section class="hud-equipment" aria-label="Weapons, inventory and ammunition">
      <div class="av-inventory"><span>INVENTORY</span><div data-readout="inventory"></div></div>
      <div class="hud-equipped"><span>ACTIVE WEAPON</span><b data-readout="active-weapon">—</b><div class="hud-ammo"><span>AMMO</span><b data-readout="ammo"><span data-readout="ammo-clip">—</span><span class="hud-ammo-separator"> / </span><span data-readout="ammo-reserve">—</span></b></div></div>
      </section>
      <section class="av-actions" aria-label="Keyboard and mouse actions"><div class="av-heading"><span>PLAYER INPUT</span><span class="av-live">● <span data-readout="activity">IDLE</span></span></div>
      <div class="av-inputs"><div class="av-keyboard"><div class="av-movement">${key('forward', 'W')}${key('left', 'A')}${key('back', 'S')}${key('right', 'D')}</div><div class="av-modifiers">${key('walk', 'SHIFT')}${key('duck', 'CTRL')}</div>${key('jump', 'SPACE', 'av-space')}</div>
      <div class="av-mouse"><div class="av-clicks">${key('fire', 'LMB')}${key('rightclick', 'RMB')}</div><svg viewBox="-36 -29 72 58" aria-label="Camera rotation"><path class="av-axis" d="M-29 0H29M0-22V22"/><circle class="av-ring" r="19"/><line class="av-vector" x1="0" y1="0" x2="0" y2="0"/><circle class="av-dot" r="3" cx="0" cy="0"/></svg><div class="av-motion"><span>Y <b data-readout="yaw">0.00°</b></span><span>P <b data-readout="pitch">0.00°</b></span></div></div></div>
      <div class="av-utilities">${key('reload', 'R · RELOAD')}${key('use', 'E · USE')}${key('inspect', 'F · INSPECT')}</div>
      <div class="av-footer"><span>WEAPON SELECT</span><b data-readout="weapon">—</b></div></section>`;

    // Keep all HUD anchors in the same 1280 × 720 coordinates as the recorded video.
    this.resizeObserver = new ResizeObserver(entries => {
      this.style.setProperty('--hud-fit', entries[0].contentRect.width / 1280);
    });
    this.resizeObserver.observe(this.parentElement);
  }

  disconnectedCallback() {
    this.resizeObserver?.disconnect();
  }

  update(action, state, {elapsed = 0, weapons = {}} = {}) {
    this.connectedCallback();
    for (const element of this.querySelectorAll('[data-action]')) {
      const bit = BUTTONS.indexOf(element.dataset.action);
      element.classList.toggle('pressed', Boolean(action.buttons & (1 << bit)));
    }
    const yaw = action.delta_yaw;
    const pitch = action.delta_pitch;
    const known = Number.isFinite(yaw) && Number.isFinite(pitch);
    // Compress only the drawing; the displayed values retain the recorded degrees.
    const x = known ? -Math.tanh(yaw / 5) * 28 : 0;
    const y = known ? Math.tanh(pitch / 5) * 21 : 0;
    const vector = this.querySelector('.av-vector');
    vector.setAttribute('x2', x);
    vector.setAttribute('y2', y);
    const dot = this.querySelector('.av-dot');
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    this.querySelector('[data-readout="yaw"]').textContent = Number.isFinite(yaw) ? `${yaw.toFixed(2)}°` : '?';
    this.querySelector('[data-readout="pitch"]').textContent = Number.isFinite(pitch) ? `${pitch.toFixed(2)}°` : '?';
    this.querySelector('[data-readout="activity"]').textContent = action.buttons || yaw || pitch || (action.weapon_select > 0 && action.weapon_select < 65535) ? 'ACTIVE' : 'IDLE';
    this.querySelector('[data-readout="weapon"]').textContent = action.weapon_select === 65535 ? 'UNKNOWN' : action.weapon_select ? `ID ${action.weapon_select}` : '—';

    if (!state) return;
    const write = (name, value) => { this.querySelector(`[data-readout="${name}"]`).textContent = value; };
    const weaponName = id => {
      if (id === 65535) return 'Unknown';
      if (!id) return 'None';
      const name = weapons[id];
      return weaponLabels[name] || (name ? name.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()) : `ID ${id}`);
    };
    write('team', state.team_num === 2 ? 'TERRORIST' : state.team_num === 3 ? 'COUNTER-TERRORIST' : 'UNKNOWN TEAM');
    write('t-score', knownInteger(state.t_score, 255) ? state.t_score : '?');
    write('ct-score', knownInteger(state.ct_score, 255) ? state.ct_score : '?');
    write('alive', state.player_alive === 1 ? 'ALIVE' : state.player_alive === 0 ? 'DEAD' : 'UNKNOWN');
    this.querySelector('.av-alive').dataset.alive = state.player_alive;
    write('health', knownInteger(state.health, 255) ? state.health : '?');
    write('armor', knownInteger(state.armor_value, 255) ? state.armor_value : '?');
    write('helmet', state.has_helmet === 1 ? 'YES' : state.has_helmet === 0 ? 'NO' : '?');
    write('balance', knownInteger(state.balance, 65535) ? `$${state.balance.toLocaleString('en-US')}` : 'Unknown');
    write('active-weapon', weaponName(state.active_weapon_id));
    const hasMagazine = state.active_weapon_id > 0 && state.active_weapon_id < 500 && ![42, 43, 44, 45, 46, 47, 48, 49, 59].includes(state.active_weapon_id);
    const ammo = value => knownInteger(value, 255) ? value : '?';
    write('ammo-clip', hasMagazine ? ammo(state.ammo_clip) : '');
    write('ammo-reserve', hasMagazine ? ammo(state.ammo_reserve) : '');
    this.querySelector('.hud-ammo').hidden = !hasMagazine;

    const inventory = this.querySelector('[data-readout="inventory"]');
    const signature = JSON.stringify([state.inventory_ids, state.active_weapon_id]);
    if (signature !== this.inventorySignature || weapons !== this.inventoryWeapons) {
      inventory.replaceChildren();
      for (const id of state.inventory_ids.filter(id => id !== 0)) {
        const item = document.createElement('span');
        item.className = 'av-item';
        item.classList.toggle('is-active', id !== 65535 && id === state.active_weapon_id);
        item.textContent = weaponName(id);
        inventory.append(item);
        // An unknown inventory uses the sentinel in every slot, rather than sixteen known items.
        if (id === 65535) break;
      }
      if (!inventory.children.length) inventory.textContent = 'Empty';
      this.inventorySignature = signature;
      this.inventoryWeapons = weapons;
    }
    write('tick', state.tick);
    write('elapsed', timeLabel(elapsed));
  }
}
customElements.define('action-visualizer', ActionVisualizer);
