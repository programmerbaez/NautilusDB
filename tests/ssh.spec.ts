import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp } from './helpers';

type ProfileCall = {
  command: string;
  sshSecret: string | null;
  trustedFingerprint: string | null;
  profile: Record<string, any>;
};

type ConnectCall = { id: string; trustedFingerprint: string | null };

const FINGERPRINT = 'SHA256:MockFingerprintAbCdEf0123456789NautilusDB';

async function profileCalls(page: Page): Promise<ProfileCall[]> {
  return page.evaluate(() => structuredClone((globalThis as any).__profileCalls ?? []));
}

async function connectCalls(page: Page): Promise<ConnectCall[]> {
  return page.evaluate(() => structuredClone((globalThis as any).__connectCalls ?? []));
}

async function openSshForm(page: Page, name: string, host: string) {
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await dialog.getByLabel('Nombre').fill(name);
  await dialog.getByRole('checkbox', { name: 'Usar túnel SSH' }).check();
  await dialog.getByLabel('Servidor SSH').fill(host);
  await dialog.getByLabel('Usuario SSH').fill('deploy');
  return dialog;
}

async function chooseSshAuth(page: Page, dialog: ReturnType<Page['getByRole']>, option: string) {
  await dialog.getByRole('button', { name: /^Autenticación SSH:/ }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('SSH: contraseña, clave privada y ssh-agent se envían al probar y guardar', async ({ page }) => {
  await openApp(page, {});
  const dialog = await openSshForm(page, 'SSH Agente', 'bastion.example');

  await expect(dialog.getByRole('button', { name: /^Autenticación SSH:/ })).toContainText('Clave privada');
  const keyPath = dialog.getByLabel('Ruta de la clave privada');
  await expect(keyPath).toHaveValue('~/.ssh/id_ed25519');
  await expect(dialog.getByLabel('Passphrase de la clave')).toBeVisible();

  await keyPath.fill('/home/deploy/.ssh/id_ed25519');
  await dialog.getByLabel('Passphrase de la clave').fill('frase-clave');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  let call = (await profileCalls(page)).at(-1)!;
  expect(call.command).toBe('test_connection');
  expect(call.sshSecret).toBe('frase-clave');
  expect(call.profile.ssh.auth).toBe('key');
  expect(call.profile.ssh.keyPath).toBe('/home/deploy/.ssh/id_ed25519');

  await chooseSshAuth(page, dialog, 'Contraseña');
  await expect(dialog.getByRole('button', { name: /^Autenticación SSH:/ })).toContainText('Contraseña');
  await expect(keyPath).toHaveCount(0);
  const sshPassword = dialog.getByLabel('Contraseña SSH');
  await expect(sshPassword).toBeVisible();
  await sshPassword.fill('clave-ssh');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  call = (await profileCalls(page)).at(-1)!;
  expect(call.sshSecret).toBe('clave-ssh');
  expect(call.profile.ssh.auth).toBe('password');

  await chooseSshAuth(page, dialog, 'Agente SSH');
  await expect(dialog.getByRole('button', { name: /^Autenticación SSH:/ })).toContainText('Agente SSH');
  await expect(dialog.getByLabel('Contraseña SSH')).toHaveCount(0);
  await expect(dialog.getByLabel('Passphrase de la clave')).toHaveCount(0);
  await expect(dialog.getByText('Usa el agente SSH del sistema')).toBeVisible();
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  call = (await profileCalls(page)).at(-1)!;
  expect(call.command).toBe('test_connection');
  expect(call.sshSecret).toBe('');
  expect(call.profile.ssh.auth).toBe('agent');
  await expectAccessible(page, 'diálogo con autenticación SSH por agente');

  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  const saved = (await profileCalls(page)).at(-1)!;
  expect(saved.command).toBe('save_profile');
  expect(saved.profile.ssh.auth).toBe('agent');
  expect(saved.sshSecret).toBe('');
});

test('SSH: host desconocido muestra la huella SHA256 y solo confía tras confirmar', async ({ page }) => {
  await openApp(page, {});
  const dialog = await openSshForm(page, 'SSH Desconocido', 'unknown.example');

  await dialog.getByRole('button', { name: 'Probar' }).click();
  const trust = dialog.getByRole('region', { name: 'Huella del servidor SSH desconocido' });
  await expect(trust).toBeVisible();
  await expect(trust).toContainText('unknown.example:22');
  await expect(trust).toContainText(FINGERPRINT);
  await expect(trust).toContainText('ssh-ed25519');
  await expect(trust).toContainText('~/.ssh/known_hosts');
  expect((await profileCalls(page)).at(-1)!.trustedFingerprint).toBeNull();
  await expectAccessible(page, 'diálogo con confirmación de huella SSH');

  await trust.getByRole('button', { name: 'Cancelar' }).click();
  await expect(trust).toHaveCount(0);
  expect((await profileCalls(page)).filter((call) => call.trustedFingerprint !== null)).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(trust).toBeVisible();
  await trust.getByRole('button', { name: 'Confiar y probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  await expect(trust).toHaveCount(0);
  const confirmed = (await profileCalls(page)).at(-1)!;
  expect(confirmed.command).toBe('test_connection');
  expect(confirmed.trustedFingerprint).toBe(FINGERPRINT);
});

test('SSH: al conectar desde el explorador pide confirmación modal y registra la huella', async ({ page }) => {
  await openApp(page, {});
  const dialog = await openSshForm(page, 'SSH Nuevo', 'unknown.example');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  const connectButton = page.getByRole('button', { name: 'Conectar a SSH Nuevo' });
  await expect(connectButton).toBeVisible();

  await connectButton.click();
  const trust = page.getByRole('dialog', { name: 'Confiar en el servidor SSH' });
  await expect(trust).toBeVisible();
  await expect(trust).toContainText('SSH Nuevo');
  await expect(trust).toContainText('unknown.example:22');
  await expect(trust).toContainText(FINGERPRINT);
  await expect(connectButton).not.toHaveAttribute('aria-current', 'true');
  expect((await connectCalls(page)).at(-1)!.trustedFingerprint).toBeNull();
  await expectAccessible(page, 'diálogo modal de confianza SSH');

  await trust.getByRole('button', { name: 'Cancelar' }).click();
  await expect(trust).toHaveCount(0);
  await expect(connectButton).not.toHaveAttribute('aria-current', 'true');

  await connectButton.click();
  await expect(trust).toBeVisible();
  await trust.getByRole('button', { name: 'Confiar y conectar' }).click();
  await expect(trust).toHaveCount(0);
  await expect(connectButton).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Host SSH registrado en known_hosts.' })).toBeVisible();
  const confirmed = (await connectCalls(page)).at(-1)!;
  expect(confirmed.id).toBe('new-3');
  expect(confirmed.trustedFingerprint).toBe(FINGERPRINT);
  await expect(page.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
});

test('SSH: una clave de host cambiada se rechaza con un error claro', async ({ page }) => {
  await openApp(page, {});
  const dialog = await openSshForm(page, 'SSH Cambiado', 'changed.example');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Conectar a SSH Cambiado' }).click();
  await expect(page.getByRole('dialog', { name: 'Confiar en el servidor SSH' })).toHaveCount(0);
  const alert = page.getByRole('alert').filter({ hasText: 'Clave del servidor SSH cambiada' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('ssh-host-changed');
  await expect(alert).toContainText('no coincide con known_hosts');
});

test('SSH: textos de autenticación y confianza se traducen al inglés', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByRole('button', { name: /^Idioma:/ }).click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'New connection' }).click();
  const dialog = page.getByRole('dialog', { name: 'New connection' });
  await dialog.getByLabel('Name').fill('SSH English');
  await dialog.getByRole('checkbox', { name: 'Use SSH tunnel' }).check();
  await dialog.getByLabel('SSH server').fill('unknown.example');
  await dialog.getByLabel('SSH user').fill('deploy');
  await dialog.getByRole('button', { name: /^SSH authentication:/ }).click();
  await page.getByRole('option', { name: 'SSH agent', exact: true }).click();
  await expect(dialog.getByText('Uses the system SSH agent')).toBeVisible();

  await dialog.getByRole('button', { name: 'Test' }).click();
  await expect(dialog.getByRole('heading', { name: 'Unknown SSH server fingerprint' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Trust and test' }).click();
  await expect(dialog.getByRole('status')).toContainText('Connection successful.');
});
