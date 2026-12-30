export interface HistoryEntry {
  profileId: string;
  query: string;
  at: number;
}

const SIZES = [12, 13, 15];
/** No se guardan consultas que parezcan contener credenciales. */
const SECRET = /password|identified\s+by|^\s*(auth|hello|config\s+set)\b/i;

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* se mantiene en memoria */ }
}

class Workbench {
  history = $state.raw<HistoryEntry[]>(read('nautilus.history', []));
  fontSize = $state(read('nautilus.font', 13));
  /** Porcentaje de alto del editor. */
  split = $state(read('nautilus.split', 35));

  record(profileId: string, query: string) {
    if (SECRET.test(query)) return;
    const rest = this.history.filter((h) => h.profileId !== profileId || h.query !== query);
    this.history = [{ profileId, query, at: Date.now() }, ...rest].slice(0, 200);
    write('nautilus.history', this.history);
  }

  clear(profileId: string) {
    this.history = this.history.filter((h) => h.profileId !== profileId);
    write('nautilus.history', this.history);
  }

  cycleFont() {
    this.fontSize = SIZES[(SIZES.indexOf(this.fontSize) + 1) % SIZES.length];
    write('nautilus.font', this.fontSize);
  }

  resize(percent: number) {
    this.split = Math.min(75, Math.max(15, percent));
    write('nautilus.split', this.split);
  }
}

export const workbench = new Workbench();
