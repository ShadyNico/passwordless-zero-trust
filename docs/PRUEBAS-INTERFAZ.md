# Pruebas de la interfaz (registro e inicio de sesión WebAuthn)

Responsable: Torres · Archivos: `public/index.html`, `public/app.js`, `public/styles.css`

## Qué hace la interfaz

| Botón | Rutas del backend que usa | Función de `@simplewebauthn/browser` |
|---|---|---|
| Registrar dispositivo | `POST /api/register/options` → `POST /api/register/verify` | `startRegistration({ optionsJSON })` |
| Iniciar sesión | `POST /api/login/options` → `POST /api/login/verify` | `startAuthentication({ optionsJSON })` |
| Solicitar recurso protegido | `GET /api/access/data` (encabezados `Authorization: Bearer` y `X-Device-Trusted`) | — |
| Cerrar sesión | `POST /api/logout` | — |

Además, la interfaz:

- Valida el usuario en el navegador con la misma regla que el servidor (3–40 caracteres: letras, números, `.`, `-`, `_`).
- Comprueba al cargar que el navegador admite WebAuthn, que la página está en un contexto seguro y que la librería se cargó; si algo falla, muestra un aviso rojo.
- Bloquea los botones mientras espera al servidor o al autenticador, para evitar dobles envíos.
- Muestra el estado de la sesión en la barra superior y solo habilita «Solicitar recurso protegido» y «Cerrar sesión» cuando hay sesión.
- Indica el progreso en tres pasos (Registrar → Iniciar sesión → Evaluar acceso).
- Muestra las señales Zero Trust (sesión, dispositivo, horario) y guarda cada resultado en un registro de actividad con hora.
- Muestra cada resultado con color (azul: en proceso, verde: éxito, ámbar: acceso denegado, rojo: error) y un apartado «Respuesta técnica» con el JSON del servidor.
- Traduce los errores de WebAuthn a mensajes comprensibles (ver la tabla de abajo).

## Preparación

1. Node.js 22 o superior; Chrome o Edge actualizado; conexión a internet (la librería del navegador se carga desde unpkg.com).
2. En la carpeta del proyecto:
   ```bash
   npm install
   npm start
   ```
3. Abrir **exactamente** `http://localhost:3000` (no `127.0.0.1`: el RP ID es `localhost`).

## Casos de prueba

Marquen cada caso y tomen una captura para el reporte.

| # | Pasos | Resultado esperado |
|---|---|---|
| 1 | Escribir `ab` y pulsar **Registrar dispositivo** | Mensaje rojo: el usuario debe tener de 3 a 40 caracteres. No se llama al servidor. |
| 2 | Escribir `reyes` y pulsar **Iniciar sesión** (sin registrar antes) | Mensaje rojo: «Ese usuario aún no tiene una credencial registrada.» |
| 3 | Con `reyes`, pulsar **Registrar dispositivo** y confirmar con Windows Hello / Touch ID / llave | Mensaje verde «Dispositivo registrado». El paso 1 se marca con ✓ y queda en el registro de actividad. |
| 4 | Volver a pulsar **Registrar dispositivo** con el mismo usuario y autenticador | Mensaje rojo: «Este autenticador ya está registrado para ese usuario…» |
| 5 | Pulsar **Iniciar sesión** y confirmar | Mensaje verde «Sesión iniciada». Indicador verde «Sesión activa como reyes» en la barra superior; la señal «Sesión WebAuthn» pasa a «Activa». Se habilitan los botones de Zero Trust y Cerrar sesión. |
| 6 | Con el interruptor «Dispositivo confiable» activado, pulsar **Solicitar recurso protegido** | Mensaje verde «Acceso permitido (ALLOW)» (solo entre 08:00 y 20:00, hora del servidor). |
| 7 | Desactivar el interruptor y repetir | Mensaje ámbar «Acceso denegado (DENY)». El paso 3 queda marcado. |
| 8 | Pulsar **Cerrar sesión** | «Sesión cerrada». Indicador gris y botones de Zero Trust deshabilitados. |
| 9 | Pulsar **Registrar dispositivo** con un usuario nuevo y **cancelar** el diálogo del autenticador | Mensaje rojo: «La operación se canceló o se agotó el tiempo…» |
| 10 | Iniciar sesión, **reiniciar el servidor** (Ctrl+C y `npm start`) y pulsar **Solicitar recurso protegido** | Mensaje rojo pidiendo iniciar sesión de nuevo (el servidor guarda las sesiones solo en memoria). |
| 11 | Detener el servidor y pulsar **Iniciar sesión** | Mensaje rojo de error de conexión con el servidor. |
| 12 | En DevTools › Network, revisar las peticiones de los casos 3 y 5 | Se ven `challenge`, `id`, `clientDataJSON`, `attestationObject`/`signature`. No viaja ninguna contraseña ni dato biométrico. |

## Mensajes de error que traduce la interfaz

| Error del navegador / librería | Mensaje mostrado |
|---|---|
| `InvalidStateError` / `ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED` | El autenticador ya está registrado; usar «Iniciar sesión». |
| `NotAllowedError` | Operación cancelada o tiempo agotado. |
| `SecurityError` / `ERROR_INVALID_DOMAIN` / `ERROR_INVALID_RP_ID` | El origen no coincide con el RP ID; abrir `http://localhost:3000`. |
| `NotSupportedError` | El autenticador no admite la verificación de usuario requerida. |
| Fallo de `fetch` | No se pudo contactar con el servidor. |
| Respuesta 4xx del backend | Se muestra el campo `error` que envía el servidor. |

## Probar sin autenticador físico

Chrome trae un autenticador virtual:

1. DevTools › menú ⋮ › **More tools › WebAuthn**.
2. Marcar **Enable virtual authenticator environment**.
3. **Add** con: Protocol `ctap2`, Transport `internal`, *Supports resident keys* y *Supports user verification* activados.
4. Repetir los casos 3–8. Para el caso 9, desactivar **Supports user verification** del autenticador virtual.

## Problemas frecuentes

- **Aviso rojo al cargar «No se cargó la librería…»**: no hay acceso a unpkg.com; revisar la conexión.
- **Error de origen / RP ID**: se abrió `127.0.0.1` u otro puerto. Si cambian el puerto o el host, actualizar `ORIGIN` y `RP_ID` en el servidor.
- **DENY con el interruptor activado**: la hora del servidor está fuera de 08:00–20:00 (regla didáctica del backend).
- **Tras reiniciar el servidor el login dice que no hay credencial**: todo se guarda en memoria; hay que registrar de nuevo.
