import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import accessRoutes from '../src/routes/access.routes.js';
import { createSession, deleteSession } from '../src/store.js';

test('la ruta modular revoca el token en el almacén real y exige otra sesión', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-02T12:00:00-05:00') });
  const app = express();
  app.use(accessRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const resource = `http://127.0.0.1:${server.address().port}/api/access/data`;
  function loginSession() {
    const token = createSession({ username: 'demo', credentialId: 'demo', ip: '127.0.0.1' });
    t.after(() => { deleteSession(token); });
    return token;
  }
  async function access(token, trusted, expectedStatus, expectedDecision, reason) {
    const res = await fetch(resource, {
      headers: { Authorization: `Bearer ${token}`, 'X-Device-Trusted': String(trusted) },
    });
    const body = await res.json();
    assert.equal(res.status, expectedStatus);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(body.decision, expectedDecision);
    assert.equal(body.reason, reason);
    assert.equal(Object.hasOwn(body, 'data'), expectedStatus === 200);
  }
  const token = loginSession();
  await access(token, true, 200, 'ALLOW');
  await access(token, false, 403, 'DENY', 'DEVICE_UNTRUSTED');
  await access(token, true, 401, 'REAUTHENTICATE', 'SESSION_REQUIRED');
  await access(loginSession(), true, 200, 'ALLOW');
});
