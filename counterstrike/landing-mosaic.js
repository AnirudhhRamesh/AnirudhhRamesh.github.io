import {attachMosaicPreview} from './mosaic-preview.js?v=25k';
import {mosaicClipIndex,mosaicGap,coreReleaseCell} from './mosaic-layout.js';
import {createMosaicGPU} from './mosaic-gpu.js?v=compact-mosaic';
import {siteVideo} from './shared/site-media.js';

// One high-quality atlas of unique clips animates the clean mosaic. The hover preview owns the HUD.
const mediaURL = (dataset, name) => dataset === '1k'
  ? siteVideo(`cs${dataset}/media/${name}`, import.meta.url)
  : new URL(`cs${dataset}/media/${name}`, import.meta.url).href;
import {smoothJourney, zoomJourney as zoomBetween, TENTH_K, ONE_K as oneK, TEN_K as tenK, JOURNEY_DURATION as duration, REVEAL_DURATION as revealDuration, journeyViewAt, CENTER_STAGES, CENTER_TITLE_MS, CENTER_JOURNEY_MS, centerJourneyAt, ONE_K_JOURNEY_MS, ONE_K_STAGES, oneKJourneyAt, TEN_K_JOURNEY_MS, TEN_K_STAGES, tenKJourneyAt, TWENTY_FIVE_K_JOURNEY_MS, TWENTY_FIVE_K_STAGES, twentyFiveKJourneyAt} from './mosaic-journey.js?v=25k';

const GRID_FADE_MS = 1050;
const MAX_ZOOM_FRAME_MS = 50;
const FILM_TITLE_SLIDE_START = CENTER_TITLE_MS - 880;

async function bufferedVideo(url, timeout, priority) {
  const response = await fetch(url, {priority, signal: AbortSignal.timeout(timeout)});
  if (!response.ok) throw Error('Preview video unavailable');
  return URL.createObjectURL(await response.blob());
}

for (const scene of document.querySelectorAll('[data-mosaic-landing], [data-dataset-journey]')) {
  const journey = scene.hasAttribute('data-dataset-journey');
  const centered = scene.hasAttribute('data-center-journey');
  const corner = journey && !centered;
  const oneKRelease = scene.dataset.datasetJourney === '1k';
  const tenKRelease = scene.dataset.datasetJourney === '10k';
  const baseDataset = oneKRelease || scene.dataset.mosaicLanding === '1k' ? '1k' : '10k';
  const twentyFiveKRelease = scene.dataset.datasetJourney === '25k';
  const wideRelease = tenKRelease || twentyFiveKRelease;
  const stages = twentyFiveKRelease ? TWENTY_FIVE_K_STAGES : tenKRelease ? TEN_K_STAGES : oneKRelease ? ONE_K_STAGES : CENTER_STAGES;
  const mixedDatasets = journey && baseDataset !== '1k' && !wideRelease;
  const featuredDataset = journey ? '1k' : baseDataset;
  const filmCapture = new URLSearchParams(location.search).has('filmCapture');
  const stagedAtlas = wideRelease && centered && !filmCapture;
  const atlasDataset = twentyFiveKRelease && stagedAtlas ? '25k' : baseDataset;
  const atlasVersion = twentyFiveKRelease ? '25k' : 'wide-10k';
  const atlasGrid = stages.at(-1).columns;
  const sharpGrid = TEN_K_STAGES[1].columns;
  const compactGrid = oneKRelease && centered && !filmCapture ? ONE_K_STAGES[0].columns : 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const surface = scene.querySelector('.zoom-mosaic-surface');
  surface.dataset.previewDataset = atlasDataset;
  surface.dataset.mixedDatasets = String(mixedDatasets);
  const stage = scene.querySelector(journey ? '.journey-frame' : '.landing-stage');
  let canvas = document.createElement('canvas');
  const gpu = stagedAtlas ? null : createMosaicGPU(canvas, journey, centered ? [0, 0, 0] : [3/255,7/255,9/255], centered, compactGrid);
  if (!gpu && !stagedAtlas) canvas = document.createElement('canvas');
  const context = gpu || stagedAtlas ? null : canvas.getContext('2d', {alpha: false});
  surface.dataset.renderer = stagedAtlas ? 'video' : gpu ? 'webgl' : 'canvas2d';
  const video = document.createElement('video');
  video.className = 'zoom-featured';
  if (stagedAtlas) video.poster = mediaURL(baseDataset, 'mosaic-opener.webp');
  else if (!compactGrid || wideRelease) video.poster = centered ? new URL('media/segment-01-poster.webp?v=before-turn', import.meta.url).href : mediaURL(featuredDataset, 'intro-p03.jpg');
  video.muted = true;
  video.crossOrigin = 'anonymous';
  video.loop = !centered;
  video.playsInline = true;
  video.preload = 'none';
  video.setAttribute('aria-hidden', 'true');
  const featured = document.createElement('div');
  featured.className = 'zoom-featured-wrap';
  featured.append(video);
  if (stagedAtlas) surface.prepend(featured);
  else surface.prepend(canvas, featured);
  const mosaicVideo = document.createElement('video');
  mosaicVideo.muted = true;
  mosaicVideo.crossOrigin = 'anonymous';
  mosaicVideo.loop = true;
  mosaicVideo.playsInline = true;
  mosaicVideo.preload = 'none';
  const mosaicURL = mediaURL(atlasDataset, stagedAtlas ? `mosaic-stages.mp4?v=${atlasVersion}` : compactGrid ? 'mosaic-1k.mp4' : 'mosaic-clean.mp4');
  const posterURL = mediaURL(atlasDataset, stagedAtlas ? `mosaic-stages.webp?v=${atlasVersion}` : compactGrid ? 'mosaic-1k.webp' : 'mosaic-clean.webp');
  const webOpener = video.canPlayType('video/mp4; codecs="av01.0.05M.08"')
    ? 'segment-01-sharp-av1.mp4' : 'segment-01-web.mp4';
  const openerFile = compactGrid || wideRelease ? webOpener : 'segment-01.mp4?v=before-turn';
  const openerURL = stagedAtlas ? mediaURL(baseDataset, 'mosaic-opener.mp4?v=fade-to-black') : siteVideo(`media/${openerFile}`, import.meta.url);
  const mosaicLoop = compactGrid || stagedAtlas ? document.createElement('div') : null;
  const sharpCore = stagedAtlas ? document.createElement('div') : null;
  const sharpVideo = stagedAtlas ? document.createElement('video') : null;
  const mosaicPoster = stagedAtlas ? document.createElement('img') : null;
  const sharpPoster = stagedAtlas ? document.createElement('img') : null;
  if (mosaicLoop) {
    mosaicLoop.className = 'zoom-mosaic-loop';
    mosaicLoop.setAttribute('aria-hidden', 'true');
    if (stagedAtlas) {
      mosaicLoop.classList.add('zoom-mosaic-stages');
      mosaicPoster.className = 'zoom-mosaic-poster';
      mosaicPoster.decoding = 'async';
      mosaicPoster.alt = '';
      mosaicPoster.src = posterURL;
      mosaicLoop.append(mosaicPoster);
      surface.dataset.atlasGrid = atlasGrid;
    } else mosaicLoop.style.setProperty('--cell', `${100 / compactGrid}%`);
    mosaicLoop.append(mosaicVideo);
    if (sharpCore) {
      sharpCore.className = 'zoom-mosaic-core';
      sharpCore.style.setProperty('--core-fraction', sharpGrid / atlasGrid);
      sharpPoster.className = 'zoom-mosaic-poster';
      sharpPoster.decoding = 'async';
      sharpPoster.alt = '';
      sharpVideo.loop = sharpVideo.muted = sharpVideo.playsInline = true;
      sharpCore.append(sharpPoster, sharpVideo);
      mosaicLoop.append(sharpCore);
    }
    featured.before(mosaicLoop);
  } else {
    mosaicVideo.src = mosaicURL;
  }
  const coreVideo = mixedDatasets ? document.createElement('video') : null;
  const coreAtlas = mixedDatasets ? new Image() : null;
  if (coreVideo) {
    coreVideo.muted = true;
    coreVideo.crossOrigin = 'anonymous';
    coreVideo.loop = true;
    coreVideo.playsInline = true;
    coreVideo.preload = 'none';
    coreVideo.src = mediaURL('1k', 'mosaic-clean.mp4');
  }
  let coreFrame = 0;
  let mosaicFrame = 0;
  let mosaicCallback = null;
  let mosaicDownload = null;
  let mosaicRetry = null;
  let mosaicAttempts = 0;
  const atlas = new Image();
  let atlasReady = false;
  let visible = false;
  let frameRequest = null;
  let holdTimer = null;
  let lastSignature = '';
  let width = 1;
  let height = 1;
  let displayWidth = 1;
  let paintedFrames = 0;
  const totalDuration = twentyFiveKRelease ? TWENTY_FIVE_K_JOURNEY_MS : tenKRelease ? TEN_K_JOURNEY_MS : oneKRelease ? ONE_K_JOURNEY_MS : centered ? CENTER_JOURNEY_MS : duration + revealDuration;
  let elapsed = 0;
  let startedAt = null;
  let lastZoomFrame = 0;
  let playing = true;
  let openerFinished = !centered;
  let openerTimeout = null;
  let openerRequested = false;
  let gridFadeStart = null;
  let lastWhiteout = null;
  let lastRailPos = null;
  let lastRailReveal = null;
  let lastSharpPlaying = null;
  let lastSharpVisible = null;
  let lastNativeLoop = null;
  surface.dataset.anchor = corner ? 'lower-left' : 'center';
  const rail = scene.querySelector('.journey-rail');
  const railSteps = [...rail?.querySelectorAll('.dataset-stop') ?? []];
  rail?.style.setProperty('--stop-count', railSteps.length);
  const stageTag = scene.querySelector('[data-stage-tag]');
  const scaleMarkers = [...scene.querySelectorAll('[data-scale-mark]')]
    .filter(marker => !filmCapture || marker.dataset.scaleMark !== '0.1k');
  const readMore = centered ? document.querySelector('.dataset-read-more') : null;
  function setPreviewReady(ready) {
    if (surface.dataset.previewReady === String(ready)) return;
    surface.dataset.previewReady = String(ready);
    surface.setAttribute('aria-disabled', String(!ready));
    surface.tabIndex = ready ? 0 : -1;
  }

  function elapsedTime() {
    return Math.min(totalDuration, elapsed + (startedAt === null ? 0 : performance.now() - startedAt));
  }

  function stopClock() {
    elapsed = elapsedTime();
    startedAt = null;
  }

  function startClock() {
    if (!openerFinished) return;
    if (stagedAtlas && !atlasReady && mosaicVideo.readyState < 2) return;
    if (!filmCapture && journey && playing && visible && (atlasReady || centered) && (centered || video.readyState >= 2) && !document.hidden && !reduced.matches && startedAt === null && elapsed < totalDuration) startedAt = performance.now();
  }

  function playFeatured() {
    if (centered && openerFinished) return;
    if ((compactGrid || wideRelease) && !openerRequested) {
      openerRequested = true;
      if (stagedAtlas) {
        video.preload = 'auto';
        video.src = openerURL;
        openerTimeout = setTimeout(() => finishOpener(true), 12000);
      } else {
        bufferedVideo(openerURL, 12000, 'high').then(src => {
          if (openerFinished) return URL.revokeObjectURL(src);
          video.src = src;
          playback();
        }, () => finishOpener(true));
      }
    }
    if (video.src && video.paused && !video.ended) video.play().catch(error => {
      if (centered && error.name === 'NotAllowedError') finishOpener(true);
    });
  }

  function loadMosaic() {
    if (mosaicVideo.src) return;
    if (stagedAtlas) {
      mosaicVideo.preload = 'auto';
      mosaicVideo.src = mosaicURL;
      return;
    }
    if (!compactGrid || mosaicDownload || mosaicRetry || mosaicAttempts >= 2) return;
    mosaicAttempts++;
    // Buffer the short loop once so it can wrap without waiting on another range request.
    mosaicDownload = bufferedVideo(mosaicURL, 90000, 'low')
      .then(src => {
        mosaicVideo.src = src;
        playback();
      }).catch(() => {
        if (mosaicAttempts < 2) mosaicRetry = setTimeout(() => {
          mosaicRetry = null;
          if (visible && !document.hidden && !reduced.matches) loadMosaic();
        }, 2000);
      }).finally(() => { mosaicDownload = null; });
  }

  function requestAtlas() {
    if (atlas.src) return;
    atlas.src = posterURL;
    if (coreAtlas) {coreAtlas.src = mediaURL('1k', 'mosaic-clean.webp'); coreAtlas.decode().then(()=>{atlasReady=atlas.complete&&atlas.naturalWidth>0;lastSignature='';startClock();schedule()}).catch(()=>{});}
    atlas.decode().then(() => {
      atlasReady = !mixedDatasets || (coreAtlas.complete && coreAtlas.naturalWidth > 0);
      startClock();
      schedule();
    }).catch(() => {
      surface.classList.add('mosaic-load-failed');
    });
  }

  function progress() {
    if (journey) return Math.min(1, elapsedTime() / (centered ? totalDuration : duration));
    const distance = scene.offsetHeight - stage.offsetHeight;
    return Math.max(0, Math.min(1, -scene.getBoundingClientRect().top / Math.max(1, distance)));
  }

  function viewAt(value) {
    if (!journey) {
      const small = scene.dataset.mosaicLanding === '1k';
      const t = reduced.matches ? 1 : Math.min(1, value / .82);
      const grid = small ? oneK : tenK;
      return {columns: zoomBetween(1, grid.columns, t), rows: zoomBetween(1, grid.rows, t), whiteout: 0, phase: small ? '1k' : '10k'};
    }
    if (twentyFiveKRelease) return twentyFiveKJourneyAt(elapsedTime(), reduced.matches);
    if (tenKRelease) return tenKJourneyAt(elapsedTime(), reduced.matches);
    if (oneKRelease) return oneKJourneyAt(elapsedTime(), reduced.matches);
    if (centered) return centerJourneyAt(elapsedTime(), reduced.matches);
    return journeyViewAt(elapsedTime(), reduced.matches);
  }

  function advanceZoomClock() {
    if (!centered || startedAt === null) return;
    const now = performance.now();
    const requested = elapsed + now - startedAt;
    const stage = stages.find(({start, settle}) =>
      requested > CENTER_TITLE_MS + start && lastZoomFrame < CENTER_TITLE_MS + settle);
    if (stage) {
      // A delayed paint can consume a hold, but it must not skip the pullback.
      const limit = Math.max(lastZoomFrame, CENTER_TITLE_MS + stage.start) + MAX_ZOOM_FRAME_MS;
      if (requested > limit) startedAt += requested - limit;
    }
    lastZoomFrame = elapsedTime();
  }

  function draw() {
    frameRequest = null;
    if (holdTimer !== null) clearTimeout(holdTimer);
    holdTimer = null;
    if (!visible || document.hidden) return;
    startClock();
    advanceZoomClock();
    const value = progress();
    if (journey && elapsedTime() >= totalDuration && playing) {
      stopClock();
      playing = false;
    }
    const view = viewAt(value);
    if (view.columns > 1.01) requestAtlas();
    const liveMosaic = !reduced.matches && mosaicVideo.readyState >= 2 && (!mixedDatasets || coreVideo.readyState >= 2);
    const tick = liveMosaic && !stagedAtlas ? mosaicFrame : 0;
    let mosaicOpacity = 1;
    if (centered) {
      const elapsed = elapsedTime();
      const showGrid = elapsed >= CENTER_TITLE_MS;
      const ready = atlasReady || liveMosaic;
      if (showGrid && ready && gridFadeStart === null) gridFadeStart = performance.now();
      const fadeTime = filmCapture ? elapsed - CENTER_TITLE_MS : performance.now() - gridFadeStart;
      mosaicOpacity = reduced.matches ? 1 : showGrid && ready ? smoothJourney(fadeTime / GRID_FADE_MS) : 0;
      featured.hidden = reduced.matches || (filmCapture ? elapsed >= FILM_TITLE_SLIDE_START : openerFinished);
      if (stagedAtlas) {
        mosaicLoop.style.opacity = mosaicOpacity;
        mosaicLoop.style.transform = `translate3d(0, 0, 0) scale(${(atlasGrid / view.columns).toFixed(5)})`;
        const playWide = !reduced.matches && view.columns > sharpGrid;
        if (playWide && mosaicVideo.src && mosaicVideo.paused) mosaicVideo.play().catch(() => {});
        const widePlaying = liveMosaic && !mosaicVideo.paused && mosaicVideo.currentTime > 0;
        const fadeSpan = 0.6;
        const early = !reduced.matches && (view.columns < sharpGrid + fadeSpan || !widePlaying);
        sharpCore.style.opacity = early ? 1 - (widePlaying ? smoothJourney((view.columns - sharpGrid) / fadeSpan) : 0) : 0;
        if (lastSharpVisible !== early) {
          lastSharpVisible = early;
          sharpCore.style.visibility = early ? 'visible' : 'hidden';
        }
        // Pause the sharp core once the wide mosaic is playing.
        if (!early || widePlaying) sharpVideo.pause();
        else if (showGrid && sharpVideo.src && sharpVideo.paused) sharpVideo.play().catch(() => {});
        const sharpPlaying = early && sharpVideo.readyState >= 2;
        if (lastSharpPlaying !== sharpPlaying) {
          lastSharpPlaying = sharpPlaying;
          sharpCore.toggleAttribute('data-playing', sharpPlaying);
        }
      } else canvas.style.opacity = mosaicOpacity;
      if (!filmCapture && showGrid && ready && mosaicOpacity < 1) schedule();
    }
    const nativeLoop = Boolean(mosaicLoop && liveMosaic &&
      (stagedAtlas ? (view.columns > sharpGrid && !mosaicVideo.paused && mosaicVideo.currentTime > 0)
        : (mosaicOpacity === 1 && view.columns === compactGrid && mosaicVideo.currentTime > 0)));
    if (mosaicLoop && lastNativeLoop !== nativeLoop) {
      lastNativeLoop = nativeLoop;
      mosaicLoop.toggleAttribute('data-playing', nativeLoop);
    }
    const signature = `${width}:${height}:${view.columns.toFixed(4)}:${view.rows.toFixed(4)}:${view.whiteout}:${view.renderedCells || 0}:${tick}:${coreFrame}:${atlasReady}`;
    if (signature !== lastSignature) {
      lastSignature = signature;
      const cellWidth = width / view.columns;
      const cellHeight = height / view.rows;
      const gap = mosaicGap(cellWidth,journey);
      const rowGap = centered ? gap * cellHeight / cellWidth : gap;
      const subpixelGaps = centered && Math.min(gap, rowGap) < 1;
      const originX = corner ? 0 : (width - cellWidth) / 2;
      const originY = corner ? height - cellHeight : (height - cellHeight) / 2;
      const firstColumn = Math.floor(-originX / cellWidth);
      const lastColumn = Math.ceil((width - originX) / cellWidth) - 1;
      const firstRow = Math.floor(-originY / cellHeight);
      const lastRow = Math.ceil((height - originY) / cellHeight) - 1;
      if (gpu) {
        if (atlasReady || liveMosaic) {
          const useVideo = liveMosaic && !nativeLoop;
          const source = useVideo || !atlasReady ? mosaicVideo : atlas;
          gpu.render(source, source === mosaicVideo ? mosaicFrame : -1, view, coreVideo?.readyState >= 2 && !reduced.matches ? coreVideo : coreAtlas?.complete && coreAtlas.naturalWidth ? coreAtlas : null, coreFrame);
        }
      } else if (context) {
        context.fillStyle = centered ? '#000' : '#030709';
        context.fillRect(0, 0, width, height);
        if (atlasReady || liveMosaic) {
          const useVideo = liveMosaic && (!nativeLoop || !atlasReady);
          const source = useVideo ? mosaicVideo : atlas;
          const columns = compactGrid || 16;
          const tileWidth = (useVideo ? mosaicVideo.videoWidth : atlas.naturalWidth) / columns;
          const tileHeight = (useVideo ? mosaicVideo.videoHeight : atlas.naturalHeight) / (compactGrid || 12);
          const sourceWidth = Math.min(tileWidth, tileHeight * cellWidth / cellHeight);
          const sourceHeight = Math.min(tileHeight, tileWidth * cellHeight / cellWidth);
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'low';
          for (let row = firstRow; row <= lastRow; row++) {
            const top = originY + row * cellHeight;
            for (let column = firstColumn; column <= lastColumn; column++) {
              if (!centered && row === 0 && column === 0) continue;
              const half = (compactGrid - 1) / 2;
              const index = compactGrid
                ? (Math.abs(column) <= half && Math.abs(row) <= half ? (row + half) * compactGrid + column + half : null)
                : mosaicClipIndex(column, row, journey, centered);
              if (index === null) continue;
              const outer = column >= 29 || row <= -21 ? 1 : 0;
              const transition = journey ? view.whiteout * outer : 0;
              context.globalAlpha = 1 - .9 * transition;
              const coreCell = mixedDatasets && (centered ? coreReleaseCell(column, row) : column >= 0 && column < 9 && row <= 0 && row > -7);
              const coreReady = coreVideo?.readyState >= 2 && !reduced.matches ? coreVideo : coreAtlas?.complete && coreAtlas.naturalWidth ? coreAtlas : null;
              const tileSource = coreCell && coreReady ? coreReady : source;
              const left = originX + column * cellWidth;
              context.drawImage(tileSource,
                (index % columns) * tileWidth + (tileWidth - sourceWidth) / 2,
                Math.floor(index / columns) * tileHeight + (tileHeight - sourceHeight) / 2,
                sourceWidth, sourceHeight,
                subpixelGaps ? Math.round(left) : left + gap / 2,
                subpixelGaps ? Math.round(top) : top + rowGap / 2,
                subpixelGaps ? Math.round(originX + (column + 1) * cellWidth) - Math.round(left) : cellWidth - gap,
                subpixelGaps ? Math.round(originY + (row + 1) * cellHeight) - Math.round(top) : cellHeight - rowGap);
            }
          }
          if (subpixelGaps) {
            // Paint fractional gaps over touching tiles so they don't round to whole pixels.
            context.strokeStyle = '#000';
            context.lineWidth = gap;
            context.beginPath();
            for (let column = firstColumn; column <= lastColumn + 1; column++) {
              const x = originX + column * cellWidth;
              context.moveTo(x, 0);
              context.lineTo(x, height);
            }
            context.stroke();

            context.lineWidth = rowGap;
            context.beginPath();
            for (let row = firstRow; row <= lastRow + 1; row++) {
              const y = originY + row * cellHeight;
              context.moveTo(0, y);
              context.lineTo(width, y);
            }
            context.stroke();
          }
        }
        context.globalAlpha = 1;
      }
      const scale = displayWidth / width;
      if (!featured.hidden) {
        featured.style.width = `${cellWidth * scale}px`;
        featured.style.height = `${cellHeight * scale}px`;
        featured.style.transform = `translate3d(${originX * scale}px, ${originY * scale}px, 0)`;
      }
      for (const marker of scaleMarkers) {
        const rows = ({'0.1k': TENTH_K.rows, '1k': oneK.rows, '10k': tenK.rows, '25k': 33})[marker.dataset.scaleMark];
        // Move labels with their mosaic boundaries while keeping the text
        // readable at every zoom level. The clipped edge reveals them naturally.
        marker.style.transform = `translateY(${(height - rows * cellHeight) * scale}px)`;
      }
      paintedFrames++;
      if (filmCapture) surface.dataset.paintedFrames = paintedFrames;
    }
    if (lastWhiteout !== view.whiteout) {
      lastWhiteout = view.whiteout;
      surface.style.setProperty('--whiteout', view.whiteout);
    }
    const previewReady = atlasReady && (reduced.matches || value >= (journey ? Math.min(1, totalDuration / duration) : .82));
    if (!stagedAtlas || filmCapture || previewReady) {
      surface.dataset.columns = view.columns.toFixed(2);
      surface.dataset.rows = view.rows.toFixed(2);
    }
    if (!stagedAtlas || filmCapture) scene.dataset.progress = value.toFixed(4);
    if (rail) {
      const index = stages.findIndex(stage => stage.key === view.phase);
      const stage = stages[index];
      const time = elapsedTime() - CENTER_TITLE_MS;
      const progress = stage ? smoothJourney((time - stage.start) / (stage.settle - stage.start)) : 0;
      const position = reduced.matches ? index : index > 0 ? index - 1 + progress : 0;
      const reveal = index <= 0 && !reduced.matches ? progress : 1;
      const qPos = Math.round(position * 1000) / 1000;
      const qRev = Math.round(reveal * 1000) / 1000;
      if (qPos !== lastRailPos || qRev !== lastRailReveal) {
        lastRailPos = qPos;
        lastRailReveal = qRev;
        rail.style.setProperty('--rail-position', qPos);
        rail.style.setProperty('--rail-reveal', qRev);
        railSteps.forEach((step, row) => step.style.setProperty('--active-weight', Math.round(Math.max(0, 1 - Math.abs(row - position)) * reveal * 1000) / 1000));
      }
    }
    if (stageTag) stageTag.hidden = view.phase === 'clip' || mosaicOpacity === 0;
    if (scene.dataset.phase !== view.phase) {
      scene.dataset.phase = view.phase;
      if (stageTag) stageTag.textContent = view.phase === 'clip' ? '' : view.phase.toUpperCase();
      for (const step of railSteps) {
        if (step.dataset.journeyRelease === view.phase) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
      }
    }
    readMore?.toggleAttribute('data-highlight', Boolean(view.readMore));
    setPreviewReady(previewReady);
    if (reduced.matches || filmCapture) video.pause();
    else playFeatured();

    if (journey) {
      const finished = reduced.matches || elapsedTime() >= totalDuration;
      scene.dataset.playState = finished ? 'complete' : playing && !reduced.matches ? 'playing' : 'paused';
      if (playing && !reduced.matches && startedAt !== null && !finished) {
        if (view.nextAt) holdTimer = setTimeout(schedule, Math.max(0, view.nextAt - elapsedTime()));
        else schedule();
      }
    }
  }

  function schedule() {
    if (visible && !document.hidden && frameRequest === null) frameRequest = requestAnimationFrame(draw);
  }

  function playback() {
    if (holdTimer !== null) clearTimeout(holdTimer);
    holdTimer = null;
    if (!visible || document.hidden) {
      if (journey) stopClock();
      clearTimeout(openerTimeout);
      openerTimeout = null;
      video.pause();
      mosaicVideo.pause(); coreVideo?.pause(); sharpVideo?.pause();
      if (frameRequest !== null) cancelAnimationFrame(frameRequest);
      frameRequest = null;
      return;
    }
    if (journey && reduced.matches) stopClock();
    if (journey) requestAtlas();
    if (!reduced.matches && !filmCapture) {
      playFeatured();
      if (sharpCore && !sharpVideo.src) {
        sharpPoster.src = mediaURL(baseDataset, 'mosaic-core.webp?v=source-povs');
        sharpVideo.preload = 'auto';
        sharpVideo.src = mediaURL(baseDataset, 'mosaic-core.mp4?v=source-povs');
      }
      if (!centered || openerFinished) {
        loadMosaic();
        if (!stagedAtlas && mosaicVideo.src && mosaicVideo.paused) mosaicVideo.play().then(watchMosaic).catch(() => {});
        coreVideo?.play().catch(() => {});
      }
      startClock();
    } else { video.pause(); mosaicVideo.pause(); coreVideo?.pause(); sharpVideo?.pause(); }
    schedule();
  }

  function nextMosaicFrame() {
    mosaicCallback = null;
    mosaicFrame++;
    schedule();
    if (!mosaicVideo.paused && visible && !document.hidden && !mosaicLoop?.hasAttribute('data-playing')) watchMosaic();
  }

  function watchMosaic() {
    if (stagedAtlas || mosaicCallback !== null) return;
    mosaicCallback = mosaicVideo.requestVideoFrameCallback
      ? mosaicVideo.requestVideoFrameCallback(nextMosaicFrame)
      : setTimeout(nextMosaicFrame, 1000 / 32);
  }

  mosaicVideo.addEventListener('play', watchMosaic);
  mosaicVideo.addEventListener('pause', () => {
    if (mosaicCallback === null) return;
    if (mosaicVideo.cancelVideoFrameCallback) mosaicVideo.cancelVideoFrameCallback(mosaicCallback);
    else clearTimeout(mosaicCallback);
    mosaicCallback = null;
  });
  mosaicVideo.addEventListener('loadeddata', () => { mosaicFrame++; playback(); });
  if (stagedAtlas) {
    // A late video can become ready after the zoom animation has stopped drawing.
    mosaicVideo.addEventListener('timeupdate', () => {
      if (!sharpVideo.paused && mosaicVideo.currentTime > 0) schedule();
    });
    sharpVideo.addEventListener('loadeddata', schedule);
  }
  if (coreVideo) {const frame=()=>{coreFrame++;schedule();if(!coreVideo.paused)coreVideo.requestVideoFrameCallback?.(frame)};coreVideo.addEventListener('play',()=>coreVideo.requestVideoFrameCallback?.(frame));coreVideo.addEventListener('loadeddata',playback);}
  function finishOpener(skipped = false) {
    if (openerFinished) return;
    openerFinished = true;
    clearTimeout(openerTimeout);
    if (skipped) {
      video.pause();
      featured.hidden = true;
    }
    if (!filmCapture) elapsed = CENTER_TITLE_MS;
    playback();
  }
  if (centered) {
    video.addEventListener('ended', () => finishOpener());
    if (!filmCapture) {
      video.addEventListener('error', () => finishOpener(true));
      if (compactGrid || stagedAtlas) video.addEventListener('canplaythrough', loadMosaic, {once: true});
      video.addEventListener('waiting', () => {
        if (!document.hidden && !openerFinished && openerTimeout === null) {
          openerTimeout = setTimeout(() => finishOpener(true), 10000);
        }
      });
      video.addEventListener('playing', () => {
        clearTimeout(openerTimeout);
        openerTimeout = null;
      });
    }
    if (!filmCapture) window.addEventListener('pageshow', event => {
      if (event.persisted) playback();
    });
    if (!compactGrid && (!wideRelease || filmCapture)) {
      video.src = openerURL;
      video.preload = 'metadata';
    }
  } else fetch(new URL(`cs${featuredDataset}/data/mosaic-previews.json`, import.meta.url))
    .then(response => { if (!response.ok) throw Error('Preview catalog unavailable'); return response.json(); })
    .then(async catalog => {
      const clip = catalog.featured;
      video.src = featuredDataset === '1k'
        ? siteVideo(`cs${featuredDataset}/${clip.video}`, import.meta.url)
        : new URL(`cs${featuredDataset}/${clip.video}`, import.meta.url).href;
      playback();
    }).catch(error => { console.warn('Featured preview:', error); });

  new ResizeObserver(() => {
    displayWidth = surface.clientWidth;
    const ratio = Math.min(devicePixelRatio || 1, gpu ? 2 : 1.5, 2560 / Math.max(1, displayWidth));
    width = Math.max(1, Math.round(displayWidth * ratio));
    height = Math.max(1, Math.round(surface.clientHeight * ratio));
    if (!stagedAtlas && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    if (mosaicLoop && !stagedAtlas) {
      const gap = mosaicGap(width / compactGrid);
      mosaicLoop.style.setProperty('--gap-x', `${gap / (2 * width) * 100}%`);
      mosaicLoop.style.setProperty('--gap-y', `${gap / (2 * width) * 100}%`);
    }
    lastSignature = '';
    schedule();
  }).observe(surface);
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; playback(); }).observe(stage);
  if (!journey) window.addEventListener('scroll', schedule, {passive: true});
  document.addEventListener('visibilitychange', playback);
  reduced.addEventListener('change', playback);
  video.addEventListener('loadeddata', () => {
    if (journey && visible && !reduced.matches) requestAtlas();
    playback();
  });

  canvas.addEventListener('webglcontextrestored', () => {
    lastSignature = '';
    schedule();
  });
  attachMosaicPreview(surface, active => {
    scene.dataset.previewOpen = String(active);
  });
  // The local release-film capture uses the same renderer and DOM geometry.
  if (filmCapture) surface.renderFilmFrame = async (milliseconds, seconds) => {
    stopClock();playing=false;elapsed=milliseconds;
    const sources=[video,mosaicVideo,coreVideo].filter(Boolean);
    for(const source of sources){
      source.pause();
      if(source.readyState<2){source.preload='auto';source.load()}
      if(source.readyState<2)await new Promise((resolve,reject)=>{source.addEventListener('loadeddata',resolve,{once:true});source.addEventListener('error',reject,{once:true})});
      let time = seconds % source.duration;
      if (centered && source === video) {
        elapsed = Math.max(0, milliseconds - video.duration * 1000);
        time = Math.min(milliseconds / 1000, video.duration);
      }
      if(Math.abs(source.currentTime-time)>.0001){source.currentTime=time;await new Promise(resolve=>source.addEventListener('seeked',resolve,{once:true}))}
    }
    visible=true;mosaicFrame++;coreFrame++;lastSignature='';draw();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return {canvasWidth:width,canvasHeight:height,featured:video.currentSrc};
  };
  setPreviewReady(false);

}
