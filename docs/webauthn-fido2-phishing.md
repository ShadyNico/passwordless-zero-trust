# WebAuthn, FIDO2 y resistencia al phishing

## Conceptos

Esta sección presenta los estándares y participantes principales que intervienen en la autenticación sin contraseña.

WebAuthn (Web Authentication) es la API web del W3C que permite a un sitio, llamado parte confiable (Relying Party o RP), registrar y usar credenciales de clave pública mediante el navegador. FIDO2 reúne WebAuthn y CTAP (Client to Authenticator Protocol): WebAuthn define la interacción entre el sitio y el navegador, mientras CTAP permite que el navegador se comunique con un autenticador externo, como una llave de seguridad. También puede usarse un autenticador integrado en el dispositivo, por ejemplo Windows Hello o Touch ID. [Especificación WebAuthn del W3C](https://www.w3.org/TR/2026/REC-webauthn-3-20260825/) · [Descripción de FIDO2 de FIDO Alliance](https://fidoalliance.org/fido2/)

Una credencial WebAuthn se crea para un RP ID (identificador de la parte confiable, normalmente el dominio) y contiene un par de claves criptográficas. La clave privada queda bajo el control del autenticador y no se entrega al servidor. El servidor conserva el identificador de la credencial y su clave pública. La huella o el PIN, si se requieren, sirven para autorizar localmente el uso del autenticador; no se envían al sitio.

## Desafío y claves criptográficas

El desafío es un valor aleatorio, temporal y de un solo uso que el servidor emite para enlazar cada respuesta con una operación pendiente. El autenticador crea un par de claves: conserva la clave privada y comparte la clave pública, que el servidor usa para verificar las respuestas.

## Registro de una credencial

El registro asocia una credencial nueva con la cuenta y permite al servidor guardar su clave pública para futuras verificaciones.

1. El usuario solicita registrar un dispositivo. El servidor genera opciones de registro, entre ellas un desafío aleatorio de un solo uso, el RP ID y los datos de la cuenta. En esta aplicación, la ruta `POST /api/register/options` produce las opciones.
2. El navegador llama a `navigator.credentials.create()` con esas opciones. El autenticador verifica localmente al usuario —por ejemplo, con biometría o PIN— y crea una credencial vinculada al RP ID.
3. El autenticador crea el par de claves y entrega la clave pública en la respuesta de registro. La respuesta contiene los datos necesarios para validar el desafío y el origen; según el formato y la política de atestación, también puede incluir una firma de atestación. La clave privada permanece en el autenticador.
4. El navegador entrega la respuesta al servidor. Este comprueba que el desafío coincida con el que generó y valida el origen esperado, el RP ID y la respuesta de registro; si todo es correcto, guarda el identificador y la clave pública asociados al usuario.

En la aplicación del taller, `POST /api/register/verify` realiza esta comprobación con `expectedChallenge`, `expectedOrigin` y `expectedRPID`, y guarda la clave pública devuelta por la librería WebAuthn.

![Código real de registro y verificación de WebAuthn en src/server.js, abierto en VS Code](images/captura_verificacion_registro_server_js.png)

*Figura. Verificación del desafío, origen y RP ID durante el registro.*

## Inicio de sesión

En la autenticación, el usuario demuestra que controla la credencial registrada firmando un desafío nuevo, sin enviar una contraseña al servidor.

1. Tras identificar la cuenta, el servidor genera un desafío nuevo y opciones de autenticación. La ruta `POST /api/login/options` limita las credenciales permitidas a las registradas para el usuario.
2. El navegador llama a `navigator.credentials.get()`. El autenticador comprueba la presencia o verificación local del usuario según la política configurada y firma una aserción con la clave privada de esa credencial.
3. El navegador envía la aserción al servidor. Esta incluye datos de cliente —con el desafío y el origen— y datos del autenticador, que identifican el RP ID mediante su hash e incluyen indicadores de presencia/verificación. No incluye la clave privada ni la huella.
4. El servidor comprueba el desafío pendiente, el origen, el RP ID, la firma con la clave pública registrada y los indicadores exigidos. Si la validación tiene éxito, consume el desafío y crea una sesión. En este taller, la ruta `POST /api/login/verify` implementa esa verificación.

El desafío nuevo vincula la respuesta a una operación concreta y reduce la posibilidad de reutilizar una respuesta capturada anteriormente (replay).

## Por qué resiste el phishing

La vinculación al origen limita el uso de la credencial al sitio legítimo, por lo que una copia alojada en otro dominio no puede completar una autenticación válida.

La credencial está vinculada al RP ID para el que se creó. El navegador y el autenticador usan el contexto del sitio al realizar la ceremonia; un sitio falso en otro dominio no puede pedir al autenticador una respuesta válida para el RP ID del sitio legítimo. Además, el servidor debe comprobar el origen exacto esperado y el RP ID, junto con el desafío y la firma. Por eso una página impostora no puede obtener una contraseña reutilizable ni hacer que una respuesta WebAuthn de otro origen sea aceptada simplemente reenviándola. Esta vinculación de dominio/origen es la defensa principal frente al phishing tradicional y a muchos ataques de intermediario en tiempo real. [W3C, seguridad de WebAuthn](https://www.w3.org/TR/2026/REC-webauthn-3-20260825/#sctn-same-origin)

La protección depende de una implementación correcta: el servidor debe validar cada respuesta y no aceptar un origen, RP ID o desafío arbitrario. También se debe servir la aplicación en un contexto seguro (HTTPS; `localhost` es una excepción válida para desarrollo). La resistencia al phishing no protege por sí sola contra malware o código malicioso ejecutado en el origen legítimo, el robo de una sesión ya creada, el compromiso del dispositivo ni mecanismos alternativos de acceso más débiles. Si se usa un RP ID que abarca subdominios, también importa proteger esos subdominios.

## Aplicación en el taller

Este apartado conecta el funcionamiento descrito con las rutas y verificaciones que implementa el código del repositorio.

El servidor de esta demostración usa `localhost` como RP ID y `http://localhost:3000` como origen esperado por defecto. En registro y autenticación, la librería `@simplewebauthn/server` valida la respuesta con el desafío guardado y los valores esperados de origen y RP ID. La política Zero Trust de `/api/access/data` es una demostración separada: evalúa señales contextuales simuladas después del inicio de sesión; no reemplaza las verificaciones criptográficas de WebAuthn ni representa controles listos para producción.

## Referencias

Las fuentes siguientes respaldan la descripción técnica y los requisitos de seguridad explicados en esta sección.

- World Wide Web Consortium (W3C). (2026). *Web Authentication: An API for accessing Public Key Credentials, Level 3*. https://www.w3.org/TR/2026/REC-webauthn-3-20260825/
- FIDO Alliance. *FIDO2: WebAuthn and CTAP*. https://fidoalliance.org/fido2/
