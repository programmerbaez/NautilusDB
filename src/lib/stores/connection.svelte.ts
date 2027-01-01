import { toasts } from './toast.svelte';
import type { ConnectionProfile } from '$lib/types/database';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

const RETRY_DELAYS = [400, 900, 1800, 3200];
const MAX_ATTEMPTS = RETRY_DELAYS.length + 1;

class ConnectionStore {
  statuses = $state.raw<Record<string, ConnectionStatus>>({});
  private attempts: Record<string, number> = {};
  private tokens: Record<string, number> = {};
  private timers: Record<string, ReturnType<typeof setTimeout>> = {};
  private wake: Record<string, () => void> = {};
  private running: Record<string, Promise<boolean> | undefined> = {};
  private reconnectHandler: ((profile: ConnectionProfile) => Promise<void>) | null = null;

  setReconnectHandler(handler: ((profile: ConnectionProfile) => Promise<void>) | null) {
    this.reconnectHandler = handler;
  }

  status(id: string): ConnectionStatus {
    return this.statuses[id] ?? 'disconnected';
  }

  private setStatus(id: string, status: ConnectionStatus) {
    if (this.statuses[id] === status) return;
    this.statuses = { ...this.statuses, [id]: status };
  }

  private cancelPending(id: string) {
    this.tokens[id] = (this.tokens[id] ?? 0) + 1;
    const timer = this.timers[id];
    if (timer) clearTimeout(timer);
    delete this.timers[id];
    const wake = this.wake[id];
    delete this.wake[id];
    delete this.running[id];
    wake?.();
  }

  markConnecting(id: string) {
    this.cancelPending(id);
    this.attempts[id] = 0;
    this.setStatus(id, 'connecting');
  }

  markConnected(id: string) {
    this.cancelPending(id);
    this.attempts[id] = 0;
    this.setStatus(id, 'connected');
  }

  markDisconnected(id: string) {
    this.cancelPending(id);
    delete this.attempts[id];
    this.setStatus(id, 'disconnected');
  }

  markError(id: string) {
    this.cancelPending(id);
    delete this.attempts[id];
    this.setStatus(id, 'error');
  }

  clear(id: string) {
    this.cancelPending(id);
    delete this.attempts[id];
    if (!(id in this.statuses)) return;
    const next = { ...this.statuses };
    delete next[id];
    this.statuses = next;
  }

  /** Ante una caída de red, reintenta la conexión y reengancha objetos al recuperarla. */
  reportNetworkFailure(profile: ConnectionProfile) {
    const id = profile.id;
    if (this.running[id]) return;
    this.attempts[id] = 0;
    toasts.warning('toast.reconnecting', { name: profile.name });
    void this.reconnect(profile);
  }

  private sleep(id: string, delay: number) {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        delete this.timers[id];
        delete this.wake[id];
        resolve();
      }, delay);
      this.timers[id] = timer;
      this.wake[id] = () => {
        clearTimeout(timer);
        delete this.timers[id];
        delete this.wake[id];
        resolve();
      };
    });
  }

  private reconnect(profile: ConnectionProfile): Promise<boolean> {
    const id = profile.id;
    const existing = this.running[id];
    if (existing) return existing;
    const token = this.tokens[id] ?? 0;
    const task = (async () => {
      this.setStatus(id, 'reconnecting');
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        if ((this.tokens[id] ?? 0) !== token) return false;
        try {
          if (!this.reconnectHandler) throw new Error('Sin manejador de reconexión');
          await this.reconnectHandler(profile);
          if ((this.tokens[id] ?? 0) !== token) return false;
          this.attempts[id] = 0;
          this.setStatus(id, 'connected');
          toasts.success('toast.reconnected', { name: profile.name });
          return true;
        } catch {
          if ((this.tokens[id] ?? 0) !== token) return false;
          this.attempts[id] = attempt + 1;
          if (attempt + 1 >= MAX_ATTEMPTS) {
            this.setStatus(id, 'error');
            toasts.error('toast.reconnectFailed', { name: profile.name });
            return false;
          }
          const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
          await this.sleep(id, delay);
        }
      }
      return false;
    })();
    this.running[id] = task;
    void task.finally(() => {
      if (this.running[id] === task) delete this.running[id];
    });
    return task;
  }
}

export const connections = new ConnectionStore();
