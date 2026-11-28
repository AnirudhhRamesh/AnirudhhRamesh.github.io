export function createFeaturePoses({bones, cameras, colors, fps, width, height}) {
  const positions = cameras.map(([pov]) => pov);
  const xs = positions.map(([x]) => x);
  const ys = positions.map(([, y]) => y);
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const scale = Math.min(172 / (Math.max(...xs) - Math.min(...xs)), 104 / (Math.max(...ys) - Math.min(...ys)), 1.5);
  const project = ([x, y]) => [155 + (x - centerX) * scale, 143 - (y - centerY) * scale];
  const route = positions.map(project);
  const frameIndex = seconds => Math.min(cameras.length - 1, Math.max(0, Math.floor(seconds * fps + 1e-7)));
  const poseColors = Object.fromEntries(Object.entries(colors).map(([slot, color]) => [slot, `rgb(${color.join(',')})`]));
  const views = [
    {label: 'POV', color: '#a4d9ff', radius: 58},
    {label: 'Viewmodel', color: '#ffd796', radius: 43},
  ];

  function drawPoses(context, seconds) {
    context.save();
    context.scale(context.canvas.width / width, context.canvas.height / height);
    context.lineCap = 'round';
    context.lineWidth = 8;
    for (const [slot, segments] of bones[frameIndex(seconds)]) {
      context.strokeStyle = poseColors[slot];
      context.beginPath();
      for (const [x1, y1, x2, y2] of segments) {
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
      }
      context.stroke();
    }
    context.restore();
  }

  function drawCameras(context, seconds) {
    const frame = frameIndex(seconds);
    context.save();
    context.fillStyle = 'rgba(10, 21, 31, .36)';
    context.fillRect(0, 0, 480, 270);
    context.strokeStyle = '#57718a55';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let x = 38; x <= 278; x += 40) {
      context.moveTo(x, 36);
      context.lineTo(x, 238);
    }
    for (let y = 36; y <= 236; y += 40) {
      context.moveTo(38, y);
      context.lineTo(278, y);
    }
    context.stroke();

    for (const [end, color, weight] of [[route.length - 1, '#a4d9ff55', 3], [frame, '#a4d9ff', 4]]) {
      context.strokeStyle = color;
      context.lineWidth = weight;
      context.beginPath();
      context.moveTo(...route[0]);
      for (let i = 1; i <= end; i++) context.lineTo(...route[i]);
      context.stroke();
    }

    for (const [i, camera] of cameras[frame].entries()) {
      const {label, color, radius} = views[i];
      const [, , yaw, fov] = camera;
      const [x, y] = project(camera);
      context.strokeStyle = color;
      context.fillStyle = color;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x, y);
      context.arc(x, y, radius, -yaw - fov / 2, -yaw + fov / 2);
      context.closePath();
      context.globalAlpha = .15;
      context.fill();
      context.globalAlpha = 1;
      context.stroke();
      context.beginPath();
      context.arc(x, y, 4, 0, 2 * Math.PI);
      context.fill();

      const row = 90 + i * 83;
      context.font = '600 23px Rajdhani, system-ui, sans-serif';
      context.fillText(label, 312, row);
      context.font = '600 40px Rajdhani, system-ui, sans-serif';
      context.fillText(`${Math.round(fov * 180 / Math.PI)}°`, 312, row + 34);
    }
    context.restore();
  }

  return {drawPoses, drawCameras};
}
