# Chat contextual · Práctica 3.5

Interfaz y controlador de los pasos24–28 implementados y probados localmente, adaptados de la organización HTML/CSS/Bootstrap y módulos JavaScript de `webapp-automatizacion-ia` (práctica3.4). Se conserva su favicon y el nombre Asistente académico TIC. El contrato de3.4 no se reutiliza: la práctica3.5 necesita acciones, conversaciones y request_id.

Con la configuración actual desactivada, Nueva conversación prepara un borrador local sin guardar y el Chat no llama al servicio. Al habilitar la configuración, la misma interfaz utiliza n8n para listar, crear, seleccionar y enviar. Conserva borradores por conversación solo en memoria, confirma la respuesta contra el historial guardado y ofrece Consultar estado tras un resultado incierto. Esta primera publicación contiene la interfaz con el servicio desactivado; la prueba remota y la activación de IA siguen pendientes.

Repositorio: [Metrasta214/pc35-chat](https://github.com/Metrasta214/pc35-chat). Las rutas `../evidencias/`, `../frontend_checks/` y las referencias al backend/n8n describen el workspace de la práctica; esos archivos de verificación no se publican en este repositorio.

## Archivos

| Archivo | Función |
| --- | --- |
| `index.html` | HTML5 semántico, aviso DEMO, áreas de historial/mensajes y formulario preparado |
| `css/styles.css` | Diseño adaptable, contraste, foco de teclado y reducción de movimiento |
| `js/config.js` | Configuración pública con conexión desactivada y endpoint vacío |
| `js/api.js` | Transporte Fetch/async-await hacia n8n, timeout y errores seguros, sin reintentos |
| `js/app.js` | Entrada ES module, formularios, foco, borradores por chat y conexión del controlador con la vista |
| `js/chat-controller.js` | CRUD, exclusión de doble envío, RID persistido antes de POST y recuperación sin generar de nuevo |
| `js/chat-ui.js` | Presentación segura de conversaciones, mensajes por rol, carga, errores y selección |
| `js/format.js` | Orden UTC con microsegundos/ID, hora local y límites Unicode |
| `assets/favicon.svg` | Identidad reutilizada de la práctica 3.4 |
| `assets/vendor/` | Bootstrap 5.3.9 local, checksum y licencia |
| `.gitignore`, `.nojekyll` | Exclusiones y preparación para GitHub Pages |

## Abrir localmente

Desde esta carpeta:

```powershell
python -m http.server 8240 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8240/`. Los módulos necesitan un servidor HTTP; no abrir como `file://`. Detén el servidor con Ctrl+C al terminar. No se necesita instalar paquetes, cambiar AWS ni proporcionar contraseñas. La región del backend existente sigue siendo us-east-1.

Un **módulo ES** separa responsabilidades mediante import/export. **Fetch** realiza solicitudes HTTP; **async/await** permite esperar sus respuestas sin bloquear la página. Bootstrap aporta estilos base y componentes de formulario; CSS propio organiza el espacio conversacional.

## Conexión preparada

`CHAT_CONFIG.enabled=false` y `endpoint=''` bloquean el transporte hasta completar el despliegue del servicio y autorizar su activación pública. La URL pública será únicamente el Webhook n8n de la práctica; el navegador no necesita claves ni acceso directo a Lambda, MySQL u OpenAI. El controlador genera un UUID una sola vez por envío y guarda previamente solo conversation_id/request_id en `pc35.pending.v1`. La selección opcional se recuerda en `pc35.active.v1`; no se guardan preguntas ni respuestas en el navegador. Si falla el almacenamiento, se aborta antes del POST que podría generar una respuesta. El transporte no reintenta automáticamente.

Una respuesta completada se muestra únicamente después de contrastar su ID, texto, rol, estado y fecha UTC con el historial recuperado. Un timeout conserva el RID y permite consultar el estado; un GET404 incierto no autoriza generar de nuevo. La cuota previa a insertar se distingue de un fallo429 del proveedor. Los mensajes, títulos y errores se presentan como texto.

Las conversaciones DEMO son públicas y compartidas; la página no pide login ni representa privacidad entre visitantes. Se permiten únicamente datos ficticios.

## Desarrollo por etapas

1. **24:** estructura, favicon, HTML semántico, Bootstrap local y módulos preparados; verificar recursos y apertura local.
2. **25:** completar panel, selección de tema, mensajes por rol, spinner, fecha y errores accesibles.
3. **26–27:** conectar n8n y recuperar/crear conversaciones reales desde RDS.
4. **28:** enviar turnos y recuperar estado con el mismo request_id tras incertidumbre.
5. **29–30:** publicar en GitHub Pages y probar conversaciones completas.

Esta publicación estática no acredita CRUD remoto, generación desde Pages ni CORS del servicio. Las respuestas reales guardadas en el paso23 se conservan en RDS; la conexión normal permanece desactivada hasta completar la verificación remota.

## Comprobación del paso 24

Verificar todos los recursos locales, carga de módulos, ausencia de llamadas externas al iniciar, estado pendiente, formulario desactivado y apertura/cierre del diálogo con teclado. Revisar escritorio y 375 px sin desplazamiento horizontal. Guardar evidencia sin presentar la base como una conversación real.

Si se ven archivos sin estilos, revisa que el servidor tenga esta carpeta como raíz. Si el navegador bloquea módulos, usa HTTP local. Si el servicio permanece pendiente, ese es el estado esperado en este hito: no reactivar ni publicar n8n para resolverlo.

La comprobación histórica del paso24 se completó el29nov2026 y está en `../evidencias/24_frontend_base.json`. El paso25 añadió validación de borradores/preguntas, lista y mensajes seguros, estado, horas, spinner y errores. Pasaron ocho pruebas de formato y pruebas de navegador de componentes con datos sintéticos marcados; ver `../evidencias/25_interfaz_chat.json`.

Los ejemplos de `../frontend_checks/` son pruebas separadas y rotuladas, sin n8n/IA/RDS, y no deben copiarse al repositorio público del Chat. Para comprobarlos, sirve la carpeta superior `practica_3_5` y abre `/frontend_checks/`; el recorrido de la aplicación completa está en `/frontend_checks/integration.html`. El Chat normal está en `/chat/`.

El29nov2026 el recorrido de navegador aprobó19 comprobaciones de integración sintética, incluidos doble envío, timeout, recarga, cuota, foco y confirmación contra historial. También aprobaron71 pruebas Node de controlador/formato/n8n. A375px, el documento del iframe midió360px de ancho y360px de scroll, sin desbordamiento. Evidencia: `../evidencias/26_28_chat_local.json`.
