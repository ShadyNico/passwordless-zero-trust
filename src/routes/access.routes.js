import { Router } from 'express';
import { extractBearerToken } from '../middleware/auth.js';
import { sessionStore } from '../store.js';
import { authorizeAccess } from '../zero-trust.js';

const router = Router();

router.get('/api/access/data', (req, res) => {
  const token = extractBearerToken(req);
  const { status, body } = authorizeAccess(sessionStore, token, {
    address: req.socket.remoteAddress,
    deviceHeader: req.get('x-device-trusted'),
  });
  res.set('Cache-Control', 'no-store');
  if (status === 200) body.data = 'Contenido de demostración protegido.';
  res.status(status).json(body);
});

export default router;
