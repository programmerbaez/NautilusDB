import { expect, test } from '@playwright/test';
import { expectAccessible, openApp } from './helpers';

type ProfileCall = {
  command: string;
  id: string | null;
  tlsKeyPassphrase: string | null;
  profile: Record<string, any>;
};

async function calls(page: import('@playwright/test').Page): Promise<ProfileCall[]> {
  return page.evaluate(() => structuredClone((globalThis as any).__profileCalls ?? []));
}

test('CA personalizada, mTLS y passphrase se envían al probar y guardar', async ({ page }) => {
  await openApp(page, {
    mock: {
      openPaths: {
        'archivo de CA': '/tmp/ca.pem',
        'certificado de cliente': '/tmp/client.crt',
        'clave privada': '/tmp/client-encrypted.key'
      }
    }
  });
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await dialog.getByLabel('Nombre').fill('TLS mTLS');

  await dialog.getByRole('button', { name: /archivo de CA/ }).click();
  await expect(dialog.getByLabel('CA personalizada (opcional)')).toHaveValue('/tmp/ca.pem');
  await dialog.getByRole('button', { name: /certificado de cliente/ }).click();
  await expect(dialog.getByLabel('Certificado de cliente (opcional)')).toHaveValue('/tmp/client.crt');
  await dialog.getByRole('button', { name: /clave privada/ }).click();
  await expect(dialog.getByLabel('Clave privada de cliente (opcional)')).toHaveValue(
    '/tmp/client-encrypted.key'
  );

  const passphrase = dialog.getByLabel('Passphrase de la clave de cliente');
  await expect(passphrase).toBeVisible();
  await expect(passphrase).toHaveAttribute('placeholder', '');
  await passphrase.fill('nautilus-tls-test');

  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  const tested = (await calls(page)).at(-1)!;
  expect(tested.command).toBe('test_connection');
  expect(tested.tlsKeyPassphrase).toBe('nautilus-tls-test');
  expect(tested.profile.tlsCaPath).toBe('/tmp/ca.pem');
  expect(tested.profile.tlsClientCertPath).toBe('/tmp/client.crt');
  expect(tested.profile.tlsClientKeyPath).toBe('/tmp/client-encrypted.key');
  expect(tested.profile.tlsVerifyHostname).toBe(true);

  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  const saved = (await calls(page)).at(-1)!;
  expect(saved.command).toBe('save_profile');
  expect(saved.tlsKeyPassphrase).toBe('nautilus-tls-test');
  expect(saved.profile.tlsCaPath).toBe('/tmp/ca.pem');
});

test('rutas inexistentes y certificado sin clave muestran errores TLS comprensibles', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });

  await dialog.getByLabel('Certificado de cliente (opcional)').fill('/tmp/client.crt');
  await expect(dialog.getByText('Selecciona el certificado de cliente y la clave privada de cliente juntos.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Selecciona el certificado de cliente y la clave privada de cliente juntos.'
  );
  await expect(dialog.getByRole('alert')).toContainText('[invalid]');

  await dialog.getByLabel('Clave privada de cliente (opcional)').fill('/tmp/client.key');
  await dialog.getByLabel('CA personalizada (opcional)').fill('/tmp/no-existe-ca.pem');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'No existe o no se puede leer el archivo de CA: /tmp/no-existe-ca.pem'
  );

  await dialog.getByLabel('CA personalizada (opcional)').fill('/tmp/ca.pem');
  await dialog.getByLabel('Clave privada de cliente (opcional)').fill('/tmp/legacy.key');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'No se pudo leer la clave privada cifrada; usa el formato PKCS#8 (ENCRYPTED PRIVATE KEY).'
  );
  await expectAccessible(page, 'diálogo TLS con error de ruta');
});

test('clave cifrada exige passphrase correcta antes de conectar', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await dialog.getByLabel('CA personalizada (opcional)').fill('/tmp/ca.pem');
  await dialog.getByLabel('Certificado de cliente (opcional)').fill('/tmp/client.crt');
  await dialog.getByLabel('Clave privada de cliente (opcional)').fill('/tmp/client-encrypted.key');
  const passphrase = dialog.getByLabel('Passphrase de la clave de cliente');

  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'La clave privada está cifrada; escribe la passphrase de la clave de cliente.'
  );

  await passphrase.fill('incorrecta');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'No se pudo descifrar la clave privada; revisa la passphrase de la clave de cliente.'
  );

  await passphrase.fill('nautilus-tls-test');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
});

test('MongoDB bloquea desactivar solo la verificación del nombre del host', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await dialog.getByRole('button', { name: /^Motor:/ }).click();
  await page.getByRole('option', { name: 'MongoDB', exact: true }).click();

  await expect(dialog.getByText('TLS / mTLS')).toHaveCount(0);
  await dialog.getByRole('button', { name: /^Cifrado:/ }).click();
  await page.getByRole('option', { name: 'Verificar certificado', exact: true }).click();
  await expect(dialog.getByText('TLS / mTLS')).toBeVisible();

  const hostname = dialog.getByRole('checkbox', { name: 'Verificar el host del certificado' });
  await expect(hostname).toBeDisabled();
  await expect(hostname).toBeChecked();
  await expect(dialog.getByText('MongoDB no permite desactivar solo la verificación del nombre del host.')).toBeVisible();

  await dialog.getByRole('button', { name: /^Cifrado:/ }).click();
  await page.getByRole('option', { name: 'Sin SSL', exact: true }).click();
  await expect(dialog.getByText('TLS / mTLS')).toHaveCount(0);
});

test('errores TLS del backend se traducen al inglés', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByRole('button', { name: /^Idioma:/ }).click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'New connection' }).click();
  const dialog = page.getByRole('dialog', { name: 'New connection' });
  await dialog.getByLabel('Custom CA (optional)').fill('/tmp/no-existe-ca.pem');
  await dialog.getByRole('button', { name: 'Test' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'The CA file does not exist or cannot be read: /tmp/no-existe-ca.pem'
  );
  await dialog.getByLabel('Client certificate (optional)').fill('/tmp/client.crt');
  await dialog.getByRole('button', { name: 'Test' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Select the client certificate and client private key together.'
  );
});
