// Shared by every page: menu, current-section marker, photo viewer, copy email.
const root = document.documentElement;
root.classList.add('js');

// ---------- Menu on small screens ----------
const menuBtn = document.getElementById('menu-toggle');
const menu = document.getElementById('site-nav');
const setMenu = open => { menuBtn.setAttribute('aria-expanded', String(open)); menu.classList.toggle('is-open', open); };
menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { setMenu(false); menuBtn.focus(); }
});
document.addEventListener('click', e => { if (!e.target.closest('.top')) setMenu(false); });

// ---------- Mark the section being read ----------
const spyLinks = [...document.querySelectorAll('[data-spy] a[href^="#"]')];
if (spyLinks.length) {
  let clicked = null, queued = false;
  const mark = () => {
    queued = false;
    let current = null;
    for (const link of spyLinks) {
      if (document.querySelector(link.hash).getBoundingClientRect().top <= window.innerHeight * 0.35) current = link;
    }
    if (window.innerHeight + window.scrollY >= root.scrollHeight - 4) current = spyLinks[spyLinks.length - 1];
    current = clicked || current;
    spyLinks.forEach(link => { if (link === current) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
  };
  window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, { passive: true });
  // A chosen link stays marked until the visitor scrolls again, even if its section can't reach the top.
  spyLinks.forEach(link => link.addEventListener('click', () => { clicked = link; mark(); }));
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) window.addEventListener(type, () => { clicked = null; }, { passive: true });
  mark();
}

// ---------- Photo viewer ----------
const lightbox = document.getElementById('lightbox');
if (lightbox && typeof lightbox.showModal === 'function') {
  const img = lightbox.querySelector('img');
  document.querySelectorAll('a[data-zoom]').forEach(link => link.addEventListener('click', e => {
    e.preventDefault();
    img.src = link.href;
    img.alt = link.querySelector('img').alt;
    lightbox.showModal();
  }));
  lightbox.querySelector('button').addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', e => { if (e.target === lightbox) lightbox.close(); });
}

// ---------- Copy email ----------
const copyBtn = document.getElementById('copy-email');
if (copyBtn && navigator.clipboard) {
  const status = document.getElementById('copy-status');
  let timer;
  copyBtn.hidden = false;
  copyBtn.addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(copyBtn.dataset.copy); } catch { ok = false; }
    status.textContent = ok ? 'Email copied' : 'Copying failed. Select the address instead.';
    clearTimeout(timer);
    timer = setTimeout(() => { status.textContent = ''; }, 4000);
  });
}
