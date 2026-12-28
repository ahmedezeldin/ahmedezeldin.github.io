// Homepage hero: a still render of the cooler that becomes a live 3D model once the page has settled.
// The view buttons always work; without WebGL they switch between still renders.
import { createViewer, hasWebGL } from './cooler-viewer.js?v=7';

const stage = document.getElementById('hero-stage');
const hint = document.getElementById('hero-hint');
const buttons = [...document.querySelectorAll('#hero-views button')];
const views = { assembled: 0, exploded: 5 };
const LABEL = {
  en: 'Medicine Cooler model. Drag, or use the left and right arrow keys, to turn it.',
  ar: 'نموذج مبرّد الأدوية. اسحب أو استخدم السهمين الأيمن والأيسر لتدويره.',
};
let viewer = null, loading = null, view = 'assembled';

// The other two pictures are only fetched when they are about to be seen.
const picture = name => stage.querySelector('.s-' + name);
function fetchPicture(name) {
  const img = picture(name);
  if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
}

function show(next, instant = false) {
  view = next;
  if (view === 'photo' || (view === 'exploded' && !viewer)) fetchPicture(view);
  stage.dataset.view = view;
  buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  for (const name of ['assembled', 'exploded', 'photo']) {
    if (name === view) picture(name).removeAttribute('aria-hidden'); else picture(name).setAttribute('aria-hidden', 'true');
  }
  if (viewer) {
    if (view in views) { viewer.setView(views[view], instant); viewer.open(); } else viewer.stop();
  }
}

function goLive() {
  // The live model takes over in the same pose as the still, so swap without a cross-fade.
  show(view, true);
  stage.classList.add('is-live', 'is-swapping');
  requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('is-swapping')));
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.dataset.labelEn = LABEL.en; stage.dataset.labelAr = LABEL.ar;
  stage.setAttribute('aria-label', LABEL[document.documentElement.lang] || LABEL.en);
  hint.hidden = false;
  let seen = false;
  try { seen = !!sessionStorage.getItem('cooler-intro'); sessionStorage.setItem('cooler-intro', '1'); } catch { /* Optional. */ }
  if (!seen) setTimeout(() => { if (view === 'assembled') viewer?.intro(); }, 500);
}

function backToStill() {
  viewer = null;
  stage.classList.remove('is-live');
  stage.removeAttribute('tabindex');
  hint.hidden = true;
  show(view);
}

function load() {
  if (!hasWebGL()) return Promise.resolve();
  loading ||= createViewer({
    canvas: stage.querySelector('canvas'), follow: true,
    onTurn: () => hint.classList.add('is-done'),
    onLost: backToStill,
  }).then(v => { viewer = v; goLive(); })
    .catch(err => { console.warn('3D view unavailable, keeping the still render.', err); hint.hidden = true; });
  return loading;
}

if (stage && buttons.length) {
  document.getElementById('hero-views').hidden = false;
  buttons.forEach(b => {
    b.addEventListener('click', () => { show(b.dataset.view); if (b.dataset.view in views) load(); });
    if (b.dataset.view === 'photo') for (const type of ['pointerenter', 'focus']) b.addEventListener(type, () => fetchPicture('photo'), { once: true });
  });
  // Arrow keys turn the model for people not using a mouse.
  stage.addEventListener('keydown', e => {
    if (!viewer || !(view in views) || !(e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    e.preventDefault();
    viewer.turn(e.key === 'ArrowLeft' ? -0.25 : 0.25);
  });

  // The live model loads after everything else. On a metered or slow connection it waits for a tap.
  const net = navigator.connection;
  if (net?.saveData || /2g|3g/.test(net?.effectiveType || '')) {
    if (hasWebGL()) {
      hint.hidden = false;
      stage.addEventListener('click', load, { once: true });
    }
  } else {
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 300));
    const start = () => idle(load, { timeout: 2500 });
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  }
}
