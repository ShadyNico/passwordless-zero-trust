const { startRegistration, startAuthentication } = SimpleWebAuthnBrowser;
const usernameInput = document.querySelector('#username');
const statusBox = document.querySelector('#status');
let sessionToken = '';

function username() {
  const value = usernameInput.value.trim().toLowerCase();
  if (!value) throw new Error('Escribe un usuario primero.');
  return value;
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Error HTTP ${response.status}`);
  return result;
}

async function showErrors(action) {
  statusBox.textContent = 'Esperando respuesta del autenticador…';
  try {
    const result = await action();
    statusBox.textContent = JSON.stringify(result, null, 2);
  } catch (error) {
    statusBox.textContent = `Error: ${error.message}`;
  }
}

document.querySelector('#register').addEventListener('click', () => showErrors(async () => {
  const name = username();
  const optionsJSON = await request('/api/register/options', { method: 'POST', body: JSON.stringify({ username: name }) });
  const credential = await startRegistration({ optionsJSON });
  return request('/api/register/verify', { method: 'POST', body: JSON.stringify({ username: name, credential }) });
}));

document.querySelector('#login').addEventListener('click', () => showErrors(async () => {
  const name = username();
  const optionsJSON = await request('/api/login/options', { method: 'POST', body: JSON.stringify({ username: name }) });
  const credential = await startAuthentication({ optionsJSON });
  const result = await request('/api/login/verify', { method: 'POST', body: JSON.stringify({ username: name, credential }) });
  sessionToken = result.token;
  return { ...result, token: '[guardado en esta página]' };
}));

document.querySelector('#protected').addEventListener('click', () => showErrors(async () => {
  const deviceTrusted = document.querySelector('#trusted').checked;
  return request('/api/access/data', {
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      'X-Device-Trusted': String(deviceTrusted),
    },
  });
}));

document.querySelector('#logout').addEventListener('click', () => showErrors(async () => {
  const result = await request('/api/logout', { method: 'POST', headers: { Authorization: `Bearer ${sessionToken}` } });
  sessionToken = '';
  return result;
}));
