// Case study: optional 3D breakdown, opened from a button.
// Without scripts or WebGL the page keeps the static exploded render and the written parts list.
import { createViewer, hasWebGL } from './cooler-viewer.js?v=7';

const root = document.getElementById('explorer');
const openBtn = document.getElementById('explorer-open');
const isArabic = () => document.documentElement.lang === 'ar';

if (root && openBtn && hasWebGL()) {
  const status = root.querySelector('.explorer-status');
  const steps = [...root.querySelectorAll('.explorer-steps li')];
  const tabs = [...root.querySelectorAll('.explorer-tabs button')];
  let viewer = null, loading = false;
  openBtn.hidden = false;

  const setOpen = open => {
    root.classList.toggle('is-open', open);
    openBtn.setAttribute('aria-expanded', String(open));
    openBtn.dataset.en = open ? 'Close 3D view' : 'Open 3D breakdown';
    openBtn.dataset.ar = open ? 'إغلاق العرض ثلاثي الأبعاد' : 'فتح العرض ثلاثي الأبعاد';
    openBtn.textContent = isArabic() ? openBtn.dataset.ar : openBtn.dataset.en;
  };
  const setView = i => {
    viewer.setView(i);
    steps.forEach((el, k) => el.classList.toggle('is-active', k === i));
    tabs.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  };

  openBtn.addEventListener('click', async () => {
    if (loading) return;
    if (root.classList.contains('is-open')) { setOpen(false); viewer.stop(); return; }
    if (!viewer) {
      loading = true;
      openBtn.setAttribute('aria-disabled', 'true');
      status.textContent = isArabic() ? 'جارٍ تحميل النموذج…' : 'Loading the model…';
      try {
        viewer = await createViewer({
          canvas: root.querySelector('canvas'),
          labelLayer: root.querySelector('.explorer-labels'),
          hud: root.querySelector('.explorer-hud'),
        });
        tabs.forEach((b, i) => b.addEventListener('click', () => setView(i)));
        status.textContent = '';
      } catch (err) {
        console.error(err);
        status.textContent = isArabic()
          ? 'تعذّر تحميل النموذج ثلاثي الأبعاد. الصورة وقائمة القطع تعرضان التصميم نفسه.'
          : 'The 3D view could not load. The picture and parts list show the same design.';
        return;
      } finally {
        loading = false;
        openBtn.removeAttribute('aria-disabled');
      }
    }
    setOpen(true);
    viewer.open();
  });
}
