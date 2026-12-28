/**
 * @file Endless terrain at the bottom of the home page.
 *
 * Heights depend only on world coordinates, so strips of land always line up.
 * One world unit is one grid cell. x is right, y is up and z is forward.
 */

/** What moves the camera forward. */
export const Motion = Object.freeze({
  DRIFT: 'drift', // time, at a fixed speed
  SCROLL: 'scroll', // scrolling, on a page that never ends
});

const HALF_WIDTH = 170; // cells to each side of the camera
const DEPTH = 32; // cells per strip, front to back
const VIEW_DISTANCE = 170; // the fog hides everything by here
const MAX_HEIGHT = 9;
const CAMERA_HEIGHT = 14; // clear of the highest peaks
const HORIZON = 0.55; // -1 is the bottom of the canvas, 1 is the top
const DRIFT_SPEED = 6; // cells per second
const CELLS_PER_PIXEL = 0.04; // when scrolling
const SEA_LEVEL = -3;
const COLUMNS = 2 * HALF_WIDTH + 1;

const VERTEX_SHADER = `
    attribute vec3 aVertexNormal;
    attribute vec3 aVertexPosition;

    uniform vec2 uScale;
    uniform float uOffset;

    varying vec3 vPosition;
    varying vec3 vNormal;
    varying vec3 vColorDiffuse;

    void main(void) {
      // A level camera needs no rotation, only the position relative to it.
      vec3 position = aVertexPosition + vec3(0.0, -${CAMERA_HEIGHT.toFixed(1)}, uOffset);
      // Scaled so that low-precision phones can normalize it.
      vPosition = position / ${VIEW_DISTANCE.toFixed(1)};
      vNormal = normalize(aVertexNormal);

      // Color choices from https://www.colourlovers.com
      if (aVertexPosition.y > 3.2) {
        vColorDiffuse = vec3(1, 1, 1);
      } else if (aVertexPosition.y > 0.4) {
        vColorDiffuse = vec3(103.0/255.0,89.0/255.0,106.0/255.0);
      } else if (aVertexPosition.y > ${SEA_LEVEL.toFixed(1)}) {
        vColorDiffuse = vec3(136.0/255.0,159.0/255.0,87.0/255.0);
      } else {
        vColorDiffuse = vec3(11.0/255.0,72.0/255.0,107.0/255.0);
      }

      // Moving the horizon in the projection keeps the camera level.
      const float near = 1.0;
      const float far = 400.0;
      gl_Position = vec4(
        position.x * uScale.x,
        position.y * uScale.y + ${HORIZON} * position.z,
        (position.z * (far + near) - 2.0 * far * near) / (far - near),
        position.z);
    }
`;

const FRAGMENT_SHADER = `
    precision mediump float;

    varying vec3 vPosition;
    varying vec3 vNormal;
    varying vec3 vColorDiffuse;

    void main(void) {
      // The light is a direction, like the sun, so it never gets left behind.
      vec3 vectorToLightSource = normalize(vec3(-0.6, 0.7, -0.4));
      vec3 normalEye = normalize(vNormal);

      vec3 viewVectorEye = -normalize(vPosition);
      vec3 halfViewEyeLight = normalize(viewVectorEye + vectorToLightSource);
      float hdotn = max(dot(halfViewEyeLight, normalEye), 0.0);

      float specularLightWeightning = pow(hdotn, 23.0);
      float diffuseLightWeightning = max(dot(normalEye, vectorToLightSource), 0.0);

      vec4 fragColor = vec4(vec3(0.05)
                      + vColorDiffuse * diffuseLightWeightning
                      + vec3(0.025) * specularLightWeightning, 1.0);

      // Fade to transparent, so the page's background is the sky and fog.
      float fog = smoothstep(0.1, 1.0, vPosition.z);
      gl_FragColor = clamp(fragColor, 0.0, 1.0) * (1.0 - fog);
    }
`;

const seed = Math.floor(Math.random() * 2 ** 32);

/** Random number from 0 to 1 that is always the same for the same point. */
function random(x, z, octave) {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(octave, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Smooth noise from -1 to 1. */
function noise(x, z, octave) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const u = (x - x0) ** 2 * (3 - 2 * (x - x0));
  const v = (z - z0) ** 2 * (3 - 2 * (z - z0));
  const near = random(x0, z0, octave) * (1 - u) + random(x0 + 1, z0, octave) * u;
  const far = random(x0, z0 + 1, octave) * (1 - u) + random(x0 + 1, z0 + 1, octave) * u;
  return 2 * (near * (1 - v) + far * v) - 1;
}

function height(x, z) {
  let y = 0;
  let amplitude = 7;
  let size = 34;
  for (let octave = 0; octave < 5; octave++) {
    // Turn each octave so its grid doesn't show.
    const cos = Math.cos(octave + 0.5);
    const sin = Math.sin(octave + 0.5);
    y += amplitude * noise((x * cos - z * sin) / size, (x * sin + z * cos) / size, octave);
    amplitude *= 0.48;
    size *= 0.5;
  }
  return Math.max(SEA_LEVEL, Math.min(y, MAX_HEIGHT));
}

/** Positions and normals for one strip, interleaved. */
function stripVertices(index) {
  // One extra cell on every side, for the normals at the edges.
  const stride = COLUMNS + 2;
  const heights = new Float32Array(stride * (DEPTH + 3));
  for (let row = 0; row < DEPTH + 3; row++) {
    for (let col = 0; col < stride; col++) {
      heights[row * stride + col] = height(col - 1 - HALF_WIDTH, index * DEPTH + row - 1);
    }
  }

  const vertices = new Float32Array(COLUMNS * (DEPTH + 1) * 6);
  let i = 0;
  for (let row = 0; row <= DEPTH; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const at = (row + 1) * stride + col + 1;
      vertices[i++] = col - HALF_WIDTH;
      vertices[i++] = heights[at];
      vertices[i++] = row;
      vertices[i++] = heights[at - 1] - heights[at + 1];
      vertices[i++] = 2;
      vertices[i++] = heights[at - stride] - heights[at + stride];
    }
  }
  return vertices;
}

function stripIndices() {
  const indices = [];
  for (let row = 0; row < DEPTH; row++) {
    for (let col = 0; col < COLUMNS - 1; col++) {
      const at = row * COLUMNS + col;
      indices.push(at, at + 1, at + COLUMNS, at + 1, at + COLUMNS + 1, at + COLUMNS);
    }
  }
  return new Uint16Array(indices);
}

function createRenderer(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const indices = stripIndices();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  const aPosition = gl.getAttribLocation(program, 'aVertexPosition');
  const aNormal = gl.getAttribLocation(program, 'aVertexNormal');
  gl.enableVertexAttribArray(aPosition);
  gl.enableVertexAttribArray(aNormal);
  const uScale = gl.getUniformLocation(program, 'uScale');
  const uOffset = gl.getUniformLocation(program, 'uOffset');
  gl.enable(gl.DEPTH_TEST);

  const strips = new Map();

  return function draw(cameraZ) {
    const { width, height } = gl.canvas;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = width / height;
    const scaleX = 1 / Math.min(1, aspect / 2);
    gl.uniform2f(uScale, scaleX, scaleX * aspect);

    const first = Math.floor(cameraZ / DEPTH);
    const last = Math.floor((cameraZ + VIEW_DISTANCE) / DEPTH);
    for (const [index, buffer] of strips) {
      if (index < first || index > last) {
        gl.deleteBuffer(buffer);
        strips.delete(index);
      }
    }
    for (let index = first; index <= last; index++) {
      if (!strips.has(index)) {
        strips.set(index, gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, strips.get(index));
        gl.bufferData(gl.ARRAY_BUFFER, stripVertices(index), gl.STATIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, strips.get(index));
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);
      gl.uniform1f(uOffset, index * DEPTH - cameraZ);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    }
  };
}

/**
 * Add the terrain below the page's content.
 * @param {HTMLElement} scene Holds the content
 * @param {string} motion One of Motion
 */
export function start(scene, motion) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl');
  let draw = gl && createRenderer(gl);
  if (!draw) return;

  const spacer = document.createElement('div');
  scene.append(canvas);
  scene.after(spacer);
  scene.classList.add('has-terrain', `terrain-${motion}`);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  let cameraZ = 0;
  let lastTime = 0;
  let queued = false;

  function render(time) {
    queued = false;
    if (motion === Motion.SCROLL) {
      const scrolled = Math.max(0, window.scrollY);
      // Keep the page a few screens longer than the current position.
      const needed = scrolled + 3 * window.innerHeight;
      if (spacer.offsetHeight < needed) spacer.style.height = `${needed + 3 * window.innerHeight}px`;
      cameraZ = scrolled * CELLS_PER_PIXEL;
    } else if (onScreen && !reducedMotion.matches) {
      // The limit stops the camera jumping ahead after a pause, such as a hidden tab.
      cameraZ += DRIFT_SPEED * Math.min(time - lastTime, 100) / 1000;
      lastTime = time;
      queueRender();
    }
    if (!gl.isContextLost()) draw(cameraZ);
  }
  function queueRender() {
    if (!queued) requestAnimationFrame(render);
    queued = true;
  }
  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    scene.style.setProperty('--scene-height', `${scene.offsetHeight}px`);
    queueRender();
  }

  new ResizeObserver(resize).observe(canvas);
  if (motion === Motion.SCROLL) {
    window.addEventListener('scroll', queueRender, { passive: true });
  } else {
    reducedMotion.addEventListener('change', queueRender);
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      queueRender();
    }).observe(canvas);
  }
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    draw = createRenderer(gl);
    queueRender();
  });
}
