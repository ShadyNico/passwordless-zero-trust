import { Router } from 'express';
import { requireSession } from '../middleware/auth.js';

const router = Router();

// Punto de extensión para políticas contextuales Zero Trust / ABAC.
// req.session incluye { username, credentialId, ip, createdAt, lastVerifiedAt, expiresAt }.
router.get('/api/access/data', requireSession, (req, res) => {
  // Política didáctica base: el cliente envía el estado simulado del dispositivo.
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

  res.json({
    decision: 'ALLOW',
    username: req.session.username,
    data: 'Contenido de demostración protegido.',
  });
});

export default router;
