import { isTauri } from '@tauri-apps/api/core';
import { checkUpdate, installUpdate } from '$lib/services/tauri-bridge';
import type { UpdateInfo } from '$lib/types/database';
import { loadSettings, writeSetting, type UpdateChannel } from './settings';

export type { UpdateChannel } from './settings';
export type UpdateStatus = 'checking' | 'available' | 'upToDate' | 'downloading' | 'installed';

class Updates {
  channel = $state<UpdateChannel>(loadSettings().updateChannel);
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
    writeSetting(localStorage, 'updateChannel', channel);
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
