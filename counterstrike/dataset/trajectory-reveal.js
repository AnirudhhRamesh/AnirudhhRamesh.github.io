const spawnHold = 420;
const endHold = 360;
const pointDuration = 18;
const trailLength = 8;
const teamColors = {T: '#e8bf79', CT: '#80b9ff'};

function loadImage(url) {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

function pointAt(path, index) {
  const start = Math.floor(index) * 2;
  const fraction = index % 1;
  return fraction ? [
    path[start] + (path[start + 2] - path[start]) * fraction,
    path[start + 1] + (path[start + 3] - path[start + 1]) * fraction,
  ] : [path[start], path[start + 1]];
}

function drawSegment(context, path, start, end) {
  if (end <= start) return;
  context.beginPath();
  context.moveTo(...pointAt(path, start));
  for (let step = Math.floor(start) + 1; step < end; step++) {
    context.lineTo(path[step * 2], path[step * 2 + 1]);
  }
  context.lineTo(...pointAt(path, end));
  context.stroke();
}

function drawSpawnLabels(context, spawns, size, opacity) {
  context.save();
  context.globalAlpha = opacity;
  context.font = '600 20px system-ui, sans-serif';
  context.textAlign = 'center';
  context.lineJoin = 'round';
  context.lineWidth = 5;
  context.strokeStyle = '#0b151d';
  for (const [side, [x, y]] of Object.entries(spawns)) {
    const labelX = Math.max(52, Math.min(size - 52, x));
    const labelY = Math.max(21, y - 18);
    context.fillStyle = teamColors[side];
    context.strokeText(`${side} spawn`, labelX, labelY);
    context.fillText(`${side} spawn`, labelX, labelY);
  }
  context.restore();
}

function areaVisits(players, areaAt, hold) {
  if (!areaAt) return [];
  const visits = new Map();
  function record(path, step, time) {
    const [x, y] = pointAt(path, step);
    const area = areaAt(x, y);
    if (area != null && (!visits.has(area) || time < visits.get(area).time)) {
      visits.set(area, {area, time, x, y});
    }
  }
  for (const {path, last, delay} of players) {
    record(path, 0, 0);
    for (let i = 0; i < last; i++) {
      const x = path[i * 2 + 2] - path[i * 2];
      const y = path[i * 2 + 3] - path[i * 2 + 1];
      const steps = Math.ceil(Math.hypot(x, y) / 2);
      for (let step = 1; step <= steps; step++) {
        const position = i + step / steps;
        record(path, position, hold + delay + position * pointDuration);
      }
    }
  }
  return [...visits.values()].sort((a, b) => a.time - b.time);
}

export function createTrajectoryReveal(canvas, heatmap, releaseHash, areas, pathPrefix = '', hasHeatmap = Boolean(areas)) {
  const context = canvas.getContext('2d');
  const size = canvas.width;
  const makeLayer = () => {
    const layer = document.createElement('canvas');
    layer.width = layer.height = size;
    return layer.getContext('2d');
  };
  const visited = makeLayer();
  const revealed = makeLayer();
  const trails = makeLayer();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const assets = new Map();
  let animation, selection = 0, running = false;

  function stop() {
    selection++;
    cancelAnimationFrame(animation);
    running = false;
    canvas.hidden = true;
    heatmap.hidden = false;
    areas?.finishReveal();
  }

  function readMap(map, heatmapUrl) {
    if (!assets.has(map)) {
      const files = Promise.all([
        loadImage(`data/coverage/${map}-outline.webp`),
        loadImage(heatmapUrl),
        fetch(`data/coverage/${pathPrefix}${map}-paths.json?v=heatmap-reveal`).then(response => {
          if (!response.ok) throw new Error('Trajectories unavailable');
          return response.json();
        }),
      ]).then(([outline, final, data]) => {
        if (data.release_sha256 !== releaseHash || !data.spawns || !data.paths.length) throw new Error('Trajectory data differs from the heatmap release');
        return {outline, final, paths: data.paths, spawns: data.spawns};
      });
      assets.set(map, files);
    }
    return assets.get(map);
  }

  async function show(map, heatmapUrl) {
    stop();
    const animate = Boolean(map && !motion.matches && context && visited && revealed && trails);
    const areaData = areas?.show(map, animate);
    if (!animate) return;
    const current = selection;
    running = true;
    try {
      const [{outline, final, paths, spawns}, areaAt] = await Promise.all([readMap(map, heatmapUrl), areaData]);
      if (selection !== current) return;
      const players = paths.map(({side, points}, index) => ({
        path: points, last: points.length / 2 - 1, at: 0, delay: index * 5, color: teamColors[side],
      }));
      const hold = Object.keys(spawns).length ? spawnHold : 0;
      const pathEnd = hold + Math.max(...players.map(player => player.delay + player.last * pointDuration));
      const heatmapFadeStart = Math.min(hold + 400, pathEnd / 2);
      const duration = pathEnd + endHold;
      const visits = areaVisits(players, areaAt, hold);
      let nextVisit = 0;
      visited.clearRect(0, 0, size, size);
      visited.lineCap = visited.lineJoin = 'round';
      visited.lineWidth = 13;
      visited.strokeStyle = '#ffffff45';
      revealed.fillStyle = '#fff';
      trails.lineCap = trails.lineJoin = 'round';
      trails.lineWidth = 2;
      heatmap.hidden = true;
      canvas.hidden = false;
      let started;

      function draw(now) {
        if (motion.matches) return stop();
        started ??= now;
        const elapsed = now - started;
        if (elapsed >= duration) return stop();
        const fade = Math.max(0, Math.min(1, (elapsed - heatmapFadeStart) / (pathEnd - heatmapFadeStart)));
        const blend = fade * fade * (3 - 2 * fade);
        const first = nextVisit;
        while (nextVisit < visits.length && visits[nextVisit].time <= elapsed) nextVisit++;
        areas?.reveal(visits.slice(first, nextVisit), elapsed, blend);

        trails.clearRect(0, 0, size, size);
        for (const player of players) {
          const time = Math.max(0, elapsed - hold - player.delay);
          const next = Math.min(time / pointDuration, player.last);
          drawSegment(visited, player.path, player.at, next);
          player.at = next;
          if (next < player.last) {
            trails.strokeStyle = `${player.color}b3`;
            trails.fillStyle = player.color;
            drawSegment(trails, player.path, Math.max(0, next - trailLength), next);
            const [x, y] = pointAt(player.path, next);
            trails.beginPath();
            trails.arc(x, y, 2.5, 0, Math.PI * 2);
            trails.fill();
          }
        }

        revealed.clearRect(0, 0, size, size);
        revealed.drawImage(visited.canvas, 0, 0);
        revealed.globalAlpha = blend;
        revealed.fillRect(0, 0, size, size);
        revealed.globalAlpha = 1;
        revealed.globalCompositeOperation = 'source-in';
        revealed.drawImage(final, 0, 0, size, size);
        revealed.globalCompositeOperation = 'source-over';
        if (hasHeatmap) {
          trails.globalCompositeOperation = 'destination-in';
          trails.drawImage(outline, 0, 0, size, size);
          trails.globalCompositeOperation = 'source-over';
        }

        context.clearRect(0, 0, size, size);
        context.globalAlpha = hasHeatmap ? 1 - blend : 1;
        context.drawImage(outline, 0, 0, size, size);
        context.globalAlpha = 1;
        if (hasHeatmap) context.drawImage(revealed.canvas, 0, 0);
        context.globalAlpha = Math.max(0, Math.min(1, (pathEnd - elapsed) / 300));
        context.drawImage(trails.canvas, 0, 0);
        context.globalAlpha = 1;
        const labelOpacity = 1 - Math.max(0, (elapsed - hold) / 500);
        if (hold && labelOpacity > 0) drawSpawnLabels(context, spawns, size, labelOpacity);
        animation = requestAnimationFrame(draw);
      }
      animation = requestAnimationFrame(draw);
    } catch {
      assets.delete(map);
      if (selection === current) stop();
    }
  }

  return {show, get running() { return running; }};
}
