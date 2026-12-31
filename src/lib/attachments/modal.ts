const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function visibleFocusable(node: HTMLElement): HTMLElement[] {
  return [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('hidden') && el.getClientRects().length > 0
  );
}

/** Abre un <dialog> modal, atrapa el foco y lo devuelve al cerrarse. */
export function modal(node: HTMLDialogElement) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const focusables = visibleFocusable(node);
    if (!focusables.length) {
      event.preventDefault();
      node.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = !!active && focusables.includes(active);
    if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!node.open) node.showModal();
  const target =
    node.querySelector<HTMLElement>('[data-dialog-title]') ??
    node.querySelector<HTMLElement>(FOCUSABLE) ??
    node;
  if (!target.matches('button, input, select, textarea, a[href], [tabindex]')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus();

  node.addEventListener('keydown', onKeydown);

  return () => {
    node.removeEventListener('keydown', onKeydown);
    if (node.open) node.close();
    if (previous?.isConnected) previous.focus();
  };
}
