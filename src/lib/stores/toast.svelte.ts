import type { MessageKey } from '$lib/i18n/catalog';

export type ToastKind = 'success' | 'warning' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  key?: MessageKey;
  message?: string;
  params?: Record<string, string | number>;
}

interface ToastContent {
  key?: MessageKey;
  message?: string;
  params?: Record<string, string | number>;
}

class ToastStore {
  items = $state.raw<ToastItem[]>([]);
  private next = 1;
  private timers = new Map<number, ReturnType<typeof setTimeout>>();

  private push(kind: ToastKind, content: ToastContent) {
    const id = this.next++;
    this.items = [...this.items, { id, kind, ...content }];
    const timer = setTimeout(() => this.dismiss(id), kind === 'success' ? 4500 : 7000);
    this.timers.set(id, timer);
    return id;
  }

  show(kind: ToastKind, key: MessageKey, params?: Record<string, string | number>) {
    return this.push(kind, { key, params });
  }

  success(key: MessageKey, params?: Record<string, string | number>) {
    return this.show('success', key, params);
  }

  warning(key: MessageKey, params?: Record<string, string | number>) {
    return this.show('warning', key, params);
  }

  error(key: MessageKey, params?: Record<string, string | number>) {
    return this.show('error', key, params);
  }

  showText(kind: ToastKind, message: string) {
    return this.push(kind, { message });
  }

  warningText(message: string) {
    return this.showText('warning', message);
  }

  errorText(message: string) {
    return this.showText('error', message);
  }

  dismiss(id: number) {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
    this.items = this.items.filter((item) => item.id !== id);
  }

  dismissKind(kind: ToastKind) {
    const removed = this.items.filter((item) => item.kind === kind);
    for (const item of removed) {
      const timer = this.timers.get(item.id);
      if (timer) clearTimeout(timer);
      this.timers.delete(item.id);
    }
    this.items = this.items.filter((item) => item.kind !== kind);
  }
}

export const toasts = new ToastStore();
