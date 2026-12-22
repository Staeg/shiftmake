/** One shared tooltip for everything with a data-tip. It is a popover, so it also shows above open dialogs. */
export function installTips(): void {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.popover = 'manual';
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);
  let owner: Element | null = null;

  const hide = () => {
    owner = null;
    if (tip.matches(':popover-open')) tip.hidePopover();
  };
  document.addEventListener('pointerover', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
    if (target === owner) return;
    hide();
    const text = target?.getAttribute('data-tip');
    if (!target || !text || e.buttons) return;
    owner = target;
    tip.textContent = text;
    tip.showPopover();
    const at = target.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const left = Math.max(6, Math.min(innerWidth - box.width - 6, at.left + at.width / 2 - box.width / 2));
    const top = at.top - box.height - 7;
    tip.style.left = `${left}px`;
    tip.style.top = `${top < 6 ? at.bottom + 7 : top}px`;
  });
  // The element under the pointer can move or vanish without a pointer event.
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') hide(); });
  document.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', hide);
  new MutationObserver(() => { if (owner && !owner.isConnected) hide(); }).observe(document.getElementById('app')!, { childList: true, subtree: true });
}
