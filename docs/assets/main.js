// blockout-harness docs: navigation, theme, copy buttons, in-view video playback.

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

// Videos marked data-inview play while on screen. One the reader paused stays paused; reduced motion turns this off.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const inView = new IntersectionObserver(entries => {
  for (const { target: v, isIntersecting } of entries) {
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
  inView.observe(v);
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
