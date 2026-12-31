import { isTauri } from '@tauri-apps/api/core';
import { checkUpdate, installUpdate } from '$lib/services/tauri-bridge';
import type { UpdateInfo } from '$lib/types/database';

export type UpdateChannel = 'stable' | 'beta';
export type UpdateStatus = 'checking' | 'available' | 'upToDate' | 'downloading' | 'installed';

const KEY = 'nautilus.updateChannel';

function loadChannel(): UpdateChannel {
  try {
    return localStorage.getItem(KEY) === 'beta' ? 'beta' : 'stable';
  } catch {
    return 'stable';
  }
}

class Updates {
  channel = $state<UpdateChannel>(loadChannel());
  checking = $state(false);
  installing = $state(false);
  update = $state<UpdateInfo | null>(null);
  status = $state<UpdateStatus | null>(null);
  error = $state<unknown>(null);

  setChannel(channel: UpdateChannel) {
    if (channel === this.channel) return;
    this.channel = channel;
    this.update = null;
    this.status = null;
    this.error = null;
    try {
      localStorage.setItem(KEY, channel);
    } catch {
      /* se mantiene en memoria */
    }
  }

  async check(options: { silent?: boolean } = {}) {
    if (!isTauri() || this.checking || this.installing) return;
    this.checking = true;
    if (!options.silent) {
      this.error = null;
      this.status = 'checking';
    }
    try {
      const found = await checkUpdate(this.channel);
      this.update = found;
      if (!options.silent) {
        this.status = found ? 'available' : 'upToDate';
      }
    } catch (error) {
      if (!options.silent) {
        this.error = error;
        this.status = null;
      }
    } finally {
      this.checking = false;
    }
  }

  async install() {
    if (!isTauri() || this.installing || !this.update) return;
    this.installing = true;
    this.error = null;
    this.status = 'downloading';
    try {
      await installUpdate(this.channel);
      this.status = 'installed';
    } catch (error) {
      this.error = error;
      this.status = null;
      this.installing = false;
    }
  }
}

export const updates = new Updates();
