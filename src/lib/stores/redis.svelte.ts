class RedisState {
  private databases = $state.raw<Record<string, number>>({});
  private revisions = $state.raw<Record<string, number>>({});

  database(id: string, initial = 0): number {
    return this.databases[id] ?? initial;
  }

  revision(id: string): number {
    return this.revisions[id] ?? 0;
  }

  ensure(id: string, initial = 0) {
    if (id in this.databases) return;
    this.databases = { ...this.databases, [id]: initial };
  }

  setDatabase(id: string, db: number) {
    this.databases = { ...this.databases, [id]: db };
    this.bump(id);
  }

  bump(id: string) {
    this.revisions = { ...this.revisions, [id]: this.revision(id) + 1 };
  }

  reset(id: string) {
    if (id in this.databases) {
      const databases = { ...this.databases };
      delete databases[id];
      this.databases = databases;
    }
    const revisions = { ...this.revisions };
    delete revisions[id];
    this.revisions = revisions;
  }
}

export const redisState = new RedisState();
