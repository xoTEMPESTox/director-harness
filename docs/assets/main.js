// director-harness docs: navigation, theme, copy buttons, video playback, comparison sliders and the interactive
// pieces of the Harness page. Animation lives in motion.js and is loaded at the end, unless reduced motion is on.

document.getElementById('themeToggle').addEventListener('click', () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
});

const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');
navToggle.addEventListener('click', () => {
  navToggle.setAttribute('aria-expanded', navLinks.classList.toggle('open'));
});

// Copies text and confirms on the button.
async function copyText(btn, text) {
  const label = btn.dataset.label || (btn.dataset.label = btn.textContent);
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = 'Copy failed';
  }
  setTimeout(() => { btn.textContent = label; }, 1800);
}
document.querySelectorAll('.copy-btn').forEach(btn => {
  btn.addEventListener('click', () => copyText(btn, btn.closest('.code-block').querySelector('pre').textContent.trim()));
});

// Comparison: the video holds its panes side by side in one picture, so they are always on the same frame.
// data-panes names them. The first pane is the blockout; the reader wipes any other pane over it, or sees them all.
const ICON = { play: 'M7 4l13 8-13 8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z' };
const narrow = matchMedia('(max-width: 760px)');

function make(tag, className, props = {}) {
  return Object.assign(document.createElement(tag), { className, ...props });
}

document.querySelectorAll('.wipe').forEach(fig => {
  const video = fig.querySelector('video');
  const panes = fig.dataset.panes.split('|');
  const stage = make('div', 'wipe-stage');
  const canvas = make('canvas', '');
  const ctx = canvas.getContext('2d');
  const range = make('input', 'wipe-range', { type: 'range', min: 0, max: 100, step: 0.1, value: 50 });
  const line = make('div', 'wipe-line');
  const left = make('span', 'wipe-tag l', { textContent: panes[0] });
  const right = make('span', 'wipe-tag r');
  const tags = make('div', 'wipe-tags');
  tags.append(...panes.map(textContent => make('span', '', { textContent })));
  const bar = make('div', 'wipe-bar');
  const play = make('button', 'btn-quiet wipe-play', { type: 'button' });
  const seek = make('input', 'seek', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, ariaLabel: 'Position in the clip' });
  const views = make('div', 'wipe-views');
  const poster = new Image();
  const w = video.width / panes.length, h = video.height;
  let view = +fig.dataset.start || 1;                 // the pane on the right, or 'all'

  function draw() {
    const src = video.readyState >= 2 ? video : poster;
    if (src === poster && !(poster.complete && poster.naturalWidth)) return;
    const sw = (src.videoWidth || src.naturalWidth) / panes.length, sh = src.videoHeight || src.naturalHeight;
    const pane = (i, x, y, from = 0) => ctx.drawImage(src, (i + from) * sw, 0, (1 - from) * sw, sh, x + from * w, y, (1 - from) * w, h);
    if (view === 'all') {
      panes.forEach((_, i) => (narrow.matches ? pane(i, 0, i * h) : pane(i, i * w, 0)));
    } else {
      pane(0, 0, 0);
      if (range.value < 100) pane(view, 0, 0, range.value / 100);
    }
  }
  function layout() {
    fig.dataset.view = view;
    canvas.width = view === 'all' && !narrow.matches ? w * panes.length : w;
    canvas.height = view === 'all' && narrow.matches ? h * panes.length : h;
    canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    right.textContent = panes[view] || '';
    for (const b of views.children) b.setAttribute('aria-pressed', String(b.dataset.view === String(view)));
    range.setAttribute('aria-label', `Wipe between ${panes[0]} and ${panes[view]}`);
    slide();
  }
  function slide() {
    stage.style.setProperty('--pos', range.value + '%');
    range.setAttribute('aria-valuetext', `${Math.round(range.value)}% ${panes[0]}`);
    left.style.opacity = range.value < 14 ? 0 : 1;
    right.style.opacity = range.value > 86 ? 0 : 1;
    draw();
  }
  function icon() {
    play.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${video.paused ? ICON.play : ICON.pause}"/></svg>`;
    play.setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
  }

  [...panes.keys()].slice(1).concat('all').forEach(v => {
    const b = make('button', 'btn-quiet', { type: 'button', textContent: v === 'all' ? 'Side by side' : panes.length > 2 ? panes[v] : 'Wipe' });
    b.dataset.view = v;
    b.addEventListener('click', () => { view = v; layout(); });
    views.append(b);
  });
  range.addEventListener('input', slide);
  range.addEventListener('pointermove', e => {        // with a mouse the edge follows the cursor, no dragging needed
    if (e.pointerType !== 'mouse') return;
    const box = range.getBoundingClientRect();
    range.value = (e.clientX - box.left) / box.width * 100;
    slide();
  });
  play.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
  seek.addEventListener('input', () => { if (video.duration) video.currentTime = seek.value * video.duration; });
  video.addEventListener('play', () => {
    icon();
    const tick = () => {
      draw();
      if (video.duration) seek.value = video.currentTime / video.duration;
      if (!video.paused) requestAnimationFrame(tick);
    };
    tick();
  });
  video.addEventListener('pause', icon);
  video.addEventListener('seeked', draw);
  video.addEventListener('loadeddata', draw);
  poster.addEventListener('load', draw);
  narrow.addEventListener('change', layout);

  video.controls = false;
  video.tabIndex = -1;
  video.before(stage);
  stage.append(video, canvas, tags, left, right, line, range);
  bar.append(play, seek, views);
  stage.after(bar);
  fig.classList.add('on');
  poster.src = video.poster;
  icon();
  layout();
});

// A shot beside its code: the keyframe in use lights up and fills until the next one takes over.
document.querySelectorAll('.synced').forEach(box => {
  const video = box.querySelector('video');
  const tracks = ['camera', 'pose'].map(name => [...box.querySelectorAll(`.wp[data-track="${name}"]`)]);
  const mark = () => {
    const t = video.currentTime;
    for (const keys of tracks) {
      keys.forEach((el, i) => {
        const from = +el.dataset.t, to = i + 1 < keys.length ? +keys[i + 1].dataset.t : Infinity;
        const now = t >= from && t < to;
        el.classList.toggle('now', now);
        el.style.setProperty('--p', now && to < Infinity ? (t - from) / (to - from) : 0);
      });
    }
    if (!video.paused) requestAnimationFrame(mark);
  };
  video.addEventListener('play', mark);
  video.addEventListener('seeked', mark);
});

// Videos marked data-inview play while on screen. One the reader paused stays paused; reduced motion turns this off.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const inView = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    const v = target.matches('video') ? target : target.querySelector('video');
    if (isIntersecting && !reduced.matches && !v.dataset.stopped) {
      v.play().catch(() => {});
    } else if (!isIntersecting && !v.paused) {
      v.dataset.auto = '1';
      v.pause();
    }
  }
}, { threshold: 0.4 });
document.querySelectorAll('video[data-inview]').forEach(v => {
  v.addEventListener('pause', () => {
    if (v.dataset.auto) delete v.dataset.auto;
    else v.dataset.stopped = '1';
  });
  v.addEventListener('play', () => { delete v.dataset.stopped; });
  inView.observe(v.closest('.wipe-stage') || v);
});

// Harness page: the five steps of the cycle, shown on one frame.
document.querySelectorAll('.cycle').forEach(cycle => {
  const steps = [...cycle.querySelectorAll('.cycle-step')];
  cycle.show = n => {
    cycle.dataset.step = n;
    steps.forEach((s, i) => (i + 1 === n ? s.setAttribute('aria-current', 'step') : s.removeAttribute('aria-current')));
  };
  steps.forEach((s, i) => s.addEventListener('click', () => cycle.show(i + 1)));
});

// Harness page: the lock. Each row carries the guard's answer for both states.
document.querySelectorAll('.lock').forEach(box => {
  const toggle = box.querySelector('.lock-switch');
  const show = locked => {
    toggle.setAttribute('aria-checked', locked);
    toggle.querySelector('b').textContent = locked ? 'Blockout locked' : 'Blockout unlocked';
    box.querySelectorAll('li').forEach(li => {
      const why = (locked && li.dataset.locked) || li.dataset.always || '';
      li.classList.toggle('denied', !!why);
      li.querySelector('.verdict').textContent = why ? 'Denied' : 'Allowed';
      li.querySelector('.why').textContent = why;
    });
  };
  toggle.addEventListener('click', () => show(toggle.getAttribute('aria-checked') !== 'true'));
  show(true);
});

// Sidebar: highlight the section being read.
const sideLinks = document.querySelectorAll('.sidebar-link');
if (sideLinks.length) {
  const spy = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) {
        sideLinks.forEach(a => a.classList.toggle('active', a.hash === '#' + e.target.id));
      }
    }
  }, { rootMargin: '-80px 0px -65% 0px' });
  document.querySelectorAll('.prose h2[id]').forEach(h => spy.observe(h));
}

// GSAP's files are classic scripts, so they go in as tags, in order; motion.js is a module and comes after them.
if (!reduced.matches) {
  const base = document.currentScript.src.replace('main.js', '');
  const last = ['gsap', 'ScrollTrigger', 'SplitText', 'DrawSVGPlugin'].map(name => {
    const tag = make('script', '', { src: `${base}vendor/${name}.min.js`, async: false });
    document.head.append(tag);
    return tag;
  }).pop();
  last.addEventListener('load', () => import('./motion.js'));
}
