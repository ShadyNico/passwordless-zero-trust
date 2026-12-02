import { randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { HttpError } from '../middleware/auth.js';
import {
  consumeAuthenticationChallenge,
  consumeRegistrationChallenge,
  createSession,
  findUserCredential,
  getUser,
  saveAuthenticationChallenge,
  saveRegistrationChallenge,
  saveUserCredential,
} from '../store.js';

const port = Number(process.env.PORT || 3000);
const rpID = process.env.RP_ID || 'localhost';
const expectedOrigin = process.env.ORIGIN || `http://localhost:${port}`;
const rpName = process.env.RP_NAME || 'Taller Passwordless Zero Trust';

export const webauthnConfig = {
  port,
  rpID,
  expectedOrigin,
  rpName,
};

export async function createRegistrationOptions(username) {
  const existing = getUser(username);
  // Si el usuario es nuevo, el userID solo se persiste cuando la verificación tiene éxito.
  const userID = existing ? existing.userID : randomBytes(32);

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: username,
    userDisplayName: username,
    userID,
    attestationType: 'none',
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'required',
    },
    excludeCredentials: (existing?.credentials || []).map(({ id, transports }) => ({
      id,
      transports,
    })),
  });

  saveRegistrationChallenge(username, options.challenge, userID);
  return options;
}

export async function verifyAndSaveRegistration(username, credentialResponse) {
  const pending = consumeRegistrationChallenge(username);
  if (!pending) {
    throw new HttpError(400, 'No hay un registro pendiente o el desafío expiró. Solicita uno nuevo.');
  }

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: credentialResponse,
      expectedChallenge: pending.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    throw new HttpError(400, `Error verificando el registro WebAuthn: ${error.message}`);
  }

  if (!verification.verified || !verification.registrationInfo) {
    throw new HttpError(400, 'No se pudo verificar el registro de la credencial.');
  }

  const { credential } = verification.registrationInfo;
  saveUserCredential(username, pending.userID, {
    id: credential.id,
    publicKey: credential.publicKey,
    counter: credential.counter,
    transports: credentialResponse.response?.transports || [],
  });

  return {
    verified: true,
    credentialId: credential.id,
    message: 'Credencial registrada.',
  };
}

export async function createLoginOptions(username) {
  const user = getUser(username);
  if (!user?.credentials.length) {
    throw new HttpError(404, 'Ese usuario aún no tiene una credencial registrada.');
  }

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    allowCredentials: user.credentials.map(({ id, transports }) => ({
      id,
      transports,
    })),
  });

  saveAuthenticationChallenge(username, options.challenge);
  return options;
}

export async function verifyLoginAndCreateSession(username, credentialResponse, clientIp) {
  const pending = consumeAuthenticationChallenge(username);
  if (!pending) {
    throw new HttpError(400, 'No hay un inicio de sesión pendiente o el desafío expiró. Solicita uno nuevo.');
  }

  const credential = findUserCredential(username, credentialResponse.id);
  if (!credential) {
    throw new HttpError(400, 'La credencial enviada no corresponde a este usuario.');
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credentialResponse,
      expectedChallenge: pending.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential: {
        id: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        transports: credential.transports,
      },
      requireUserVerification: true,
    });
  } catch (error) {
    throw new HttpError(401, `Error verificando la firma WebAuthn: ${error.message}`);
  }

  if (!verification.verified) {
    throw new HttpError(401, 'No se pudo verificar la autenticación.');
  }

  credential.counter = verification.authenticationInfo.newCounter;
  const token = createSession({
    username,
    credentialId: credential.id,
    ip: clientIp,
  });

  return {
    verified: true,
    token,
    message: `Sesión iniciada para ${username}.`,
  };
}
