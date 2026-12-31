<script lang="ts">
  import { open } from '@tauri-apps/plugin-dialog';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import { saveProfile, testConnection } from '$lib/services/tauri-bridge';
  import { toasts } from '$lib/stores/toast.svelte';
  import type { ConnectionProfile, Engine, SslMode } from '$lib/types/database';

  interface Props {
    profile: ConnectionProfile;
    onsaved: () => void;
    onclose: () => void;
  }
  let { profile, onsaved, onclose }: Props = $props();

  // svelte-ignore state_referenced_locally
  let form = $state({
    ...profile,
    readOnly: profile.readOnly ?? false,
    ssh: profile.ssh ? { ...profile.ssh } : null
  });
  let sshSecret = $state('');
  let password = $state('');
  let forget = $state(false);
  let busy = $state(false);
  let statusOk = $state(false);
  let failure = $state<unknown>(null);

  const sslOptions = $derived<{ value: SslMode; label: string }[]>([
    { value: 'disable', label: t('ssl.disable') },
    { value: 'prefer', label: t('ssl.prefer') },
    { value: 'require', label: t('ssl.require') },
    { value: 'verify-full', label: t('ssl.verifyFull') }
  ]);

  const engineDefaults: { value: Engine; port: number; user: string; database: string }[] = [
    { value: 'postgresql', port: 5432, user: 'postgres', database: 'postgres' },
    { value: 'mariadb', port: 3306, user: 'root', database: '' },
    { value: 'mongodb', port: 27017, user: '', database: '' },
    { value: 'sqlite', port: 0, user: '', database: '' },
    { value: 'redis', port: 6379, user: '', database: '0' }
  ];
  const engines = $derived(engineDefaults.map((engine) => ({
    ...engine,
    label: t(`engine.${engine.value}`)
  })));
  const sql = $derived(form.engine === 'postgresql' || form.engine === 'mariadb');

  function setEngine(value: Engine) {
    const { port, user, database } = engineDefaults.find((e) => e.value === value)!;
    Object.assign(form, { engine: value, port, user, database });
    form.sslMode = value === 'postgresql' || value === 'mariadb' ? 'prefer' : 'disable';
    if (value === 'sqlite') form.ssh = null;
  }

  async function pick() {
    const path = await open({ filters: [{ name: t('connection.sqliteFilter'), extensions: ['sqlite', 'sqlite3', 'db'] }] });
    if (path) form.database = path;
  }

  const toggleSsh = (on: boolean) =>
    (form.ssh = on ? { host: '', port: 22, user: '', keyPath: '~/.ssh/id_ed25519' } : null);

  const secret = () => (forget ? '' : password || null);

  async function run(action: () => Promise<void>) {
    busy = true;
    statusOk = false;
    failure = null;
    try {
      await action();
    } catch (error) {
      failure = error;
    } finally {
      busy = false;
    }
  }

  const test = () => run(async () => {
    await testConnection($state.snapshot(form), secret(), sshSecret || null);
    statusOk = true;
  });

  function save(event: SubmitEvent) {
    event.preventDefault();
    run(async () => {
      await saveProfile($state.snapshot(form), secret(), sshSecret || null);
      toasts.success('toast.connectionSaved');
      onsaved();
    });
  }
</script>

<dialog aria-labelledby="connection-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[420px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <form onsubmit={save} class="grid gap-3" autocomplete="off" autocapitalize="off" spellcheck="false">
    <h2 id="connection-title" data-dialog-title tabindex="-1" class="text-base font-semibold">
      {profile.id ? t('connection.editTitle') : t('connection.newTitle')}
    </h2>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span>{t('connection.engine')}</span>
      <Select label={t('connection.engine')} value={form.engine} options={engines} onchange={setEngine} />
    </div>
    <label class="grid gap-1">{t('connection.name')}<input class="field" bind:value={form.name} required /></label>
    {#if form.engine === 'sqlite'}
      <label class="grid gap-1">{t('connection.file')}<input class="field" bind:value={form.database} required /></label>
      <button type="button" class="btn" onclick={pick}>{t('connection.pickFile')}</button>
    {:else}
    <div class="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
      <label class="grid gap-1">{t('connection.host')}<input class="field" bind:value={form.host} required /></label>
      <label class="grid gap-1">{t('connection.port')}<input class="field" type="number" min="1" max="65535" bind:value={form.port} required /></label>
    </div>
    <label class="grid gap-1">{form.engine === 'redis' ? t('connection.redisDb') : t('connection.database')}<input class="field" bind:value={form.database} /></label>
    <label class="grid gap-1">{t('connection.user')}<input class="field" bind:value={form.user} required={sql} /></label>
    <label class="grid gap-1">{t('connection.password')}
      <input class="field" type="password" bind:value={password} disabled={forget}
        placeholder={profile.id ? t('connection.unchanged') : ''} />
    </label>
    {#if profile.id}
      <label class="check-row"><input type="checkbox" bind:checked={forget} /> {t('connection.forgetPassword')}</label>
    {/if}
    <label class="check-row"><input type="checkbox" bind:checked={form.readOnly} /> {t('connection.readOnly')}</label>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span>{t('connection.encryption')}</span>
      <Select label={t('connection.encryption')} value={form.sslMode} options={sslOptions.filter((o) => sql || o.value !== 'prefer')} onchange={(v) => (form.sslMode = v)} />
    </div>
    <label class="check-row">
      <input type="checkbox" checked={form.ssh !== null} onchange={(e) => toggleSsh(e.currentTarget.checked)} />
      {t('connection.useSsh')}
    </label>
    {#if form.ssh}
      <div class="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
        <label class="grid gap-1">{t('connection.sshHost')}<input class="field" bind:value={form.ssh.host} required /></label>
        <label class="grid gap-1">{t('connection.port')}<input class="field" type="number" min="1" max="65535" bind:value={form.ssh.port} required /></label>
      </div>
      <label class="grid gap-1">{t('connection.sshUser')}<input class="field" bind:value={form.ssh.user} required /></label>
      <label class="grid gap-1">{t('connection.keyPath')}<input class="field" bind:value={form.ssh.keyPath} /></label>
      <label class="grid gap-1">{form.ssh.keyPath ? t('connection.keyPassphrase') : t('connection.sshPassword')}
        <input class="field" type="password" bind:value={sshSecret} placeholder={profile.ssh ? t('connection.unchanged') : ''} />
      </label>
      <p class="text-muted">{t('connection.sshHint')}</p>
    {/if}
    {/if}
    <p role={failure ? 'alert' : 'status'} class="min-h-5 break-words text-muted select-text {failure ? 'text-accent' : ''}">
      {#if busy}<Spinner /> {t('connection.testing')}{:else if statusOk}{t('connection.testOk')}{:else if failure}{errorMessage(failure)}{/if}
    </p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn mr-auto" disabled={busy} onclick={test}>{t('connection.test')}</button>
      <button type="button" class="btn" onclick={onclose}>{t('connection.cancel')}</button>
      <button type="submit" class="btn bg-accent text-bg" disabled={busy}>{t('connection.save')}</button>
    </div>
  </form>
</dialog>
