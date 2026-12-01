import { getSession } from '../store.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

export function requireUsername(req, res, next) {
  const username = normalizeUsername(req.body?.username || req.query?.username);
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return res.status(400).json({
      error: 'Escribe un usuario de 3 a 40 caracteres (letras, números, punto, guion o guion bajo).',
    });
  }
  req.username = username;
  next();
}

export function requireCredentialPayload(req, res, next) {
  const credential = req.body?.credential;
  if (!credential || typeof credential !== 'object' || typeof credential.id !== 'string' || !credential.response) {
    return res.status(400).json({
      error: 'Falta el payload de credencial WebAuthn o tiene un formato inválido.',
    });
  }
  next();
}

export function extractBearerToken(req) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export function requireSession(req, res, next) {
  const token = extractBearerToken(req);
  const session = getSession(token);
  if (!session) {
    return res.status(401).json({ error: 'Inicia sesión con WebAuthn primero.' });
  }
  req.session = session;
  req.sessionToken = token;
  next();
}

export function errorHandler(error, req, res, next) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }

  if (error?.status >= 400 && error?.status < 500) {
    return res.status(error.status).json({ error: error.message || 'Solicitud inválida.' });
  }

  console.error(error);
  res.status(500).json({ error: error.message || 'Error interno procesando la solicitud.' });
}
