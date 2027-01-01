<script lang="ts">
  import { open } from '@tauri-apps/plugin-dialog';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, sshHostUnknown, t, type SshHostInfo } from '$lib/i18n';
  import { saveProfile, testConnection } from '$lib/services/tauri-bridge';
  import { toasts } from '$lib/stores/toast.svelte';
  import type { ConnectionProfile, Engine, ProfileColor, SshAuth, SslMode } from '$lib/types/database';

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
    group: profile.group ?? '',
    color: (profile.color ?? '') as ProfileColor | '',
    order: profile.order ?? 0,
    timeoutSecs: profile.timeoutSecs ?? 60,
    tlsVerifyHostname: profile.engine === 'mongodb' ? true : profile.tlsVerifyHostname,
    ssh: profile.ssh
      ? {
          ...profile.ssh,
          auth:
            profile.ssh.auth ??
            ((profile.ssh.keyPath.trim() ? 'key' : 'password') as SshAuth)
        }
      : null
  });
  let sshSecret = $state('');
  let tlsKeyPassphrase = $state('');
  let password = $state('');
  let forget = $state(false);
  let busy = $state(false);
  let statusOk = $state(false);
  let failure = $state<unknown>(null);
  let pendingTrust = $state<SshHostInfo | null>(null);

  const sslOptions = $derived<{ value: SslMode; label: string }[]>([
    { value: 'disable', label: t('ssl.disable') },
    { value: 'prefer', label: t('ssl.prefer') },
    { value: 'require', label: t('ssl.require') },
    { value: 'verify-full', label: t('ssl.verifyFull') }
  ]);
  const sshAuth = $derived<SshAuth>(
    form.ssh?.auth ?? (form.ssh?.keyPath.trim() ? 'key' : 'password')
  );
  const sshAuthOptions = $derived<{ value: SshAuth; label: string }[]>([
    { value: 'password', label: t('connection.sshAuthPassword') },
    { value: 'key', label: t('connection.sshAuthKey') },
    { value: 'agent', label: t('connection.sshAuthAgent') }
  ]);
  const colorOptions = $derived<{ value: ProfileColor | ''; label: string }[]>([
    { value: '', label: t('connection.colorNone') },
    { value: 'red', label: t('connection.color.red') },
    { value: 'amber', label: t('connection.color.amber') },
    { value: 'green', label: t('connection.color.green') },
    { value: 'blue', label: t('connection.color.blue') },
    { value: 'purple', label: t('connection.color.purple') },
    { value: 'slate', label: t('connection.color.slate') }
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
  const showTls = $derived(form.engine !== 'sqlite' && form.sslMode !== 'disable');
  const hostnameApplicable = $derived(form.sslMode === 'verify-full' && form.engine !== 'mongodb');
  const tlsPairIncomplete = $derived(
    showTls && !!form.tlsClientCertPath.trim() !== !!form.tlsClientKeyPath.trim()
  );

  function clearTls() {
    form.tlsCaPath = '';
    form.tlsClientCertPath = '';
    form.tlsClientKeyPath = '';
    form.tlsVerifyHostname = true;
    tlsKeyPassphrase = '';
  }

  function setEngine(value: Engine) {
    const { port, user, database } = engineDefaults.find((e) => e.value === value)!;
    Object.assign(form, { engine: value, port, user, database });
    form.sslMode = value === 'postgresql' || value === 'mariadb' ? 'prefer' : 'disable';
    clearTls();
    if (value === 'sqlite') form.ssh = null;
  }

  function setSslMode(value: SslMode) {
    form.sslMode = value;
    if (value !== 'verify-full' || form.engine === 'mongodb') form.tlsVerifyHostname = true;
  }

  async function pick() {
    const path = await open({ filters: [{ name: t('connection.sqliteFilter'), extensions: ['sqlite', 'sqlite3', 'db'] }] });
    if (typeof path === 'string') form.database = path;
  }

  async function pickTls(field: 'ca' | 'cert' | 'key') {
    const path = await open({
      title: t(`connection.tlsPick.${field}`),
      filters: [{ name: t('connection.tlsFilter'), extensions: ['pem', 'crt', 'cer', 'key'] }]
    });
    if (typeof path !== 'string') return;
    if (field === 'ca') form.tlsCaPath = path;
    else if (field === 'cert') form.tlsClientCertPath = path;
    else form.tlsClientKeyPath = path;
    statusOk = false;
    failure = null;
  }

  function toggleSsh(on: boolean) {
    form.ssh = on
      ? { host: '', port: 22, user: '', keyPath: '~/.ssh/id_ed25519', auth: 'key' }
      : null;
    resetSshResult();
  }

  function resetSshResult() {
    pendingTrust = null;
    statusOk = false;
    failure = null;
  }

  function setSshAuth(value: SshAuth) {
    if (!form.ssh) return;
    form.ssh.auth = value;
    if (value === 'agent') sshSecret = '';
    resetSshResult();
  }

  function payload(): ConnectionProfile {
    const snapshot = $state.snapshot(form) as ConnectionProfile;
    const order = Number(snapshot.order);
    snapshot.order = Number.isFinite(order) ? Math.max(0, Math.trunc(order)) : 0;
    const timeoutSecs = Number(snapshot.timeoutSecs);
    snapshot.timeoutSecs = Number.isFinite(timeoutSecs) ? Math.trunc(timeoutSecs) : 60;
    snapshot.group = snapshot.group?.trim() ?? '';
    return snapshot;
  }

  const secret = () => (forget ? '' : password || null);
  const tlsSecret = () => (showTls ? tlsKeyPassphrase || null : null);
  // Con ssh-agent se envía vacío para no conservar un secreto guardado de otro modo.
  const sshSecretValue = () => {
    if (!form.ssh) return null;
    if (sshAuth === 'agent') return '';
    return sshSecret || null;
  };

  async function run(action: () => Promise<void>) {
    busy = true;
    statusOk = false;
    failure = null;
    pendingTrust = null;
    try {
      await action();
    } catch (error) {
      pendingTrust = sshHostUnknown(error);
      if (!pendingTrust) failure = error;
    } finally {
      busy = false;
    }
  }

  const test = () => run(async () => {
    await testConnection(payload(), secret(), sshSecretValue(), tlsSecret());
    statusOk = true;
  });

  function trustAndTest() {
    const trust = pendingTrust;
    if (!trust) return;
    run(async () => {
      await testConnection(
        payload(),
        secret(),
        sshSecretValue(),
        tlsSecret(),
        trust.fingerprint
      );
      statusOk = true;
    });
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    run(async () => {
      await saveProfile(payload(), secret(), sshSecretValue(), tlsSecret());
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
    <div class="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
      <label class="grid gap-1">{t('connection.group')}
        <input class="field" bind:value={form.group} maxlength={80} placeholder={t('connection.groupPlaceholder')} />
      </label>
      <label class="grid gap-1">{t('connection.order')}
        <input class="field" type="number" min="0" step="1" bind:value={form.order} />
      </label>
    </div>
    <label class="grid gap-1">{t('connection.timeout')}
      <input class="field" type="number" min="1" max="600" step="1" bind:value={form.timeoutSecs} required />
    </label>
    <p class="text-xs text-muted">{t('connection.timeoutHint')}</p>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span>{t('connection.color')}</span>
      <Select label={t('connection.color')} value={form.color} options={colorOptions}
        onchange={(value) => (form.color = value)} />
    </div>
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
      <Select label={t('connection.encryption')} value={form.sslMode} options={sslOptions.filter((o) => sql || o.value !== 'prefer')} onchange={setSslMode} />
    </div>
    {#if showTls}
      <fieldset class="grid gap-2 rounded-xl border border-control p-3">
        <legend class="px-1 text-sm font-medium">{t('connection.tlsSection')}</legend>
        <p class="text-muted">{t('connection.tlsHint')}</p>
        <div class="grid gap-1">
          <label for="tls-ca-path">{t('connection.tlsCa')}</label>
          <div class="flex gap-2">
            <input id="tls-ca-path" class="field min-w-0 flex-1" bind:value={form.tlsCaPath} placeholder={t('connection.tlsPathPlaceholder')} />
            <button type="button" class="btn" onclick={() => pickTls('ca')} aria-label={t('connection.tlsPick.ca')}>{t('connection.pick')}</button>
          </div>
        </div>
        <div class="grid gap-1">
          <label for="tls-client-cert-path">{t('connection.tlsCert')}</label>
          <div class="flex gap-2">
            <input id="tls-client-cert-path" class="field min-w-0 flex-1" bind:value={form.tlsClientCertPath} placeholder={t('connection.tlsPathPlaceholder')} />
            <button type="button" class="btn" onclick={() => pickTls('cert')} aria-label={t('connection.tlsPick.cert')}>{t('connection.pick')}</button>
          </div>
        </div>
        <div class="grid gap-1">
          <label for="tls-client-key-path">{t('connection.tlsKey')}</label>
          <div class="flex gap-2">
            <input id="tls-client-key-path" class="field min-w-0 flex-1" bind:value={form.tlsClientKeyPath} placeholder={t('connection.tlsPathPlaceholder')} />
            <button type="button" class="btn" onclick={() => pickTls('key')} aria-label={t('connection.tlsPick.key')}>{t('connection.pick')}</button>
          </div>
        </div>
        {#if tlsPairIncomplete}
          <p class="break-words text-accent">{t('connection.tlsPairError')}</p>
        {/if}
        {#if form.tlsClientKeyPath.trim()}
          <label class="grid gap-1">{t('connection.tlsKeyPassphrase')}
            <input class="field" type="password" bind:value={tlsKeyPassphrase}
              placeholder={profile.id ? t('connection.unchanged') : ''} />
          </label>
          <p class="text-muted">{t('connection.tlsKeyPassphraseHint')}</p>
        {/if}
        <label class="check-row">
          <input type="checkbox" bind:checked={form.tlsVerifyHostname} disabled={!hostnameApplicable} />
          {t('connection.tlsVerifyHostname')}
        </label>
        {#if form.engine === 'mongodb' && form.sslMode === 'verify-full'}
          <p class="text-muted">{t('connection.tlsMongoHostHint')}</p>
        {:else}
          <p class="text-muted">{t('connection.tlsVerifyHint')}</p>
        {/if}
      </fieldset>
    {/if}
    <label class="check-row">
      <input type="checkbox" checked={form.ssh !== null} onchange={(e) => toggleSsh(e.currentTarget.checked)} />
      {t('connection.useSsh')}
    </label>
    {#if form.ssh}
      <div class="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
        <label class="grid gap-1">{t('connection.sshHost')}<input class="field" bind:value={form.ssh.host} required oninput={resetSshResult} /></label>
        <label class="grid gap-1">{t('connection.port')}<input class="field" type="number" min="1" max="65535" bind:value={form.ssh.port} required /></label>
      </div>
      <label class="grid gap-1">{t('connection.sshUser')}<input class="field" bind:value={form.ssh.user} required /></label>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('connection.sshAuth')}</span>
        <Select label={t('connection.sshAuth')} value={sshAuth} options={sshAuthOptions} onchange={setSshAuth} />
      </div>
      {#if sshAuth === 'key'}
        <label class="grid gap-1">{t('connection.keyPath')}<input class="field" bind:value={form.ssh.keyPath} required placeholder="~/.ssh/id_ed25519" /></label>
      {/if}
      {#if sshAuth === 'agent'}
        <p class="text-muted">{t('connection.sshAgentHint')}</p>
      {:else}
        <label class="grid gap-1">{sshAuth === 'key' ? t('connection.keyPassphrase') : t('connection.sshPassword')}
          <input class="field" type="password" bind:value={sshSecret} placeholder={profile.ssh ? t('connection.unchanged') : ''} />
        </label>
      {/if}
      <p class="text-muted">{t('connection.sshHint')}</p>
    {/if}
    {/if}
    {#if pendingTrust}
      <section aria-labelledby="ssh-trust-title" class="grid gap-2 rounded-xl border border-accent/60 bg-accent/10 p-3">
        <h3 id="ssh-trust-title" class="text-sm font-semibold">{t('connection.sshTrustTitle')}</h3>
        <p class="break-words text-muted">{t('connection.sshTrustBody', { host: pendingTrust.host, port: pendingTrust.port })}</p>
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm">
          <dt class="text-muted">{t('connection.sshTrustFingerprint')}</dt>
          <dd class="break-all font-mono select-text">{pendingTrust.fingerprint}</dd>
          {#if pendingTrust.algorithm}
            <dt class="text-muted">{t('connection.sshTrustAlgorithm')}</dt>
            <dd class="font-mono">{pendingTrust.algorithm}</dd>
          {/if}
        </dl>
        <p class="text-muted">{t('connection.sshTrustHint')}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn" disabled={busy} onclick={() => (pendingTrust = null)}>{t('connection.cancel')}</button>
          <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={trustAndTest}>{t('connection.sshTrustConfirm')}</button>
        </div>
      </section>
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
