// Pointer events let the same interaction work with a mouse, pen, or touch.
export function enableDrag(source, {label, target, onDrop, onStart, onEnd, onHover}) {
  source.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.pointerType !== 'mouse' && !event.target.closest('.drag-handle')) return;

    const {pointerId, clientX: startX, clientY: startY} = event;
    const listeners = new AbortController();
    const options = {signal:listeners.signal};
    let ghost;
    let destination;

    function update(pointer) {
      if (pointer.pointerId !== pointerId) return;
      if (!ghost) {
        if (Math.hypot(pointer.clientX - startX, pointer.clientY - startY) < 6) return;
        document.body.setPointerCapture(pointerId);
        source.classList.add('dragging');
        document.body.classList.add('drag-active');
        ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.textContent = label;
        document.body.append(ghost);
        onStart?.();
      }
      ghost.style.left = Math.min(pointer.clientX + 12, Math.max(0, window.innerWidth - ghost.offsetWidth - 4)) + 'px';
      ghost.style.top = Math.min(pointer.clientY + 12, window.innerHeight - ghost.offsetHeight - 4) + 'px';
      const hit = document.elementFromPoint(pointer.clientX, pointer.clientY);
      const next = hit?.closest(target);
      if (destination !== next) {
        destination?.classList.remove('drop-target');
        destination = next;
        destination?.classList.add('drop-target');
      }
      onHover?.(hit);
    }

    function finish(pointer) {
      if (pointer?.pointerId != null && pointer.pointerId !== pointerId) return;
      listeners.abort();
      if (!ghost) return;
      const drop = pointer?.type === 'pointerup' ? document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest(target) : null;
      if (document.body.hasPointerCapture(pointerId)) document.body.releasePointerCapture(pointerId);
      ghost.remove();
      source.classList.remove('dragging');
      destination?.classList.remove('drop-target');
      document.body.classList.remove('drag-active');
      onEnd?.();
      if (drop) onDrop(drop);
    }

    window.addEventListener('pointermove', update, options);
    window.addEventListener('pointerup', finish, options);
    window.addEventListener('pointercancel', finish, options);
    window.addEventListener('blur', finish, options);
    window.addEventListener('keydown', (key) => {
      if (key.key === 'Escape') finish();
    }, options);
  });
}
