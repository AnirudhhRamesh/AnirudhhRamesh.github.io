import {CENTER_STAGES} from './mosaic-journey.js';

// Seeded, balanced shuffles: stable through resizes and shared by rendering/picking.
export const CLIP_COUNT = 179;
export const JOURNEY_GAP = Object.freeze({min: 0, max: 3, fraction: .04});
export const mosaicGap = (cellWidth, journey = true) => journey
  ? Math.min(JOURNEY_GAP.max, Math.max(JOURNEY_GAP.min, cellWidth * JOURNEY_GAP.fraction))
  : Math.min(3, cellWidth * .04);
export function shuffledGrid(columns, rows, seed) {
  let state = seed >>> 0;
  const random = () => {state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296;};
  const cells = [], deck = [];
  for (let i = 0; i < columns * rows; i++) {
    if (!deck.length) {
      for (let n = 0; n < CLIP_COUNT; n++) deck.push(n);
      for (let n = deck.length - 1; n > 0; n--) {
        const other = Math.floor(random() * (n + 1));
        [deck[n], deck[other]] = [deck[other], deck[n]];
      }
    }
    const left = i % columns ? cells[i - 1] : -1;
    const above = i >= columns ? cells[i - columns] : -1;
    let next = deck.findLastIndex(value => value !== left && value !== above);
    // A last card may match a neighbor; defer it until the next shuffled deck.
    if (next < 0) {
      const allowed = Array.from({length: CLIP_COUNT}, (_, n) => n).filter(n => n !== left && n !== above);
      cells.push(allowed[Math.floor(random() * allowed.length)]);
    } else cells.push(deck.splice(next, 1)[0]);
  }
  return {columns, rows, cells: Uint8Array.from(cells)};
}
export const JOURNEY_LAYOUT = shuffledGrid(45, 33, 0x6d2b79f5);
export const CENTER_LAYOUT = shuffledGrid(29, 21, 0x1b873593);
// The visible 1K block is a permutation, not slices from separate shuffled decks.
// This prevents a source clip from repeating inside the 9-by-7 core.
for (let row = 0; row < 7; row++) {
  for (let column = 0; column < 9; column++) {
    const index = row * 9 + column;
    JOURNEY_LAYOUT.cells[(32 - row) * 45 + column] = index;
    CENTER_LAYOUT.cells[(13 - row) * 29 + (10 + column)] = index;
  }
}
const finalStage = CENTER_STAGES.at(-1);
export const RELEASE_LAYOUT = shuffledGrid(finalStage.columns, finalStage.rows, 0x839c41ad);
const coreStage = CENTER_STAGES.find(stage => stage.key === '1k');
export const CORE_RELEASE_RADIUS = {x: (coreStage.columns - 1) / 2, y: (coreStage.rows - 1) / 2};
export function coreReleaseCell(column, row) {
  return Math.abs(column) <= CORE_RELEASE_RADIUS.x && Math.abs(row) <= CORE_RELEASE_RADIUS.y;
}

export function mosaicClipIndex(column, row, journey, centered = false) {
  if (centered) {
    const {columns, rows, cells} = RELEASE_LAYOUT;
    const x = column + Math.floor(columns / 2), y = row + Math.floor(rows / 2);
    return x < 0 || x >= columns || y < 0 || y >= rows ? null : cells[y * columns + x];
  }
  const layout = journey ? JOURNEY_LAYOUT : CENTER_LAYOUT;
  const x = column + (journey ? 0 : 14), y = row + (journey ? 32 : 10);
  if (x < 0 || x >= layout.columns || y < 0 || y >= layout.rows) return null;
  return layout.cells[y * layout.columns + x];
}

