/** Rotating tips under the look/lean hint: a gentle tour of what you can do in the seat. */
export function startTips(el: HTMLElement, reducedMotion: () => boolean) {
  const tap = window.matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
  const tips = [
    `${tap} the laptop to open the portfolio`,
    `${tap} the window for a closer look outside`,
    'Check the seat pocket: passport, boarding pass, notebook',
    `${tap} the seatback screen for the flight map`,
    'Change the view outside with the sky button',
    `${tap} the lamp overhead for the reading light`,
    `${tap} the earbud case to hear the cabin`,
    'The dimmer below the window tints the glass',
    `${tap} the tray or armrest to stow the tray table`,
    'All controls are under the ? button',
  ];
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
