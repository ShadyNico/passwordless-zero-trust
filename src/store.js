import { randomUUID } from 'node:crypto';

const CHALLENGE_TTL_MS = Number(process.env.CHALLENGE_TTL_MS || 2 * 60 * 1000);
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 30 * 60 * 1000);

// Almacenamiento en memoria para el taller (se reinicia al apagar el servidor).
// Sustituir por una base de datos persistente antes de usar en producción.
const users = new Map();
const registrationChallenges = new Map();
const authenticationChallenges = new Map();
const sessions = new Map();

export function getUser(username) {
  return users.get(username) || null;
}

export function saveUserCredential(username, userID, credential) {
  let user = users.get(username);
  if (!user) {
    user = { userID, credentials: [] };
    users.set(username, user);
  }

  const alreadyExists = user.credentials.some((item) => item.id === credential.id);
  if (!alreadyExists) {
    user.credentials.push({
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports || [],
      createdAt: Date.now(),
    });
  }

  return user;
}

export function findUserCredential(username, credentialId) {
  const user = users.get(username);
  if (!user) return null;
  return user.credentials.find((item) => item.id === credentialId) || null;
}

export function saveRegistrationChallenge(username, challenge, userID) {
  registrationChallenges.set(username, {
    challenge,
    userID,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });
}

// Consume el desafío inmediatamente (un solo uso) y valida expiración (TTL).
export function consumeRegistrationChallenge(username) {
  const pending = registrationChallenges.get(username);
  registrationChallenges.delete(username);

  if (!pending || Date.now() > pending.expiresAt) {
    return null;
  }

  return pending;
}

export function saveAuthenticationChallenge(username, challenge) {
  authenticationChallenges.set(username, {
    challenge,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });
}

// Consume el desafío inmediatamente (un solo uso) y valida expiración (TTL).
export function consumeAuthenticationChallenge(username) {
  const pending = authenticationChallenges.get(username);
  authenticationChallenges.delete(username);

  if (!pending || Date.now() > pending.expiresAt) {
    return null;
  }

  return pending;
}

export function createSession({ username, credentialId, ip }) {
  const token = randomUUID();
  const now = Date.now();

  sessions.set(token, {
    username,
    credentialId,
    ip,
    createdAt: now,
    lastVerifiedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });

  return token;
}

export function getSession(token) {
  if (!token) return null;

  const session = sessions.get(token);
  if (!session) return null;

  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }

  return session;
}

export function deleteSession(token) {
  if (!token) return false;
  return sessions.delete(token);
}

// Adaptador compatible con authorizeAccess (src/zero-trust.js) respetando el TTL.
export const sessionStore = {
  get: getSession,
  delete: deleteSession,
};
