import {JOURNEY_LAYOUT, CENTER_LAYOUT, RELEASE_LAYOUT, JOURNEY_GAP, CORE_RELEASE_RADIUS} from './mosaic-layout.js';

const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = vec2(position.x * .5 + .5, .5 - position.y * .5);
  gl_Position = vec4(position, 0., 1.);
}`;
const fragmentSource = `
precision highp float;
varying vec2 uv;
uniform sampler2D atlas;
uniform sampler2D coreAtlas;
uniform float mixedDatasets;
uniform sampler2D layoutTexture;
uniform vec2 grid;
uniform vec2 viewport;
uniform vec3 gapStyle;
uniform vec3 backgroundColor;
uniform vec2 layoutSize;
uniform vec2 atlasSize;
uniform float journey;
uniform float whiteout;
uniform float renderedCells;
uniform float activity;
uniform float activityTime;
uniform float compactGrid;
vec2 gapCoverage(vec2 local, vec2 cellSize, vec2 border) {
  vec2 distanceToEdge = min(local, 1. - local) * cellSize;
  vec2 halfGap = border * cellSize * .5;
  return clamp(.5 - distanceToEdge + halfGap, 0., 1.) - clamp(.5 - distanceToEdge - halfGap, 0., 1.);
}
void main() {
  vec3 background = backgroundColor;
  bool centeredRelease = journey > 1.5;
  bool corner = journey > .5 && !centeredRelease;
  vec2 offset = corner ? vec2(0., grid.y - 1.) : (grid - 1.) * .5;
  vec2 point = uv * grid - offset;
  vec2 cell = floor(point);
  vec2 mapCell = cell + (corner ? vec2(0., 32.) : floor(layoutSize * .5));
  if (any(lessThan(mapCell, vec2(0.))) || any(greaterThanEqual(mapCell, layoutSize)) || (!centeredRelease && all(equal(cell, vec2(0.))))) {
    gl_FragColor = vec4(background, 1.); return;
  }
  vec2 cellSize = viewport / grid;
  float gap = min(gapStyle.y, max(gapStyle.x, cellSize.x * gapStyle.z));
  vec2 border = centeredRelease ? vec2(gap / cellSize.x) : vec2(gap) / cellSize;
  vec2 local = fract(point);
  vec2 coverage = centeredRelease ? gapCoverage(local, cellSize, border) : vec2(0.);
  if (centeredRelease ? any(greaterThanEqual(coverage, vec2(1.))) :
      any(lessThan(local, border * .5)) || any(greaterThan(local, 1. - border * .5))) {
    gl_FragColor = vec4(background, 1.); return;
  }
  local = clamp((local - border * .5) / (1. - border), 0., 1.);
  float index = floor(texture2D(layoutTexture, (mapCell + .5) / layoutSize).r * 255. + .5);
  vec2 tile = vec2(mod(index, 16.), floor(index / 16.));
  vec2 atlasGrid = vec2(16., 12.);
  if (compactGrid > 0.) {
    atlasGrid = vec2(compactGrid);
    tile = cell + floor(atlasGrid * .5);
  }
  vec2 tilePixels = atlasSize / atlasGrid;
  float aspect = cellSize.x / cellSize.y;
  float sourceAspect = tilePixels.x / tilePixels.y;
  vec2 crop = min(vec2(1.), vec2(aspect / sourceAspect, sourceAspect / aspect));
  vec2 cropPixels = tilePixels * crop;
  // Sample within each tile's texel centers so filtering never leaks neighbors.
  vec2 pixel = tile * tilePixels + (tilePixels - cropPixels) * .5 + .5 + local * (cropPixels - 1.);
  bool coreCell = mixedDatasets > .5 && (centeredRelease ? all(lessThanEqual(abs(cell), vec2(${CORE_RELEASE_RADIUS.x}.0, ${CORE_RELEASE_RADIUS.y}.0))) : (cell.x >= 0. && cell.x < 9. && cell.y <= 0. && cell.y > -7.));
  vec3 color = coreCell ? texture2D(coreAtlas, pixel / atlasSize).rgb : texture2D(atlas, pixel / atlasSize).rgb;
  if (corner) {
    float outer = (cell.x >= 29. || cell.y <= -21.) ? 1. : 0.;
    float depth = -cell.y;
    float revealIndex = depth < 21. ? depth * 16. + cell.x - 29. : 21. * 16. + (depth - 21.) * 45. + cell.x;
    float revealed = clamp(renderedCells - revealIndex, 0., 1.);
    float breath = .5 - .5 * cos(activityTime * 1.6);
    float opacity = .1 - .07 * activity * breath * (1. - revealed);
    color = mix(color, backgroundColor, whiteout * outer * (1. - opacity));
  }
  gl_FragColor = vec4(mix(color, background, 1. - (1. - coverage.x) * (1. - coverage.y)), 1.);
}`;

export function createMosaicGPU(canvas, journey, background = journey ? [1,1,1] : [0,0,0], centered = false, compactGrid = 0) {
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance'});
  if (!gl) return null;
  const mapping = centered ? RELEASE_LAYOUT : journey ? JOURNEY_LAYOUT : CENTER_LAYOUT;
  let program, texture, coreTexture, coreResident, coreResidentFrame, locations, residentSource, residentFrame, sourceWidth = 0, sourceHeight = 0, coreWidth = 0, coreHeight = 0, lost = false;
  function initialize() {
    const shader = (type, source) => {
      const value = gl.createShader(type); gl.shaderSource(value, source); gl.compileShader(value);
      if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(value));
      return value;
    };
    program = gl.createProgram();
    const vertex = shader(gl.VERTEX_SHADER, vertexSource), fragment = shader(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position'); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    locations = Object.fromEntries(['atlas','coreAtlas','mixedDatasets','layoutTexture','grid','viewport','gapStyle','backgroundColor','layoutSize','atlasSize','journey','whiteout','renderedCells','activity','activityTime'].map(name => [name, gl.getUniformLocation(program, name)]));
    const makeTexture = () => {
      const value = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, value);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return value;
    };
    gl.activeTexture(gl.TEXTURE1);
    makeTexture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, mapping.columns, mapping.rows, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mapping.cells);
    gl.activeTexture(gl.TEXTURE0); texture = makeTexture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE2); coreTexture = makeTexture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    coreResident = null; coreResidentFrame = null;
    coreWidth = 0; coreHeight = 0;
    gl.uniform1i(locations.coreAtlas, 2);
    gl.uniform1i(locations.atlas, 0); gl.uniform1i(locations.layoutTexture, 1);
    gl.uniform2f(locations.layoutSize, mapping.columns, mapping.rows); gl.uniform1f(locations.journey, centered ? 2 : journey ? 1 : 0);
    gl.uniform3f(locations.gapStyle, journey ? JOURNEY_GAP.min : 0, journey ? JOURNEY_GAP.max : 3, journey ? JOURNEY_GAP.fraction : .04);
    gl.uniform3f(locations.backgroundColor, ...background);
    gl.uniform1f(gl.getUniformLocation(program, 'compactGrid'), compactGrid);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    residentSource = null; residentFrame = null; sourceWidth = 0; sourceHeight = 0;
  }
  try { initialize(); } catch (error) { console.warn('GPU mosaic unavailable; using canvas fallback.', error); return null; }
  canvas.addEventListener('webglcontextlost', event => {event.preventDefault(); lost = true;});
  canvas.addEventListener('webglcontextrestored', () => {initialize(); lost = false;});
  return {
    render(source, frame, view, coreSource = null, coreFrame = 0) {
      if (lost) return;
      gl.useProgram(program); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
      const width = source.videoWidth || source.naturalWidth, height = source.videoHeight || source.naturalHeight;
      if (source !== residentSource || frame !== residentFrame) {
        if (width !== sourceWidth || height !== sourceHeight) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
          sourceWidth = width; sourceHeight = height;
        } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        residentSource = source; residentFrame = frame;
      }
      gl.uniform1f(locations.mixedDatasets, coreSource ? 1 : 0);
      if (coreSource && (coreSource !== coreResident || coreFrame !== coreResidentFrame)) {
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, coreTexture);
        const width = coreSource.videoWidth || coreSource.naturalWidth;
        const height = coreSource.videoHeight || coreSource.naturalHeight;
        if (width === coreWidth && height === coreHeight) {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, coreSource);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, coreSource);
          coreWidth = width;
          coreHeight = height;
        }
        coreResident = coreSource; coreResidentFrame = coreFrame;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(locations.viewport, canvas.width, canvas.height); gl.uniform2f(locations.grid, view.columns, view.rows);
      gl.uniform2f(locations.atlasSize, sourceWidth, sourceHeight); gl.uniform1f(locations.whiteout, view.whiteout);
      gl.uniform1f(locations.renderedCells, view.renderedCells || 0);
      gl.uniform1f(locations.activity, view.activity || 0); gl.uniform1f(locations.activityTime, view.activityTime || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}
