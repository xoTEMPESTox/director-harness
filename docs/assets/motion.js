// Everything that moves (GSAP). main.js loads this only when the visitor has not asked for reduced motion,
// so the pages are complete without it: this file may hide something only to bring it back in.
import { mountField } from './field.js';

const { gsap, ScrollTrigger, SplitText, DrawSVGPlugin } = window;
gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin);
gsap.defaults({ ease: 'power3.out', duration: 0.9 });

const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const hover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const below = el => el.getBoundingClientRect().top > innerHeight * 0.85;

// ── Colour fields: page openings and the footer ──
const hero = document.querySelector('.hero');
if (hero) heroStage(); else $$('.page-hero').forEach(el => mountField(el));
// The footer's field starts only when the reader gets near it.
$$('.footer').forEach(el => ScrollTrigger.create({ trigger: el, start: 'top 140%', once: true, onEnter: () => mountField(el) }));

function heroStage() {
  if (navigator.connection?.saveData) return;
  const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', src: 'assets/video/hero.mp4' });
  const field = mountField(hero, { media: hero.querySelector('.hero-media'), video });
  if (!field) return;
  hero.querySelector('.hero-media').append(video);     // WebKit gives no frames for a video outside the page
  const START = 0.82;                                 // the state of the still picture that shows first
  const wipe = field.uniforms.uWipe;
  wipe.value = START;
  video.addEventListener('loadedmetadata', () => { video.currentTime = 3.25; }, { once: true });
  const sweep = gsap.timeline({ repeat: -1, paused: true, defaults: { ease: 'sine.inOut' } })
    .to(wipe, { value: -0.4, duration: 1.6 })
    .addLabel('reskin', '+=0.5')
    .to(wipe, { value: 1.45, duration: 3 }, 'reskin')
    .to(wipe, { value: START, duration: 1.8 }, '+=3.6');
  video.addEventListener('playing', () => sweep.play(), { once: true });

  // While the visitor paints, the picture goes back to clay so that every stroke shows.
  let idle, flood, paused = false;
  hero.addEventListener('pointermove', e => {
    if (paused || e.target.closest('a, button')) return;
    if (!sweep.paused()) { sweep.pause(); flood = gsap.to(wipe, { value: -0.4, duration: 1.4, ease: 'power2.out' }); }
    clearTimeout(idle);
    idle = setTimeout(() => {
      flood.kill();
      sweep.play('reskin');
    }, 2200);
  }, { passive: true });

  const foot = hero.querySelector('.hero-foot');
  const button = foot.querySelector('button');
  foot.classList.add('can-paint');
  button.addEventListener('click', () => {
    paused = !paused;
    clearTimeout(idle);
    flood?.kill();
    if (paused) sweep.pause(); else sweep.play();
    field.setPaused(paused);
    button.textContent = paused ? 'Play' : 'Pause';
  });
}

// ── Opening lines ──
document.fonts.ready.then(() => {
  $$('[data-intro]').forEach(el => el.classList.add('ready'));
  if (hero) {
    gsap.timeline()
      .from('.hero h1 .line', { yPercent: 60, autoAlpha: 0, stagger: 0.12, duration: 1.1, ease: 'power4.out' })
      .fromTo('.clay-to-colour', { backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0', duration: 1.8, ease: 'power2.inOut' }, 0.5)
      .from('.hero-name, .hero-desc, .hero .actions, .hero-foot', { y: 18, autoAlpha: 0, stagger: 0.09 }, 0.45);
  } else if (document.querySelector('.page-hero [data-intro]')) {
    SplitText.create('.page-hero h1', { type: 'words,chars', mask: 'words', onSplit: s =>
      gsap.from(s.chars, { yPercent: 105, stagger: 0.022, duration: 0.9, ease: 'power4.out' }) });
    gsap.from('.page-hero p', { y: 18, autoAlpha: 0, delay: 0.35 });
  }

  // Section titles rise line by line.
  $$('.section-title, .prose > h2').filter(below).forEach(el => {
    SplitText.create(el, { type: 'lines', mask: 'lines', autoSplit: true, onSplit: s =>
      gsap.from(s.lines, { yPercent: 110, stagger: 0.1, duration: 1, ease: 'power4.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } }) });
  });
});

// ── Reveal on scroll ──
const blocks = $$('.section-desc, .section .media:not(.studio-shot .media), .card, .findings > div, .rows > .row, .paths > div > .code-block, .built > div, .cost > li, .prose > figure, .prose .media-grid > figure, .sheet-grid > figure, .stills > figure, .synced, .cycle, .note-strip p')
  .filter(el => below(el) && !el.parentElement.closest('.card'));
gsap.set(blocks, { y: 32, opacity: 0 });        // not visibility: hidden, which would take them out of the tab order
ScrollTrigger.batch(blocks, {
  start: 'top 92%', once: true,
  onEnter: els => gsap.to(els, { y: 0, opacity: 1, stagger: 0.09, clearProps: 'transform,opacity' }),
});
// Anything reached by keyboard or a jump link shows at once.
document.addEventListener('focusin', e => {
  const el = blocks.find(b => b.contains(e.target));
  if (el) gsap.set(el, { clearProps: 'transform,opacity' });
});

// ── The Studio shot tips up as it arrives ──
$$('.studio-shot .media').forEach(el => gsap.fromTo(el, { rotateX: 22, scale: 0.93, transformOrigin: '50% 100%' }, {
  rotateX: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 95%', end: 'top 35%', scrub: 0.6 },
}));

// ── Comparison sliders show what they do the first time they are seen ──
$$('.wipe .wipe-range').forEach(range => {
  const at = { v: 50 };
  const intro = gsap.timeline({ paused: true, onUpdate() { range.value = at.v; range.dispatchEvent(new Event('input')); } })
    .to(at, { v: 14, duration: 0.9, ease: 'sine.inOut' }).to(at, { v: 84, duration: 1.4, ease: 'sine.inOut' }).to(at, { v: 50, duration: 1, ease: 'sine.inOut' });
  const seen = ScrollTrigger.create({ trigger: range, start: 'top 60%', once: true, onEnter: () => intro.play() });
  for (const type of ['pointermove', 'pointerdown', 'keydown']) range.addEventListener(type, () => { seen.kill(); intro.kill(); }, { once: true });
});

// ── Cursor detail ──
if (hover) {
  addEventListener('pointermove', e => {
    const el = e.target.closest?.('.glow');
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty('--mx', e.clientX - box.left + 'px');
    el.style.setProperty('--my', e.clientY - box.top + 'px');
  }, { passive: true });

  $$('.btn-primary').forEach(btn => {
    const x = gsap.quickTo(btn, 'x', { duration: 0.5 }), y = gsap.quickTo(btn, 'y', { duration: 0.5 });
    btn.addEventListener('pointermove', e => {
      const box = btn.getBoundingClientRect();
      x((e.clientX - box.left - box.width / 2) * 0.18); y((e.clientY - box.top - box.height / 2) * 0.28);
    });
    btn.addEventListener('pointerleave', () => { x(0); y(0); });
  });

  $$('.sheet-grid .media').forEach(card => {
    const rx = gsap.quickTo(card, 'rotationX', { duration: 0.6 }), ry = gsap.quickTo(card, 'rotationY', { duration: 0.6 });
    card.addEventListener('pointermove', e => {
      const box = card.getBoundingClientRect();
      ry(((e.clientX - box.left) / box.width - 0.5) * 6); rx((0.5 - (e.clientY - box.top) / box.height) * 5);
    });
    card.addEventListener('pointerleave', () => { rx(0); ry(0); });
  });
}

// ── The pipeline draws itself, then one shot travels it: grey until the reskin, colour after ──
const ROUTE = ['ref', 'lead', 'coders', 'render', 'lead', 'coders', 'render', 'handoff', 'review', 'reskin', 'output', 'log', 'lead'];
$$('svg.diagram').forEach(svg => {
  if (!svg.getClientRects().length) return;           // the other layout is the one on screen
  const path = (a, b) => svg.querySelector(`[data-from="${a}"][data-to="${b}"]`);
  const node = id => svg.querySelector(`[data-node="${id}"]`);
  const nodes = $$('[data-node]', svg), solid = $$('.a:not(.loop)', svg), rest = $$('.loop, .l', svg);
  const token = svg.querySelector('.token'), tint = token.querySelector('.tint');

  const run = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 1.2 });
  gsap.set(token, { autoAlpha: 0 });
  gsap.set(tint, { opacity: 0 });
  run.set(tint, { opacity: 0 });
  for (let i = 1; i < ROUTE.length; i++) {
    const line = path(ROUTE[i - 1], ROUTE[i]), length = line.getTotalLength(), at = { d: 0 };
    const place = () => { const p = line.getPointAtLength(at.d); gsap.set(token, { x: p.x, y: p.y }); };
    run.call(() => nodes.forEach(n => n.classList.toggle('hot', n === node(ROUTE[i - 1]))))
      .set(token, { autoAlpha: 1 }, '+=0.75')
      .fromTo(at, { d: 0 }, { d: length, duration: 0.35 + length / 420, ease: 'power1.inOut', onUpdate: place, onStart: place })
      .set(token, { autoAlpha: 0 });
    if (ROUTE[i] === 'reskin') run.set(tint, { opacity: 1 });
  }
  run.call(() => nodes.forEach(n => n.classList.toggle('hot', n === node('lead'))));

  if (below(svg)) {
    gsap.timeline({ scrollTrigger: { trigger: svg, start: 'top 78%', once: true }, onComplete: () => run.play() })
      .from(nodes, { autoAlpha: 0, y: 14, stagger: 0.1, duration: 0.5 })
      .from(solid, { autoAlpha: 0, stagger: 0.1, duration: 0.01 }, 0.3)      // hides the arrowheads until their line starts
      .from(solid, { drawSVG: 0, stagger: 0.1, duration: 0.45, ease: 'power1.inOut' }, 0.3)
      .from(rest, { autoAlpha: 0, stagger: 0.08, duration: 0.5 }, '-=0.3');
  } else run.play();
  let started = false;
  ScrollTrigger.create({ trigger: svg, start: 'top bottom', end: 'bottom top', onToggle: s => { if (started) s.isActive ? run.resume() : run.pause(); started ||= run.time() > 0; } });
});

// ── The cycle on the Harness page walks through its steps until the reader takes over ──
$$('.cycle').forEach(cycle => {
  const steps = $$('.cycle-step', cycle), fill = { v: 0 };
  const auto = gsap.timeline({ repeat: -1, paused: true });
  steps.forEach((step, i) => auto
    .call(() => cycle.show(i + 1))
    .fromTo(fill, { v: 0 }, { v: 1, duration: 3.6, ease: 'none', onUpdate: () => step.style.setProperty('--fill', fill.v) }));
  const watch = ScrollTrigger.create({ trigger: cycle, start: 'top 70%', end: 'bottom 20%', onToggle: s => (s.isActive ? auto.play() : auto.pause()) });
  if (watch.isActive) auto.play();
  cycle.addEventListener('click', () => { watch.kill(); auto.kill(); steps.forEach(s => s.style.removeProperty('--fill')); });
});

addEventListener('load', () => ScrollTrigger.refresh());
