# Taller Passwordless + Zero Trust

Aplicación didáctica de autenticación WebAuthn/FIDO2 y una política sencilla de acceso contextual.

## Requisitos

- Node.js 22 o superior.
- Chrome o Edge actualizado.
- Un autenticador disponible en el equipo (Windows Hello, Touch ID o llave de seguridad).

## Iniciar

```powershell
npm install
npm start
```

Abre `http://localhost:3000`. Para este ejemplo, el RP ID es `localhost` y el origen permitido es `http://localhost:3000`. WebAuthn requiere un contexto seguro; `localhost` está permitido para desarrollo local. Si cambian puerto, host o despliegue, deben actualizar `ORIGIN` y `RP_ID` de forma coherente.

## Demostración

1. Escribe un nombre de usuario de 3 a 40 caracteres.
2. Pulsa **Registrar dispositivo** y completa el diálogo del autenticador.
3. Pulsa **Iniciar sesión** y vuelve a confirmar con el autenticador.
4. Pulsa **Solicitar dato protegido** con el dispositivo simulado como confiable.
5. Desmarca la casilla y repite para observar la denegación Zero Trust.
   Vuelve a marcarla y repite: la sesión ya fue revocada. Para recuperar el acceso en horario permitido, inicia sesión otra vez.
6. En DevTools > Network, observen los JSON intercambiados. No se envía la huella; el autenticador firma un desafío y el servidor verifica la respuesta con la clave pública.

## Estructura

Consulta el [informe de las pruebas Zero Trust con siete capturas](docs/capturas/README.md) para reproducir las decisiones de acceso. Ejecuta `npm test` para verificar la política y su integración con la ruta HTTP.

- `src/server.js` monta las rutas de Express. `src/routes/access.routes.js` aplica la política de `src/zero-trust.js` usando el almacén de sesiones de `src/store.js`.
- `public/`: interfaz, lógica del navegador y estilos.
- `.env.example`: configuración local ilustrativa.

## Rutas de API

| Método | Ruta | Función |
|---|---|---|
| POST | `/api/register/options` | Generar opciones y desafío de registro |
| POST | `/api/register/verify` | Verificar y guardar la credencial pública |
| POST | `/api/login/options` | Generar opciones y desafío de autenticación |
| POST | `/api/login/verify` | Verificar la firma y crear sesión didáctica |
| GET | `/api/access/data` | Aplicar regla contextual de acceso |
| POST | `/api/logout` | Cerrar sesión de demostración |

## Limitaciones que deben explicar

El prototipo guarda usuarios, credenciales, desafíos y sesiones en memoria. Al reiniciar se borran. El servidor toma la IP de la conexión directa y evalúa la hora en `America/Guayaquil`. La casilla del navegador simula la confianza del dispositivo mediante un encabezado que el cliente puede modificar. El token se conserva en memoria de la página.

## Responsables propuestos

- Reyes: coordinar, crear el repositorio, integrar ramas, revisar la ejecución y dirigir la entrega.
- Rodríguez: fundamentos WebAuthn/FIDO2 y sección sobre phishing del reporte.
- Molina: revisar e implementar la API/backend.
- Torres: revisar e implementar interfaz y flujo del navegador.
- Laglaguano: ampliar políticas contextuales y preparar las capturas de pruebas.
