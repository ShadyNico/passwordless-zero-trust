import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';

const app = express();
const port = Number(process.env.PORT || 3000);
const rpID = process.env.RP_ID || 'localhost';
const expectedOrigin = process.env.ORIGIN || `http://localhost:${port}`;
const rpName = 'Taller Passwordless Zero Trust';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '../public')));

// Solo para el taller: se pierde al reiniciar. Sustituir por una base de datos
// antes de usar esto fuera de una demostración local.
const users = new Map();
const registrationChallenges = new Map();
const authenticationChallenges = new Map();
const sessions = new Map();

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function requireUsername(req, res, next) {
  const username = normalizeUsername(req.body?.username || req.query?.username);
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return res.status(400).json({ error: 'Escribe un usuario de 3 a 40 caracteres (letras, números, punto, guion o guion bajo).' });
  }
  req.username = username;
  next();
}

app.post('/api/register/options', requireUsername, async (req, res, next) => {
  try {
    const { username } = req;
    let existing = users.get(username);
    if (!existing) {
      existing = { userID: randomBytes(32), credentials: [] };
      users.set(username, existing);
    }
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: username,
      userDisplayName: username,
      userID: existing.userID,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
      excludeCredentials: (existing?.credentials || []).map(({ id, transports }) => ({ id, transports })),
    });
    registrationChallenges.set(username, options.challenge);
    res.json(options);
  } catch (error) {
    next(error);
  }
});

app.post('/api/register/verify', requireUsername, async (req, res, next) => {
  try {
    const { username } = req;
    const expectedChallenge = registrationChallenges.get(username);
    const user = users.get(username);
    if (!expectedChallenge || !user) return res.status(400).json({ error: 'No hay un registro pendiente para ese usuario.' });

    const verification = await verifyRegistrationResponse({
      response: req.body.credential,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    registrationChallenges.delete(username);
    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ verified: false, error: 'No se pudo verificar el registro.' });
    }

    const { credential } = verification.registrationInfo;
    if (!user.credentials.some((item) => item.id === credential.id)) {
      user.credentials.push({
        id: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        transports: req.body.credential.response.transports || [],
      });
    }
    res.json({ verified: true, message: 'Credencial registrada.' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/login/options', requireUsername, async (req, res, next) => {
  try {
    const { username } = req;
    const user = users.get(username);
    if (!user?.credentials.length) return res.status(404).json({ error: 'Ese usuario aún no tiene una credencial registrada.' });
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: user.credentials.map(({ id, transports }) => ({ id, transports })),
    });
    authenticationChallenges.set(username, options.challenge);
    res.json(options);
  } catch (error) {
    next(error);
  }
});

app.post('/api/login/verify', requireUsername, async (req, res, next) => {
  try {
    const { username } = req;
    const user = users.get(username);
    const expectedChallenge = authenticationChallenges.get(username);
    const credential = user?.credentials.find((item) => item.id === req.body.credential?.id);
    if (!expectedChallenge || !credential) return res.status(400).json({ error: 'No hay un inicio de sesión pendiente para esa credencial.' });

    const verification = await verifyAuthenticationResponse({
      response: req.body.credential,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential,
      requireUserVerification: true,
    });
    authenticationChallenges.delete(username);
    if (!verification.verified) return res.status(401).json({ verified: false, error: 'No se pudo verificar la autenticación.' });

    credential.counter = verification.authenticationInfo.newCounter;
    const token = randomUUID();
    sessions.set(token, { username, createdAt: Date.now() });
    res.json({ verified: true, token, message: `Sesión iniciada para ${username}.` });
  } catch (error) {
    next(error);
  }
});

app.get('/api/access/data', (req, res) => {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const session = sessions.get(token);
  if (!session) return res.status(401).json({ error: 'Inicia sesión con WebAuthn primero.' });

  // Política didáctica: el cliente envía el estado simulado del dispositivo.
  // En un sistema real, no se confiaría en un encabezado controlado por el usuario.
  const deviceTrusted = req.get('x-device-trusted') === 'true';
  const localHour = new Date().getHours();
  const withinAllowedHours = localHour >= 8 && localHour < 20;
  if (!deviceTrusted || !withinAllowedHours) {
    return res.status(403).json({
      decision: 'DENY',
      error: 'Política Zero Trust: el dispositivo no es confiable o el horario está fuera del rango permitido.',
      context: { deviceTrusted, withinAllowedHours, localHour },
    });
  }
  res.json({ decision: 'ALLOW', username: session.username, data: 'Contenido de demostración protegido.' });
});

app.post('/api/logout', (req, res) => {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  sessions.delete(token);
  res.json({ message: 'Sesión cerrada.' });
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(400).json({ error: error.message || 'Error procesando la solicitud.' });
});

app.listen(port, () => {
  console.log(`Taller disponible en ${expectedOrigin}`);
  console.log(`RP ID: ${rpID}`);
});
