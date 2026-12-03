// Interfaz del taller: conecta el navegador con la API WebAuthn del backend.
// Librería: @simplewebauthn/browser (startRegistration / startAuthentication).

const $ = (selector) => document.querySelector(selector);

const ui = {
  form: $('#auth-form'),
  username: $('#username'),
  register: $('#register'),
  login: $('#login'),
  protected: $('#protected'),
  trusted: $('#trusted'),
  logout: $('#logout'),
  support: $('#support'),
  sessionDot: $('#session-dot'),
  sessionText: $('#session-text'),
  status: $('#status'),
  statusTitle: $('#status-title'),
  statusMessage: $('#status-message'),
  statusDetails: $('#status-details'),
  statusJson: $('#status-json'),
  stepRegister: $('#step-register'),
  stepLogin: $('#step-login'),
  stepAccess: $('#step-access'),
  log: $('#log'),
  sigSession: $('#sig-session'),
  sigHours: $('#sig-hours'),
};

// Debe coincidir con la validación de src/server.js.
const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;

// Estado solo en memoria de la página (igual que el backend del taller).
const state = { token: '', username: '', busy: false };

// ---------- Mensajes ----------

function addLog(type, text) {
  const empty = ui.log.querySelector('.empty');
  if (empty) empty.remove();
  const item = document.createElement('li');
  item.className = type;
  const time = document.createElement('time');
  time.textContent = new Date().toLocaleTimeString('es', { hour12: false });
  const mark = document.createElement('span');
  mark.className = 'mark';
  const label = document.createElement('span');
  label.textContent = text;
  item.append(time, mark, label);
  ui.log.prepend(item);
}

function setChip(element, kind, text) {
  element.className = `chip ${kind}`;
  element.textContent = text;
}

function showStatus(type, title, message, details) {
  if (type !== 'info') addLog(type, `${title}: ${message}`);
  ui.status.className = `status ${type}`;
  ui.statusTitle.textContent = title;
  ui.statusMessage.textContent = message;
  if (details !== undefined) {
    ui.statusJson.textContent = JSON.stringify(details, null, 2);
    ui.statusDetails.hidden = false;
  } else {
    ui.statusJson.textContent = '';
    ui.statusDetails.hidden = true;
    ui.statusDetails.open = false;
  }
}

// Traduce los errores del navegador / SimpleWebAuthn a mensajes comprensibles.
function describeError(error) {
  const code = error?.code || '';
  const name = error?.name || '';

  if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') {
    return 'Este autenticador ya está registrado para ese usuario. Pulsa «Iniciar sesión».';
  }
  if (name === 'NotAllowedError') {
    return 'La operación se canceló o se agotó el tiempo. Vuelve a intentarlo y confirma en el diálogo del autenticador.';
  }
  if (code === 'ERROR_INVALID_DOMAIN' || code === 'ERROR_INVALID_RP_ID' || name === 'SecurityError') {
    return 'El origen de la página no coincide con el RP ID del servidor. Abre exactamente http://localhost:3000 (no 127.0.0.1) o revisa ORIGIN y RP_ID.';
  }
  if (name === 'NotSupportedError' || code === 'ERROR_AUTHENTICATOR_MISSING_USER_VERIFICATION_SUPPORT') {
    return 'Este autenticador no admite lo que pide el servidor (verificación de usuario). Prueba con Windows Hello, Touch ID o una llave de seguridad.';
  }
  if (name === 'AbortError') {
    return 'La operación fue interrumpida. Vuelve a intentarlo.';
  }
  if (name === 'TypeError' && /fetch/i.test(error.message)) {
    return 'No se pudo contactar con el servidor. ¿Está ejecutándose `npm start`?';
  }
  return error?.message || 'Ocurrió un error inesperado.';
}

// ---------- Estado de la interfaz ----------

function render() {
  const loggedIn = Boolean(state.token);
  ui.sessionDot.classList.toggle('on', loggedIn);
  ui.sessionText.textContent = loggedIn ? `Sesión activa como ${state.username}` : 'Sesión no iniciada';
  ui.register.disabled = state.busy;
  ui.login.disabled = state.busy;
  ui.username.disabled = state.busy;
  ui.protected.disabled = state.busy || !loggedIn;
  ui.logout.disabled = state.busy || !loggedIn;
  ui.stepLogin.classList.toggle('done', loggedIn);
  if (!loggedIn) ui.stepAccess.classList.remove('done');
  document.querySelector('#protected-hint').hidden = loggedIn;
  setChip(ui.sigSession, loggedIn ? 'on' : 'off', loggedIn ? 'Activa' : 'Inactiva');
}

function markRegistered(done) {
  ui.stepRegister.classList.toggle('done', done);
}

// ---------- Validación ----------

function readUsername() {
  const value = ui.username.value.trim().toLowerCase();
  if (!value) throw new UserFacingError('Escribe un usuario primero.');
  if (!USERNAME_PATTERN.test(value)) {
    throw new UserFacingError('El usuario debe tener de 3 a 40 caracteres: letras, números, punto, guion o guion bajo.');
  }
  ui.username.value = value;
  return value;
}

class UserFacingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserFacingError';
  }
}

// ---------- Comunicación con el backend ----------

async function api(url, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    // Respuesta vacía o no JSON.
  }
  if (!response.ok) {
    const error = new Error(data.error || `El servidor respondió con error HTTP ${response.status}.`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function authHeader() {
  return { Authorization: `Bearer ${state.token}` };
}

// Ejecuta una acción bloqueando los botones y mostrando el resultado.
async function run(waitingMessage, action, button) {
  if (state.busy) return;
  state.busy = true;
  button?.classList.add('loading');
  render();
  showStatus('info', 'Procesando…', waitingMessage);
  try {
    await action();
  } catch (error) {
    console.error(error);
    showStatus('error', 'No se pudo completar', describeError(error), error.data);
  } finally {
    state.busy = false;
    button?.classList.remove('loading');
    render();
  }
}

// ---------- Flujos ----------

async function registerDevice() {
  const username = readUsername();
  // 1) El servidor genera el desafío y las opciones de registro.
  const optionsJSON = await api('/api/register/options', { method: 'POST', body: { username } });
  showStatus('info', 'Confirma en tu autenticador', 'Usa Windows Hello, Touch ID o tu llave de seguridad para crear la credencial.');
  // 2) El autenticador crea un par de claves y firma el desafío.
  const credential = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON });
  showStatus('info', 'Verificando…', 'Enviando la credencial pública al servidor.');
  // 3) El servidor verifica y guarda la clave pública.
  const result = await api('/api/register/verify', { method: 'POST', body: { username, credential } });
  if (!result.verified) throw new Error(result.error || 'El servidor no pudo verificar el registro.');
  markRegistered(true);
  showStatus('success', 'Dispositivo registrado', `La credencial de «${username}» quedó guardada. Ahora pulsa «Iniciar sesión».`, result);
}

async function login() {
  const username = readUsername();
  const optionsJSON = await api('/api/login/options', { method: 'POST', body: { username } });
  showStatus('info', 'Confirma en tu autenticador', 'Verifica tu identidad para firmar el desafío de inicio de sesión.');
  const credential = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON });
  showStatus('info', 'Verificando…', 'El servidor está comprobando la firma con tu clave pública.');
  const result = await api('/api/login/verify', { method: 'POST', body: { username, credential } });
  if (!result.verified || !result.token) throw new Error(result.error || 'El servidor no pudo verificar la autenticación.');
  state.token = result.token;
  state.username = username;
  markRegistered(true);
  showStatus('success', 'Sesión iniciada', result.message || `Bienvenido, ${username}.`, { ...result, token: '[guardado solo en esta página]' });
}

async function requestProtected() {
  try {
    const result = await api('/api/access/data', {
      headers: { ...authHeader(), 'X-Device-Trusted': String(ui.trusted.checked) },
    });
    setChip(ui.sigHours, 'on', 'Dentro del horario');
    ui.stepAccess.classList.add('done');
    showStatus('success', 'Acceso permitido (ALLOW)', result.data || 'La política Zero Trust permitió el acceso.', result);
  } catch (error) {
    if (error.status === 403) {
      const ctx = error.data?.context;
      if (ctx) {
        setChip(ui.sigHours, ctx.withinAllowedHours ? 'on' : 'off',
          ctx.withinAllowedHours ? 'Dentro del horario' : `Fuera de horario (${ctx.localHour}:00)`);
      }
      ui.stepAccess.classList.add('done');
      showStatus('warning', 'Acceso denegado (DENY)', error.message, error.data);
      return;
    }
    if (error.status === 401) {
      state.token = '';
      state.username = '';
      throw new UserFacingError('Tu sesión no es válida (¿se reinició el servidor?). Inicia sesión de nuevo.');
    }
    throw error;
  }
}

async function logout() {
  const result = await api('/api/logout', { method: 'POST', headers: authHeader() });
  state.token = '';
  state.username = '';
  setChip(ui.sigHours, 'neutral', 'Sin evaluar');
  showStatus('info', 'Sesión cerrada', result.message || 'Has cerrado la sesión.');
  addLog('info', 'Sesión cerrada.');
}

// ---------- Comprobaciones iniciales ----------

function checkSupport() {
  const problems = [];
  if (!window.isSecureContext) problems.push('La página no está en un contexto seguro. Usa http://localhost:3000 o HTTPS.');
  if (!window.PublicKeyCredential) problems.push('Este navegador no admite WebAuthn. Usa Chrome o Edge actualizado.');
  if (typeof window.SimpleWebAuthnBrowser === 'undefined') {
    problems.push('No se cargó la librería @simplewebauthn/browser (revisa tu conexión a internet: se carga desde unpkg.com).');
  }
  if (problems.length) {
    ui.support.hidden = false;
    ui.support.textContent = problems.join(' ');
    ui.register.disabled = true;
    ui.login.disabled = true;
    showStatus('error', 'Navegador no preparado', 'Corrige los problemas indicados arriba y recarga la página.');
    return false;
  }
  return true;
}

// ---------- Eventos ----------

ui.register.addEventListener('click', () => run('Solicitando opciones de registro al servidor…', registerDevice, ui.register));
ui.form.addEventListener('submit', (event) => {
  event.preventDefault();
  run('Solicitando desafío de inicio de sesión…', login, ui.login);
});
ui.protected.addEventListener('click', () => run('Consultando la política Zero Trust…', requestProtected, ui.protected));
ui.logout.addEventListener('click', () => run('Cerrando sesión…', logout, ui.logout));
ui.username.addEventListener('input', () => markRegistered(false));

render();
checkSupport();
