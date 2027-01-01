import { beforeEach, describe, expect, it } from 'vitest';
import { i18n } from '$lib/stores/locale.svelte';
import { errorMessage, parseError, sshHostUnknown } from './errors';

beforeEach(() => {
  localStorage.clear();
  i18n.set('es');
});

describe('parseError', () => {
  it('extrae todos los campos de un error estructurado', () => {
    expect(
      parseError({
        code: 'ssh-host-unknown',
        message: 'Huella desconocida',
        action: 'Confirma',
        detail: 'Servidor nuevo',
        fingerprint: 'SHA256:abc',
        host: 'bastion.local',
        port: 2222,
        algorithm: 'ssh-ed25519'
      })
    ).toEqual({
      code: 'ssh-host-unknown',
      message: 'Huella desconocida',
      action: 'Confirma',
      detail: 'Servidor nuevo',
      fingerprint: 'SHA256:abc',
      host: 'bastion.local',
      port: 2222,
      algorithm: 'ssh-ed25519'
    });
  });

  it('usa cadenas vacías para campos ausentes o con tipo inválido', () => {
    expect(parseError({ message: 'Fallo', code: 42, action: null, detail: ['x'] })).toEqual({
      code: '',
      message: 'Fallo',
      action: '',
      detail: ''
    });
  });

  it('convierte valores que no son objetos de error a texto', () => {
    expect(parseError('boom')).toEqual({ code: '', message: 'boom', action: '', detail: '' });
    expect(parseError(500)).toEqual({ code: '', message: '500', action: '', detail: '' });
    expect(parseError(new Error('caída'))).toEqual({
      code: '',
      message: 'caída',
      action: '',
      detail: ''
    });
    expect(parseError(null)).toEqual({ code: '', message: 'null', action: '', detail: '' });
  });
});

describe('sshHostUnknown', () => {
  it('devuelve los datos del host cuando la huella requiere confirmación', () => {
    expect(
      sshHostUnknown({
        code: 'ssh-host-unknown',
        message: 'm',
        fingerprint: 'SHA256:abc',
        host: 'bastion.local',
        port: 2222,
        algorithm: 'ssh-ed25519'
      })
    ).toEqual({
      fingerprint: 'SHA256:abc',
      host: 'bastion.local',
      port: 2222,
      algorithm: 'ssh-ed25519'
    });
  });

  it('devuelve null si falta algún dato o el código no corresponde', () => {
    expect(
      sshHostUnknown({ code: 'ssh-host-unknown', message: 'm', host: 'h', port: 22 })
    ).toBeNull();
    expect(
      sshHostUnknown({ code: 'ssh', message: 'm', fingerprint: 'f', host: 'h', port: 22 })
    ).toBeNull();
    expect(sshHostUnknown('fallo')).toBeNull();
  });
});

describe('errorMessage en español', () => {
  it('sin código devuelve el detalle del backend o el mensaje', () => {
    expect(errorMessage({ message: 'mensaje', detail: 'detalle' })).toBe('detalle');
    expect(errorMessage({ message: 'mensaje' })).toBe('mensaje');
    expect(errorMessage('texto plano')).toBe('texto plano');
    expect(errorMessage(new Error('error nativo'))).toBe('error nativo');
  });

  it('compone título, detalle, acción y código para errores conocidos', () => {
    expect(
      errorMessage({
        code: 'network',
        message: 'No se pudo conectar',
        action: 'acción del backend',
        detail: 'Conexión rechazada'
      })
    ).toBe(
      'Error de red Conexión rechazada Comprueba que el servidor esté encendido y accesible, y revisa el host, el puerto, la red y el firewall. [network]'
    );

    expect(
      errorMessage({
        code: 'auth',
        message: 'No se pudo autenticar',
        action: '',
        detail: ''
      })
    ).toBe(
      'Autenticación fallida No se pudo autenticar Verifica el usuario y la contraseña en los datos de la conexión y vuelve a intentarlo. [auth]'
    );
  });

  it('trata invalid con detalle o con el título predeterminado', () => {
    expect(errorMessage({ code: 'invalid', message: '', detail: 'Falta el nombre' })).toBe(
      'Falta el nombre [invalid]'
    );
    expect(errorMessage({ code: 'invalid', message: '', detail: '' })).toBe(
      'Datos no válidos [invalid]'
    );
  });

  it('usa unknown para códigos desconocidos conservando el código original', () => {
    expect(errorMessage({ code: 'raro', message: 'algo falló', action: '', detail: '' })).toBe(
      'Error inesperado algo falló [raro]'
    );
  });
});

describe('errorMessage en inglés', () => {
  it('localiza títulos y acciones según el idioma activo', () => {
    i18n.set('en');
    expect(errorMessage({ code: 'network', message: 'boom', action: '', detail: '' })).toBe(
      'Network error boom Make sure the server is running and reachable, and check the host, port, network, and firewall. [network]'
    );
    expect(errorMessage({ code: 'invalid', message: '', detail: 'boom' })).toBe(
      'boom [invalid]'
    );
    expect(errorMessage({ code: 'raro', message: 'boom', action: '', detail: '' })).toBe(
      'Unexpected error boom [raro]'
    );
  });
});
