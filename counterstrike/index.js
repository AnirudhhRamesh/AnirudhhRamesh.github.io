const publicationTag = document.querySelector('.publication-tag');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const features = document.querySelector('.dataset-modality-section');
if (features) import('./dataset-details.js?v=recorded-inputs')
  .then(({attachDatasetFeatures}) => attachDatasetFeatures(features))
  .catch(console.warn);
const sparkles = new Set();
let lastCelebration = -Infinity;

for (const button of document.querySelectorAll('[data-copy-citation], [data-copy-snippet]')) {
  const block = button.closest('.dataset-bibtex-block');
  const code = block.querySelector('code');
  const status = block.querySelector('[role="status"]');
  const name = button.hasAttribute('data-copy-citation') ? 'BibTeX' : 'Code';
  let statusTimer;

  function showStatus(message) {
    clearTimeout(statusTimer);
    status.textContent = message;
    statusTimer = setTimeout(() => { status.textContent = ''; }, 2200);
  }

  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      showStatus(`${name} copied.`);
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      showStatus(`${name} selected.`);
    }
  });
}

for (const button of document.querySelectorAll('[data-run-snippet]')) {
  const output = document.getElementById(button.getAttribute('aria-controls'));
  const transcript = output.querySelector('pre');
  button.hidden = false;
  button.addEventListener('click', () => {
    output.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    transcript.focus();
  });
  output.querySelector('[data-close-snippet]').addEventListener('click', () => {
    output.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.focus();
  });
}

function celebratePublication() {
  const now = performance.now();
  if (!publicationTag || reducedMotion.matches || now - lastCelebration < 1100) return;
  lastCelebration = now;
  const {width, height} = publicationTag.getBoundingClientRect();
  for (let i = 0; i < 8; i++) {
    const spark = document.createElement('span');
    spark.className = 'publication-spark';
    spark.setAttribute('aria-hidden', 'true');
    spark.innerHTML = '<svg viewBox="0 0 12 12"><path d="M6 0 7.5 4.5 12 6 7.5 7.5 6 12 4.5 7.5 0 6 4.5 4.5Z"/></svg>';
    publicationTag.append(spark);
    sparkles.add(spark);
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(angle), y = Math.sin(angle);
    const transform = (spread, scale, turn) => `translate(-50%, -50%) translate(${x * (width * .48 + spread)}px, ${y * (height * .5 + spread)}px) rotate(${turn}deg) scale(${scale})`;
    const animation = spark.animate([
      {transform: transform(-3, 0, -15), opacity: 0},
      {transform: transform(4, 1, 10), opacity: 1, offset: .25},
      {transform: transform(15, .35, 45), opacity: 0},
    ], {duration: 800, delay: (i % 3) * 45, easing: 'ease-out', fill: 'both'});
    animation.finished.catch(() => {}).finally(() => { spark.remove(); sparkles.delete(spark); });
  }
}

function tracePublicationBorder() {
  if (reducedMotion.matches) return;
  const {width, height} = publicationTag.getBoundingClientRect();
  const namespace = 'http://www.w3.org/2000/svg';
  const trace = document.createElementNS(namespace, 'svg');
  trace.classList.add('publication-trace');
  trace.setAttribute('aria-hidden', 'true');
  trace.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const outline = document.createElementNS(namespace, 'rect');
  outline.setAttribute('x', '1');
  outline.setAttribute('y', '1');
  outline.setAttribute('width', width - 2);
  outline.setAttribute('height', height - 2);
  outline.setAttribute('pathLength', '100');
  trace.append(outline);
  publicationTag.append(trace);
  const lap = outline.animate([{strokeDashoffset: 24}, {strokeDashoffset: -100}], {
    duration: 850, easing: 'ease-in-out', fill: 'both',
  });
  lap.finished.then(celebratePublication, () => {}).finally(() => trace.remove());
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) lap.cancel();
  }, {once: true});
}

if (publicationTag) {
  window.setTimeout(() => {
    if (document.body.classList.contains('dataset-intro')) return;
    if (publicationTag.classList.contains('viewer-venue')) tracePublicationBorder();
    else celebratePublication();
  }, 550);
  document.addEventListener('landing-title-shown', tracePublicationBorder, {once: true});
  publicationTag.addEventListener('pointerenter', celebratePublication);
  publicationTag.addEventListener('focus', celebratePublication);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      for (const spark of sparkles) {
        for (const animation of spark.getAnimations()) animation.cancel();
        spark.remove();
      }
      sparkles.clear();
    }
  });
}
