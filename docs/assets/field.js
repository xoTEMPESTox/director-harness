// The live colour field (OGL): slow swirls in the brand palette that bend around the cursor.
// In the hero it also holds the shot itself: grey clay, and the reskin that is wiped or painted over it.
// hero.mp4 carries both versions in one picture, reskin on top and blockout below, so they can never drift apart.
import { Renderer, Program, Mesh, Texture, Triangle, Flowmap } from './vendor/ogl.min.js';

const vertex = `
attribute vec2 uv; attribute vec2 position; varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 0, 1); }`;

const fragment = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D tFlow;
#ifdef SHOT
uniform sampler2D tShot;
uniform vec4 uRect;   // the shot's box: x, y from the top, width, height, in canvas pixels
uniform vec3 uFade;   // how much of the box dissolves at the left, the top and the bottom
uniform float uWipe;
#endif

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; }
  return v / .875;
}

void main() {
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
  vec3 flow = texture2D(tFlow, vUv).rgb;
  float t = uTime * .05;

  vec2 q = px / min(uRes.x, 900.) * 1.5 - flow.xy * .22;
  vec2 a = vec2(fbm(q + t), fbm(q + vec2(5.2, 1.3) - t));
  vec2 b = vec2(fbm(q + 2.4 * a + vec2(1.7, 9.2) + t), fbm(q + 2.4 * a + vec2(8.3, 2.8) - t * .7));
  float f = fbm(q + 2.2 * b);
  float vein = pow(1. - abs(2. * fbm(q * 1.3 + 2.6 * b) - 1.), 9.);
  vec3 ice = vec3(.36, .68, 1.), violet = vec3(.40, .26, .92), pink = vec3(.95, .28, .68);
  vec3 col = vec3(.031, .031, .047);
  col += violet * .42 * smoothstep(.42, .85, f);
  col += ice * .34 * smoothstep(.55, .85, a.x) * f;
  col += pink * .34 * smoothstep(.55, .85, b.y) * f;
  col += mix(violet, ice, b.x) * vein * .20 * smoothstep(.35, .7, f);
  col += mix(ice, pink, b.y) * flow.b * .10;

#ifdef SHOT
  col *= .8;
  float n = fbm(px / uRect.w * 3.2 + t);
  vec2 v = (px - uRect.xy) / uRect.zw - flow.xy * .012;
  float torn = (n - .5) * .3;
  float mask = smoothstep(0., uFade.x, v.x + torn * uFade.x * 2.)
             * smoothstep(0., uFade.y, v.y + torn * uFade.y * 2.)
             * smoothstep(0., uFade.z, 1. - v.y + torn * uFade.z * 2.);
  vec2 s = clamp(v, .002, .998);
  vec3 colour = texture2D(tShot, vec2(s.x, 1. - s.y * .5)).rgb;
  vec3 clay = texture2D(tShot, vec2(s.x, .5 - s.y * .5)).rgb;
  clay = (clay - .5) * 1.25 + .42;
  float wiped = 1. - smoothstep(uWipe - .05, uWipe + .05, v.x + v.y * .12 + (n - .5) * .45);
  float edge = fbm(px / uRect.w * 14. - flow.xy * .4) * .7 + n * .3;                // a torn edge, like a loaded brush
  float painted = smoothstep(.0, .07, flow.b - .06 - edge * .34);
  float m = max(wiped, painted);
  vec3 shot = mix(clay, colour, m);
  shot += mix(ice, pink, smoothstep(.35, .65, n)) * pow(4. * m * (1. - m), 2.) * .42;   // the front glows
  col = mix(col, shot, mask);
#endif

  col += (hash(px + fract(uTime)) - .5) * .022;    // grain, hides banding
  gl_FragColor = vec4(col, 1.);
}`;

const coarse = matchMedia('(pointer: coarse)').matches;

/** Starts a field in `host`. `shot` is { media, video }: the element that marks the shot's place, and the stacked clip. */
export function mountField(host, shot) {
  // A machine that would render this on the CPU keeps the static picture instead.
  if (!document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })) return null;

  const canvas = document.createElement('canvas');
  canvas.className = 'field';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new Renderer({ canvas, dpr: coarse ? 1 : Math.min(devicePixelRatio, 1.5), alpha: false, depth: false });
  const gl = renderer.gl;
  const flow = new Flowmap(gl, { falloff: shot ? 0.42 : 0.5, dissipation: shot ? 0.982 : 0.96, alpha: 0.5 });
  const uniforms = { uRes: { value: [1, 1] }, uTime: { value: shot ? 8 : 20 }, tFlow: flow.uniform };
  let texture, video;
  if (shot) {
    texture = new Texture(gl, { generateMipmaps: false, minFilter: gl.LINEAR });
    video = shot.video;
    Object.assign(uniforms, { tShot: { value: texture }, uRect: { value: [0, 0, 1, 1] }, uFade: { value: [0.34, 0.3, 0.2] }, uWipe: { value: 0.5 } });
  }
  const mesh = new Mesh(gl, {
    geometry: new Triangle(gl),
    program: new Program(gl, { vertex, fragment: (shot ? '#define SHOT\n' : '') + fragment, uniforms, depthTest: false }),
  });

  function resize() {
    const box = host.getBoundingClientRect();
    renderer.setSize(box.width, box.height);
    canvas.style.width = canvas.style.height = '';
    uniforms.uRes.value = [box.width, box.height];
    flow.aspect = box.width / box.height;
    if (shot) {
      const m = shot.media.getBoundingClientRect();
      uniforms.uRect.value = [m.left - box.left, m.top - box.top, m.width, m.height];
      uniforms.uFade.value = m.width < box.width * 0.95 ? [0.34, 0.3, 0.2] : [0.001, 0.24, 0.2];
    }
  }
  new ResizeObserver(resize).observe(host);

  const last = { x: 0, y: 0, moved: false, known: false };
  host.addEventListener('pointermove', e => {
    const box = host.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width, y = 1 - (e.clientY - box.top) / box.height;
    if (last.known) {
      const dx = (x - last.x) * flow.aspect, dy = y - last.y, len = Math.hypot(dx, dy) || 1;
      const speed = Math.min(1, 0.45 + len * 14);      // even a slow hand leaves a full stroke
      flow.velocity.set(dx / len * speed, dy / len * speed);
    }
    flow.mouse.set(x, y);
    Object.assign(last, { x, y, moved: true, known: true });
  }, { passive: true });
  host.addEventListener('pointerleave', () => { last.known = false; });

  let seen = false, paused = false, frame = 0, before = 0, skip = false;
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (coarse && (skip = !skip)) return;             // half rate on phones
    const dt = Math.min(now - before, 50); before = now;
    uniforms.uTime.value += dt / 1000;
    if (!last.moved) { flow.mouse.set(-1); flow.velocity.set(0); }
    last.moved = false;
    flow.update();
    if (video && video.readyState >= 2) { texture.image = video; texture.needsUpdate = true; }
    renderer.render({ scene: mesh });
  }
  function sync() {
    const run = seen && !paused && !document.hidden;
    if (run && !frame) { before = performance.now(); frame = requestAnimationFrame(draw); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
    if (video) run ? video.play().catch(() => {}) : video.pause();
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }).observe(host);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', () => canvas.remove());

  host.prepend(canvas);
  resize();
  const show = () => canvas.classList.add('live');
  if (video) video.addEventListener('playing', () => requestAnimationFrame(() => requestAnimationFrame(show)), { once: true });
  else show();

  return { uniforms, setPaused(p) { paused = p; sync(); } };
}
