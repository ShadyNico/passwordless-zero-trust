# WebAuthn, FIDO2 y resistencia al phishing

## Conceptos

Esta sección presenta los estándares y participantes principales que intervienen en la autenticación sin contraseña.

WebAuthn (Web Authentication) es la API web del W3C que permite a un sitio, llamado parte confiable (Relying Party o RP), registrar y usar credenciales de clave pública mediante el navegador. FIDO2 reúne WebAuthn y CTAP (Client to Authenticator Protocol): WebAuthn define la interacción entre el sitio y el navegador, mientras CTAP permite que el cliente se comunique con un autenticador. Puede usarse una llave externa o un autenticador integrado en el dispositivo [1], [2].

Una credencial WebAuthn se crea para un RP ID (identificador de la parte confiable, normalmente el dominio) y contiene un par de claves criptográficas. La clave privada queda bajo el control del autenticador y no se entrega al servidor. El servidor conserva el identificador de la credencial y su clave pública. La huella o el PIN, si se requieren, sirven para autorizar localmente el uso del autenticador; no se envían al sitio [1].

## Desafío y claves criptográficas

El desafío es un valor aleatorio, temporal y de un solo uso que el servidor emite para enlazar cada respuesta con una operación pendiente. El autenticador crea un par de claves: conserva la clave privada y comparte la clave pública, que el servidor usa para verificar las respuestas [1].

## Registro de una credencial

El registro asocia una credencial nueva con la cuenta y permite al servidor guardar su clave pública para futuras verificaciones [1].

1. El usuario solicita registrar un dispositivo. El servidor genera opciones de registro, entre ellas un desafío aleatorio de un solo uso, el RP ID y los datos de la cuenta. En esta aplicación, la ruta `POST /api/register/options` produce las opciones.
2. El navegador llama a `navigator.credentials.create()` con esas opciones. El autenticador verifica localmente al usuario —por ejemplo, con biometría o PIN— y crea una credencial vinculada al RP ID.
3. El autenticador crea el par de claves y entrega la clave pública en la respuesta de registro. La clave privada permanece en el autenticador.
4. El navegador entrega la respuesta al servidor. Este comprueba que el desafío coincida con el que generó y valida el origen esperado, el RP ID y la respuesta de registro; si todo es correcto, guarda el identificador y la clave pública asociados al usuario. En el prototipo, las rutas de registro implementan este flujo [1], [4].

![Código real de registro y verificación de WebAuthn en src/server.js, abierto en VS Code](images/captura_verificacion_registro_server_js.png)

*Figura. Verificación del desafío, origen y RP ID durante el registro.*

## Inicio de sesión

En la autenticación, el usuario demuestra que controla la credencial registrada firmando un desafío nuevo, sin enviar una contraseña al servidor [1].

1. Tras identificar la cuenta, el servidor genera un desafío nuevo y opciones de autenticación. La ruta `POST /api/login/options` limita las credenciales permitidas a las registradas para el usuario.
2. El navegador llama a `navigator.credentials.get()`. El autenticador comprueba la presencia o verificación local del usuario según la política configurada y firma una aserción con la clave privada de esa credencial.
3. El navegador envía la aserción al servidor. Esta incluye datos de cliente —con el desafío y el origen— y datos del autenticador, que identifican el RP ID mediante su hash e incluyen indicadores de presencia o verificación. No incluye la clave privada ni la huella.
4. El servidor comprueba el desafío pendiente, el origen, el RP ID, la firma con la clave pública registrada y los indicadores exigidos. Si la validación tiene éxito, consume el desafío y crea una sesión. En este prototipo, `POST /api/login/verify` implementa esa verificación [1], [4].

El desafío nuevo vincula la respuesta a una operación concreta y reduce la posibilidad de reutilizar una respuesta capturada anteriormente (replay) [1].

## Resistencia al phishing y límites

La vinculación al origen relaciona el uso de la credencial con el sitio correcto y explica su resistencia frente a páginas impostoras.

La credencial queda vinculada al RP ID para el que fue creada. El navegador y el autenticador usan el contexto del sitio durante la ceremonia; una página falsa alojada en otro dominio no puede obtener del autenticador una respuesta válida para el RP ID legítimo. Además, el servidor comprueba el origen esperado, el RP ID, el desafío y la firma. Por eso, copiar la pantalla de inicio de sesión o reenviar una respuesta de otro origen no basta para autenticarse en el sitio real. Esta vinculación entre credencial y dominio se conoce como vinculación al verificador y reduce el riesgo de phishing [1], [3].

La protección exige una verificación correcta en el servidor: no se deben aceptar orígenes, RP ID ni desafíos arbitrarios. La aplicación debe usar un contexto seguro (HTTPS; `localhost` es válido para desarrollo). WebAuthn no evita por sí solo el malware o código malicioso en el origen legítimo, el robo de una sesión ya iniciada, el compromiso del dispositivo ni los mecanismos alternativos débiles. Si el RP ID abarca subdominios, también deben protegerse esos subdominios [1], [3].

## Relación con la demostración

En este apartado se conectan los conceptos con las rutas y verificaciones presentes en el prototipo del taller.

El prototipo configura `localhost` como RP ID y `http://localhost:3000` como origen esperado. Las verificaciones de registro e inicio de sesión comparan la respuesta con el desafío guardado y esos valores esperados. La política de acceso contextual de `/api/access/data` es una demostración separada: aplica señales simuladas después del inicio de sesión y no sustituye la autenticación criptográfica de WebAuthn ni constituye un control listo para producción [4].

## Referencias

[1] World Wide Web Consortium (W3C), “Web Authentication: An API for accessing Public Key Credentials—Level 3,” W3C Recommendation, Aug. 25, 2026. [En línea]. Disponible: https://www.w3.org/TR/webauthn-3/. [Accedido: 2-dic-2026].

[2] FIDO Alliance, “Client to Authenticator Protocol (CTAP),” FIDO2 CTAP 2.3 Proposed Standard, Feb. 26, 2026. [En línea]. Disponible: https://fidoalliance.org/specs/fido-v2.3-ps-20260226/fido-client-to-authenticator-protocol-v2.3-ps-20260226.html. [Accedido: 2-dic-2026].

[3] National Institute of Standards and Technology, “Digital Identity Guidelines: Authentication and Authenticator Management,” NIST Special Publication 800-63B, Rev. 4, Aug. 26, 2025. [En línea]. Disponible: https://pages.nist.gov/800-63-4/sp800-63b.html. [Accedido: 2-dic-2026].

[4] ShadyNico, “passwordless-zero-trust: implementación de autenticación passwordless bajo arquitectura Zero Trust,” repositorio de código fuente, GitHub. [En línea]. Disponible: https://github.com/ShadyNico/passwordless-zero-trust/tree/codex/docs-webauthn-phishing. [Accedido: 2-dic-2026].
