import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeAccess, canonicalIP } from '../src/zero-trust.js';

const token = 'sesion-de-prueba';
const localIP = '127.0.0.1';
const allowed = {
  address: localIP,
  deviceHeader: 'true',
  at: new Date('2026-12-01T12:00:00-05:00'),
};

function loggedIn(address = localIP) {
  return new Map([[token, { username: 'laglaguano', ip: canonicalIP(address) }]]);
}

function assertRejected(result, status, reason) {
  assert.equal(result.status, status);
  assert.equal(result.body.reason, reason);
  assert.equal(result.body.decision, status === 403 ? 'DENY' : 'REAUTHENTICATE');
  assert.equal(Object.hasOwn(result.body, 'data'), false);
}

test('exige una sesión vigente aunque los tres atributos sean válidos', () => {
  assertRejected(authorizeAccess(new Map(), token, allowed), 401, 'SESSION_REQUIRED');
});

test('acepta loopback IPv4, IPv6 e IPv4 mapeada, incluso con distinta notación', () => {
  for (const [loginIP, address] of [
    [localIP, localIP], ['::1', '::1'], ['127.3.2.1', '::ffff:127.3.2.1'],
    ['::ffff:7f00:1', localIP], ['0:0:0:0:0:0:0:1', '::1'],
  ]) {
    const sessions = loggedIn(loginIP);
    const result = authorizeAccess(sessions, token, { ...allowed, address });
    assert.equal(result.status, 200, address);
    assert.equal(result.body.decision, 'ALLOW');
    assert.equal(result.body.username, 'laglaguano');
    assert.equal(sessions.has(token), true);
  }
});

for (const [time, status] of [
  ['07:59:59', 403], ['08:00:00', 200], ['19:59:59', 200], ['20:00:00', 403],
]) {
  test(`a las ${time} de Ecuador continental responde ${status}`, () => {
    const sessions = loggedIn();
    const at = new Date(`2026-12-01T${time}-05:00`);
    const result = authorizeAccess(sessions, token, { ...allowed, at });
    assert.equal(result.status, status);
    assert.equal(result.body.context.localHour, Number(time.slice(0, 2)));
    if (status === 403) {
      assertRejected(result, 403, 'OUTSIDE_HOURS');
      assert.equal(sessions.has(token), false);
    }
  });
}

test('deniega redes externas, IP privada ajena al laboratorio e IP desconocida', () => {
  for (const address of ['192.0.2.10', '10.0.0.1', '2001:db8::7', undefined, '127.invalida']) {
    const sessions = loggedIn();
    const result = authorizeAccess(sessions, token, { ...allowed, address });
    assertRejected(result, 403, 'NETWORK_NOT_ALLOWED');
    assert.equal(sessions.has(token), false);
  }
});

test('deniega y revoca un dispositivo sin la señal de confianza esperada', () => {
  for (const deviceHeader of [undefined, 'false', 'TRUE']) {
    const sessions = loggedIn();
    const result = authorizeAccess(sessions, token, { ...allowed, deviceHeader });
    assertRejected(result, 403, 'DEVICE_UNTRUSTED');
    assert.equal(sessions.has(token), false);
  }
});

test('exige otra autenticación si cambia la IP, incluso dentro de la red permitida', () => {
  const sessions = loggedIn();
  const result = authorizeAccess(sessions, token, { ...allowed, address: '127.0.0.2' });
  assertRejected(result, 401, 'IP_CHANGED');
  assertRejected(authorizeAccess(sessions, token, allowed), 401, 'SESSION_REQUIRED');
});

test('restaurar el contexto no reactiva la sesión revocada y otra sesión sigue vigente', () => {
  const sessions = loggedIn();
  sessions.set('otra-sesion', { username: 'reyes', ip: localIP });
  assert.equal(authorizeAccess(sessions, token, allowed).status, 200);
  assertRejected(authorizeAccess(sessions, token, { ...allowed, deviceHeader: 'false' }), 403, 'DEVICE_UNTRUSTED');
  assertRejected(authorizeAccess(sessions, token, allowed), 401, 'SESSION_REQUIRED');
  assert.equal(authorizeAccess(sessions, 'otra-sesion', allowed).status, 200);
});
