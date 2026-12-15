/**
 * Behaviour shared by the menus that cover part of the screen (native modal <dialog>s):
 * - tapping outside the panel (on the backdrop) closes it, like the back button;
 * - with `grab`, a handle at the top lets the panel be dragged down to close it.
 * Escape and the phone's back gesture already close a modal dialog.
 */
export type SheetOptions = { grab?: boolean };

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function sheet(dialog: HTMLDialogElement, opts: SheetOptions = {}) {
  // The backdrop belongs to the dialog element itself: a click on it lands outside the panel's box.
  // (Clicks on the panel's own padding also target the dialog, so the box decides.)
  const onClick = (e: MouseEvent) => {
    if (e.target !== dialog || !dialog.open) return;
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dialog.close();
  };
  dialog.addEventListener('click', onClick);

  let grab: HTMLDivElement | null = null;
  let startY = 0;
  let lastY = 0;
  let lastT = 0;
  let speed = 0; // px/ms, downwards
  let dragging = false;

  const reset = () => {
    dialog.style.transition = '';
    dialog.style.transform = '';
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true;
    startY = lastY = e.clientY;
    lastT = e.timeStamp;
    speed = 0;
    dialog.style.transition = 'none';
    grab!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dt = Math.max(1, e.timeStamp - lastT);
    speed = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    dialog.style.transform = `translateY(${Math.max(0, e.clientY - startY)}px)`;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    const dy = Math.max(0, lastY - startY);
    const h = dialog.getBoundingClientRect().height;
    // Far enough, or flicked down: it goes; otherwise it springs back.
    if (dy > Math.min(120, h * 0.3) || (dy > 24 && speed > 0.5)) {
      if (reducedMotion()) {
        dialog.close();
        return;
      }
      dialog.style.transition = 'transform 160ms ease-in';
      dialog.style.transform = `translateY(${h + 40}px)`;
      setTimeout(() => dialog.close(), 160);
    } else {
      dialog.style.transition = reducedMotion() ? 'none' : 'transform 160ms ease-out';
      dialog.style.transform = '';
    }
  };
  // Every way of closing it leaves it in place for the next time it opens.
  dialog.addEventListener('close', reset);

  if (opts.grab) {
    grab = document.createElement('div');
    grab.className = 'sheet-grab';
    grab.setAttribute('aria-hidden', 'true');
    grab.append(document.createElement('span'));
    dialog.prepend(grab);
    grab.addEventListener('pointerdown', onDown);
    grab.addEventListener('pointermove', onMove);
    grab.addEventListener('pointerup', onUp);
    grab.addEventListener('pointercancel', onUp);
  }

  return {
    destroy() {
      dialog.removeEventListener('click', onClick);
      dialog.removeEventListener('close', reset);
      grab?.remove();
    },
  };
}
