import { Router } from 'express';
import {
  extractBearerToken,
  requireCredentialPayload,
  requireUsername,
} from '../middleware/auth.js';
import {
  createLoginOptions,
  createRegistrationOptions,
  verifyAndSaveRegistration,
  verifyLoginAndCreateSession,
} from '../services/webauthn.js';
import { deleteSession } from '../store.js';
import { canonicalIP } from '../zero-trust.js';

const router = Router();

router.post('/api/register/options', requireUsername, async (req, res, next) => {
  try {
    const options = await createRegistrationOptions(req.username);
    res.json(options);
  } catch (error) {
    next(error);
  }
});

router.post('/api/register/verify', requireUsername, requireCredentialPayload, async (req, res, next) => {
  try {
    const result = await verifyAndSaveRegistration(req.username, req.body.credential);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.post('/api/login/options', requireUsername, async (req, res, next) => {
  try {
    const options = await createLoginOptions(req.username);
    res.json(options);
  } catch (error) {
    next(error);
  }
});

router.post('/api/login/verify', requireUsername, requireCredentialPayload, async (req, res, next) => {
  try {
    const clientIp = canonicalIP(req.socket.remoteAddress);
    const result = await verifyLoginAndCreateSession(req.username, req.body.credential, clientIp);
    res.set('Cache-Control', 'no-store');
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.post('/api/logout', (req, res) => {
  const token = extractBearerToken(req);
  deleteSession(token);
  res.json({ message: 'Sesión cerrada.' });
});

export default router;
