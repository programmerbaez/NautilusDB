import type { MessageKey } from '$lib/i18n/catalog';

export type ToastKind = 'success' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  key: MessageKey;
  params?: Record<string, string | number>;
}

class ToastStore {
  items = $state.raw<ToastItem[]>([]);
  private next = 1;
  private timers = new Map<number, ReturnType<typeof setTimeout>>();

  show(kind: ToastKind, key: MessageKey, params?: Record<string, string | number>) {
    const id = this.next++;
    this.items = [...this.items, { id, kind, key, params }];
    const timer = setTimeout(() => this.dismiss(id), kind === 'error' ? 7000 : 4500);
    this.timers.set(id, timer);
    return id;
  }

  success(key: MessageKey, params?: Record<string, string | number>) {
    return this.show('success', key, params);
  }

  error(key: MessageKey, params?: Record<string, string | number>) {
    return this.show('error', key, params);
  }

  dismiss(id: number) {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
    this.items = this.items.filter((item) => item.id !== id);
  }
}

export const toasts = new ToastStore();
