import { isTauri } from '@tauri-apps/api/core';
import { checkUpdate, errorMessage, installUpdate } from '$lib/services/tauri-bridge';
import type { UpdateInfo } from '$lib/types/database';

export type UpdateChannel = 'stable' | 'beta';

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
  status = $state('');
  error = $state('');

  setChannel(channel: UpdateChannel) {
    if (channel === this.channel) return;
    this.channel = channel;
    this.update = null;
    this.status = '';
    this.error = '';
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
      this.error = '';
      this.status = 'Buscando actualizaciones…';
    }
    try {
      const found = await checkUpdate(this.channel);
      this.update = found;
      if (!options.silent) {
        this.status = found
          ? `Actualización v${found.version} disponible.`
          : 'Ya tienes la última versión de este canal.';
      }
    } catch (error) {
      if (!options.silent) {
        this.error = errorMessage(error);
        this.status = '';
      }
    } finally {
      this.checking = false;
    }
  }

  async install() {
    if (!isTauri() || this.installing || !this.update) return;
    this.installing = true;
    this.error = '';
    this.status = 'Descargando e instalando la actualización…';
    try {
      await installUpdate(this.channel);
      this.status = 'Actualización instalada. Reiniciando…';
    } catch (error) {
      this.error = errorMessage(error);
      this.status = '';
      this.installing = false;
    }
  }
}

export const updates = new Updates();
