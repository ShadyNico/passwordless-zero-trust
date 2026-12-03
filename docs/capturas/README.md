# Informe de pruebas Zero Trust · Laglaguano

El 2 de diciembre de 2026 se probó el backend y el frontend integrados en `develop` (commit `c86133e`). La cuenta de laboratorio `laglaguano-demo` completó el registro y el login en Chrome con un autenticador virtual CTAP2 y verificación de usuario habilitada.

## Decisión en cada acceso

La ruta `GET /api/access/data` consulta la sesión y vuelve a evaluar los atributos antes de entregar el dato. Una sesión ausente, vencida o revocada obtiene `401 SESSION_REQUIRED`. Con sesión vigente se aplican las siguientes reglas en orden.

| Atributo | Comprobación del servidor | Si falla |
|---|---|---|
| Red local | La IP de la conexión pertenece a `127.0.0.0/8` o es `::1`. | 403 · NETWORK_NOT_ALLOWED |
| Hora en Guayaquil | Desde las 08:00 inclusive hasta antes de las 20:00. | 403 · OUTSIDE_HOURS |
| Confianza del dispositivo | La interfaz envía `X-Device-Trusted: true`. La señal es simulada. | 403 · DEVICE_UNTRUSTED |
| Continuidad de la sesión | La IP coincide con la guardada en el login, incluso si ambas IP son locales. | 401 · IP_CHANGED |

El primer incumplimiento revoca el token. Solo la respuesta `200 ALLOW` incluye el campo `data`.

## Prueba desde la interfaz

Se pulsaron los botones de la aplicación en Chrome usando un autenticador virtual. En esta ejecución el servidor de prueba tenía el reloj fijado a las 12:00 de Guayaquil. Las horas del registro de actividad corresponden al reloj del navegador.

1. [Dispositivo registrado](ui-01-registro.png). La página confirma que guardó la credencial y pide iniciar sesión.
2. [Sesión iniciada](ui-02-login.png). Aparece el usuario en la barra superior y se habilita **Solicitar recurso protegido**.
3. Con **Dispositivo confiable** activado, la interfaz muestra el contenido protegido y el mensaje verde **Acceso permitido (ALLOW)**.

   ![Pantalla con el interruptor activado y el recurso permitido](ui-03-permitido.png)

4. Al desactivar el interruptor y solicitar el mismo recurso, aparece **Acceso denegado (DENY)**. El servidor revoca el token en ese momento. La barra superior aún muestra la sesión como activa hasta la siguiente consulta.

   ![Pantalla con el interruptor desactivado y el mensaje de revocación](ui-04-denegado.png)

5. [Intento con la sesión revocada](ui-05-sesion-revocada.png). Al reactivar el interruptor y volver a solicitar el recurso, el servidor responde 401. La interfaz indica **Sesión no iniciada** y deshabilita el botón.
6. [Acceso recuperado](ui-06-recuperado.png). Tras pulsar **Iniciar sesión** y pedir el recurso otra vez, vuelve a mostrarse el contenido. También se comprobó que **Cerrar sesión** deshabilita el acceso.

## Evidencia de red en DevTools

Las pruebas usaron el panel **Network** y la aplicación en `http://localhost:31849`. En las capturas 01 a 06 se fijó el reloj únicamente del proceso Node de pruebas a las 12:00 de Guayaquil. En la captura 07 se arrancó otra instancia con la hora real, después de las 20:00. Ambas ejecuciones utilizaron la misma política.

| Captura | Acción y resultado observado |
|---|---|
| [01 · Registro](01-registro.png) | El navegador envió `attestationObject`, `clientDataJSON` y la clave pública. El servidor verificó el registro. |
| [02 · Login](02-login.png) | Se observaron `authenticatorData`, `clientDataJSON`, `signature` y `userHandle`. El desafío coincidió con el que acababa de emitir el servidor y el indicador UV confirmó la verificación local. La clave privada, la huella y el PIN no aparecen en el intercambio. |
| [03 · Dispositivo confiable](03-acceso.png) | Con sesión válida, red local y horario permitido, la respuesta fue `200 ALLOW` e incluyó el dato protegido. |
| [04 · Pérdida de confianza](04-denegacion.png) | Al desmarcar la casilla cambió solo el atributo del dispositivo. El servidor respondió `403 DEVICE_UNTRUSTED` y revocó la sesión. |
| [05 · Mismo token tras restablecer la confianza](05-sesion-revocada.png) | Marcar la casilla otra vez produjo `401 SESSION_REQUIRED`. El dato siguió protegido. |
| [06 · Segundo login y recuperación](06-reautenticacion.png) | En las filas de Network se ve la secuencia 200 → 403 → 401. Tras el segundo login, la siguiente solicitud del recurso obtuvo 200. Finalmente se cerró la sesión. |
| [07 · Fuera de horario](07-fuera-de-horario.png) | Con la red y el dispositivo permitidos, `localHour: 20` y `withinAllowedHours: false` explican la respuesta `403 OUTSIDE_HOURS`. |

## Cómo repetirlo

1. Ejecutar `npm install` y `npm start`. Abrir `http://localhost:3000`, abrir DevTools → Network y filtrar por `/api/`.
2. En horario permitido, registrar una cuenta de prueba e iniciar sesión con el autenticador. En las dos peticiones `verify`, abrir **Payload → credential → response**.
3. Solicitar el recurso con la casilla activada, desactivada y activada de nuevo. En cada petición `data`, revisar el estado HTTP y **Preview**. Volver a iniciar sesión, solicitar el recurso y cerrar sesión.
4. Fuera del horario permitido, repetir el login y la primera consulta con el dispositivo confiable para observar la denegación horaria.
5. Ejecutar `npm test` a cualquier hora. Pasaron 11 pruebas: diez de la política (incluidos los límites horarios y cambios de IP) y una petición de prueba en varias etapas contra la ruta HTTP modular y el almacén real de sesiones. Esta última crea una sesión de prueba directamente; las capturas documentan el login WebAuthn completo.
