import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorHandler } from './middleware/auth.js';
import accessRoutes from './routes/access.routes.js';
import webauthnRoutes from './routes/webauthn.routes.js';
import { webauthnConfig } from './services/webauthn.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '../public')));

app.use(webauthnRoutes);
app.use(accessRoutes);
app.use(errorHandler);

app.listen(webauthnConfig.port, () => {
  console.log(`Taller disponible en ${webauthnConfig.expectedOrigin}`);
  console.log(`RP ID: ${webauthnConfig.rpID}`);
});
