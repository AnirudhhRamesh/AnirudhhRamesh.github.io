// Shared by the landing page and release film so the camera motion stays identical.
export const smoothJourney = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * t * (t * (6 * t - 15) + 10);
};
export const zoomJourney = (start, end, progress) => start * Math.pow(end / start, smoothJourney(progress));
export const TENTH_K = {columns: 3, rows: 2};
export const ONE_K = {columns: 9, rows: 7};
export const TEN_K = {columns: 29, rows: 21};
export const INITIAL_HOLD = 1500;
export const ZOOM_DURATION = 8800;
export const REVEAL_DURATION = 2800;
export const JOURNEY_DURATION = INITIAL_HOLD + ZOOM_DURATION;
export const RENDERED_CELLS = Math.round((45 * 33 - TEN_K.columns * TEN_K.rows) * .35);

export function journeyViewAt(elapsed, reduced = false, includeTenthK = false) {
  if (reduced) return {columns: 45, rows: 33, whiteout: 1, renderedCells: RENDERED_CELLS, phase: '25k'};
  if (elapsed >= JOURNEY_DURATION) return {columns: 45, rows: 33, whiteout: 1, renderedCells: RENDERED_CELLS * smoothJourney((elapsed - JOURNEY_DURATION) / REVEAL_DURATION), phase: '25k'};
  const time = elapsed - INITIAL_HOLD;
  if (time < 0) return {columns: 1, rows: 1, whiteout: 0, phase: 'clip', nextAt: INITIAL_HOLD};
  if (includeTenthK && time < 2200) {
    if (time < 700) return {columns: zoomJourney(1, TENTH_K.columns, time / 700), rows: zoomJourney(1, TENTH_K.rows, time / 700), whiteout: 0, phase: 'clip'};
    if (time < 1500) return {...TENTH_K, whiteout: 0, phase: '01k', nextAt: INITIAL_HOLD + 1500};
    const t = (time - 1500) / 700;
    return {columns: zoomJourney(TENTH_K.columns, ONE_K.columns, t), rows: zoomJourney(TENTH_K.rows, ONE_K.rows, t), whiteout: 0, phase: '01k'};
  }
  if (time < 2200) return {columns: zoomJourney(1, ONE_K.columns, time / 2200), rows: zoomJourney(1, ONE_K.rows, time / 2200), whiteout: 0, phase: 'clip'};
  if (time < 3700) return {...ONE_K, whiteout: 0, phase: '1k', nextAt: INITIAL_HOLD + 3700};
  if (time < 5600) return {columns: zoomJourney(ONE_K.columns, TEN_K.columns, (time - 3700) / 1900), rows: zoomJourney(ONE_K.rows, TEN_K.rows, (time - 3700) / 1900), whiteout: 0, phase: '1k'};
  if (time < 7100) return {...TEN_K, whiteout: 0, phase: '10k', nextAt: INITIAL_HOLD + 7100};
  const t = (time - 7100) / 1700;
  return {columns: zoomJourney(TEN_K.columns, 45, t), rows: zoomJourney(TEN_K.rows, 33, t), whiteout: smoothJourney(t), phase: '10k'};
}

// Times are milliseconds after the title card. Scaling both axes together
// preserves the clips' aspect ratio and keeps the same tile centered.
export const CENTER_STAGES = [
  {key: '01k', size: 3, start: 0, settle: 2100},
  {key: '1k', size: 7, start: 3750, settle: 5900},
  {key: '10k', size: 19, start: 6950, settle: 10150},
  {key: '25k', size: 55, start: 11400, settle: 14100},
].map(({size, ...stage}) => ({...stage, columns: size, rows: size}));

export const CENTER_TITLE_MS = 4800;
export const CENTER_TITLE_FADE_MS = 360;
const finalStage = CENTER_STAGES.at(-1);
const finalZoomEnd = CENTER_TITLE_MS + finalStage.settle;
const finalHold = finalStage.start - CENTER_STAGES.at(-2).settle;
export const CENTER_JOURNEY_MS = finalZoomEnd + finalHold;

const ONE_K_STAGE = {...CENTER_STAGES.find(stage => stage.key === '1k'), start: 0, settle: 2150};
export const ONE_K_STAGES = [ONE_K_STAGE];
export const ONE_K_JOURNEY_MS = CENTER_TITLE_MS + ONE_K_STAGE.settle + finalHold;

export function oneKJourneyAt(elapsed, reduced = false) {
  if (reduced || elapsed >= ONE_K_JOURNEY_MS) {
    return {...ONE_K_STAGE, phase: '1k', readMore: true, whiteout: 0};
  }
  if (elapsed < CENTER_TITLE_MS) return centerJourneyAt(elapsed);
  const progress = (elapsed - CENTER_TITLE_MS) / ONE_K_STAGE.settle;
  const size = zoomJourney(1, ONE_K_STAGE.columns, progress);
  return {columns: size, rows: size, phase: '1k', whiteout: 0,
    nextAt: progress >= 1 ? ONE_K_JOURNEY_MS : undefined};
}

export function centerJourneyAt(elapsed, reduced = false) {
  if (reduced || elapsed >= CENTER_JOURNEY_MS) return {...finalStage, phase: finalStage.key, readMore: true, whiteout: 0};
  if (elapsed >= finalZoomEnd) return {...finalStage, phase: finalStage.key, whiteout: 0, nextAt: CENTER_JOURNEY_MS};
  if (elapsed < CENTER_TITLE_MS) {
    return {columns: 1, rows: 1, phase: 'clip', whiteout: 0,
      nextAt: elapsed >= CENTER_TITLE_FADE_MS ? CENTER_TITLE_MS : undefined};
  }
  const zoomElapsed = elapsed - CENTER_TITLE_MS;
  let previous = {columns: 1, rows: 1, key: '01k'};
  for (const stage of CENTER_STAGES) {
    if (zoomElapsed < stage.start) return {...previous, phase: previous.key, whiteout: 0, nextAt: CENTER_TITLE_MS + stage.start};
    if (zoomElapsed < stage.settle) {
      const t = (zoomElapsed - stage.start) / (stage.settle - stage.start);
      const size = zoomJourney(previous.columns, stage.columns, t);
      return {
        columns: size,
        rows: size,
        phase: stage.key,
        whiteout: 0,
      };
    }
    previous = stage;
  }
}
