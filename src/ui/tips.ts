import { site, tapWord } from '../content/site';

/** Rotating tips under the look/lean hint: a gentle tour of what you can do in the seat. */
export function startTips(el: HTMLElement, reducedMotion: () => boolean) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const tips = site.cabin.tips.map((t) => tapWord(t, touch));
  if (!tips.length) return;
  let i = 0;
  el.textContent = tips[0];
  const next = () => {
    if (document.hidden || document.body.classList.contains('focused')) return;
    i = (i + 1) % tips.length;
    if (reducedMotion()) { el.textContent = tips[i]; return; }
    el.classList.add('swap');
    window.setTimeout(() => { el.textContent = tips[i]; el.classList.remove('swap'); }, 450);
  };
  window.setInterval(next, 6000);
}
