# Chat contextual · Práctica 3.5

Interfaz y controlador de los pasos24–28 implementados y probados localmente, adaptados de la organización HTML/CSS/Bootstrap y módulos JavaScript de `webapp-automatizacion-ia` (práctica3.4). Se conserva su favicon y el nombre Asistente académico TIC. El contrato de3.4 no se reutiliza: la práctica3.5 necesita acciones, conversaciones y request_id.

El servicio DEMO está habilitado con autorización del usuario. El Chat utiliza n8n para listar, crear, seleccionar y enviar. Conserva borradores por conversación solo en memoria, confirma la respuesta contra el historial guardado y ofrece Consultar estado tras un resultado incierto. La cuota del servicio es de50 preguntas nuevas por día UTC y la salida del modelo tiene un máximo de400 tokens. La separación real entre dos capacidades y el archivado se verificaron en la actualización44.

Repositorio: [Metrasta214/pc35-chat](https://github.com/Metrasta214/pc35-chat). Las rutas `../evidencias/`, `../frontend_checks/` y las referencias al backend/n8n describen el workspace de la práctica; esos archivos de verificación no se publican en este repositorio.

## Herramientas del historial

La actualización50 adapta funciones observadas en la [referencia de Neffex010](https://github.com/Neffex010/pc35-chat), con implementación propia y el diseño blanco/azul del proyecto. La búsqueda filtra títulos y temas sin distinguir acentos o mayúsculas; no cambia la conversación activa ni borra el borrador. Limpiar o Escape restaura la lista. Actualizar vuelve a consultar el historial y conserva la selección y el borrador, sin reenviar preguntas pendientes.

Copiar ID copia únicamente el UUID de la conversación activa. Exportar PDF descarga un archivo `.pdf` real desde todos los mensajes guardados de la conversación activa, ordenados por fecha/ID. Incluye título, tema, fechas UTC, roles y páginas numeradas; presenta código monoespaciado con sangría, ajuste de líneas largas y continuación entre páginas. No incluye borradores, cookies ni credenciales. Solo aparece habilitado con historial cargado. La descarga es local y no se sube a ningún servicio. Los enlaces Monitor y Repositorio abren los recursos propios del proyecto.

La apariencia inicial es Claro, con blanco y azul. Oscuro y Sistema son opciones voluntarias; se recuerda únicamente esa preferencia en `pc35.appearance.v1` de localStorage. El historial sigue dependiendo de la cookie del navegador y la validación del servidor. Atajos: Ctrl/Cmd+K abre la búsqueda; Ctrl/Cmd+Shift+O prepara una conversación nueva. El redactor crece con el texto hasta24% de la altura de pantalla.

## Archivos

| Archivo | Función |
| --- | --- |
| `index.html` | HTML5 semántico, aviso DEMO, áreas de historial/mensajes y formulario preparado |
| `css/styles.css` | Diseño adaptable, contraste, foco de teclado y reducción de movimiento |
| `js/browser-identity.js` | Cookie de acceso anónimo por navegador |
| `js/config.js` | Configuración pública del Webhook n8n, sin claves de servidor |
| `js/api.js` | Transporte Fetch/async-await hacia n8n, timeout y errores seguros, sin reintentos |
| `js/app.js` | Entrada ES module, formularios, foco, borradores por chat y conexión del controlador con la vista |
| `js/chat-controller.js` | CRUD, exclusión de doble envío, RID persistido antes de POST y recuperación sin generar de nuevo |
| `js/chat-ui.js` | Presentación segura de conversaciones, mensajes por rol, carga, errores y selección |
| `js/format.js` | Orden UTC con microsegundos/ID, hora local y límites Unicode |
| `js/chat-tools.js` | Filtro local y exportación Markdown desde el historial guardado |
| `js/appearance.js` | Apariencia opcional, aplicada antes del primer pintado |
| `assets/favicon.svg` | Identidad reutilizada de la práctica 3.4 |
| `assets/vendor/` | Bootstrap 5.3.9 local, checksum y licencia |
| `.gitignore`, `.nojekyll` | Exclusiones y preparación para GitHub Pages |

## Abrir localmente

Desde esta carpeta:

```powershell
python -m http.server 8240 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8240/` para revisar la estructura. Los módulos necesitan un servidor HTTP; no abrir como `file://`. El servicio real admite el origen de GitHub Pages: usa [la página publicada](https://metrasta214.github.io/pc35-chat/) para conversar. Las pruebas locales con API sintética están fuera de este repositorio. Detén el servidor con Ctrl+C al terminar. No se necesitan claves de servidor en el navegador.

Un **módulo ES** separa responsabilidades mediante import/export. **Fetch** realiza solicitudes HTTP; **async/await** permite esperar sus respuestas sin bloquear la página. Bootstrap aporta estilos base y componentes de formulario; CSS propio organiza el espacio conversacional.

## Conexión pública DEMO

`CHAT_CONFIG.enabled=true` conecta exclusivamente con `https://alvaromm.app.n8n.cloud/webhook/pc35-chat-demo`. El navegador no necesita claves ni acceso directo a Lambda, MySQL u OpenAI. El controlador genera un UUID una sola vez por envío y guarda previamente solo conversation_id/request_id en `pc35.pending.v1`. La selección opcional se recuerda en `pc35.active.v1`; no se guardan preguntas ni respuestas en el navegador. Si falla el almacenamiento, se aborta antes del POST que podría generar una respuesta. El transporte no reintenta automáticamente. Para cerrar la demostración, despublicar el workflow n8n; el cliente también permite modo local con enabledfalse.

Una respuesta completada se muestra únicamente después de contrastar su ID, texto, rol, estado y fecha UTC con el historial recuperado. Un timeout conserva el RID y permite consultar el estado; un GET404 incierto no autoriza generar de nuevo. La cuota previa a insertar se distingue de un fallo429 del proveedor. Los mensajes, títulos y errores se presentan como texto.

El historial nuevo se separa por navegador mediante la cookie `pc35_browser_v1` (256 bits aleatorios, Secure, SameSite=Strict, Path=/pc35-chat/, 14 días). La cookie permite acceder al historial sin login: compartirla equivale a compartir ese acceso. Al borrarla, expirar o cambiar de navegador se pierde el acceso; no existe recuperación entre dispositivos. El servidor guarda solo su SHA-256 en el catálogo de usuarios, valida propietario en lectura, turnos y archivado, y limita su lectura en el Monitor a la misma capacidad del navegador. Las consultas sin capacidad conservan únicamente el historial público DEMO101. Sus estadísticas siguen siendo agregadas. Los chats antiguos DEMO101 no se asignan automáticamente a un visitante. Se permiten únicamente datos ficticios.

Cada conversación tiene un control Borrar y un diálogo de confirmación. La acción realiza un archivado (`estado=archivada`) y la quita del historial; no destruye los mensajes SQL. Se rechaza mientras haya una pregunta pendiente. Adenda solicitada por el usuario: Webhook `eliminar_conversacion` y ruta interna protegida `DELETE /conversations/{id}`. El cuerpo exitoso de `/complete` y su limitación para errores OpenAI se conservan. Las ejecuciones nuevas de n8n no se guardan para evitar retener la capacidad del navegador.

## Desarrollo por etapas

1. **24:** estructura, favicon, HTML semántico, Bootstrap local y módulos preparados; verificar recursos y apertura local.
2. **25:** completar panel, selección de tema, mensajes por rol, spinner, fecha y errores accesibles.
3. **26–27:** conectar n8n y recuperar/crear conversaciones reales desde RDS.
4. **28:** enviar turnos y recuperar estado con el mismo request_id tras incertidumbre.
5. **29–30:** publicar en GitHub Pages y probar conversaciones completas.

La publicación inicial se comprobó con el servicio desactivado. El29nov2026 se autorizó su activación después de desplegar la cuota y WSS. Las pruebas reales desde Pages se registran aparte de los ejemplos sintéticos; no presentar esos ejemplos como respuestas OpenAI ni escrituras RDS.

## Comprobación del paso 24

Verificar todos los recursos locales, carga de módulos, ausencia de llamadas externas al iniciar, estado pendiente, formulario desactivado y apertura/cierre del diálogo con teclado. Revisar escritorio y 375 px sin desplazamiento horizontal. Guardar evidencia sin presentar la base como una conversación real.

Si se ven archivos sin estilos, revisa que el servidor tenga esta carpeta como raíz. Si el navegador bloquea módulos, usa HTTP local. Si el servicio permanece pendiente, ese es el estado esperado en este hito: no reactivar ni publicar n8n para resolverlo.

La comprobación histórica del paso24 se completó el29nov2026 y está en `../evidencias/24_frontend_base.json`. El paso25 añadió validación de borradores/preguntas, lista y mensajes seguros, estado, horas, spinner y errores. Pasaron ocho pruebas de formato y pruebas de navegador de componentes con datos sintéticos marcados; ver `../evidencias/25_interfaz_chat.json`.

Los ejemplos de `../frontend_checks/` son pruebas separadas y rotuladas, sin n8n/IA/RDS, y no deben copiarse al repositorio público del Chat. Para comprobarlos, sirve la carpeta superior `practica_3_5` y abre `/frontend_checks/`; el recorrido de la aplicación completa está en `/frontend_checks/integration.html`. El Chat normal está en `/chat/`.

El29nov2026 el recorrido de navegador aprobó19 comprobaciones de integración sintética, incluidos doble envío, timeout, recarga, cuota, foco y confirmación contra historial. También aprobaron71 pruebas Node de controlador/formato/n8n. A375px, el documento del iframe midió360px de ancho y360px de scroll, sin desbordamiento. Evidencia: `../evidencias/26_28_chat_local.json`.

## Sincronización con el Monitor (actualización52)

La cookie original se conserva y se sincroniza con `pc35_browser_shared_v1` (Path=/, Secure, SameSite=Strict, 14 días) para los dos sitios del mismo origen. `monitor-session.html` permite migrar sesiones existentes al abrir el Monitor sin copiar tokens. No envía la capacidad por postMessage. BroadcastChannel avisa de cambios sin incluir mensajes, identificadores ni secretos. Borrar solo una de las dos cookies permite recuperar la misma sesión desde la otra; para cerrar ese acceso se deben borrar ambas o los datos del sitio.

## Exportación PDF (actualización53)

Se genera localmente con jsPDF4.2.1 y fuentes Noto embebidas, cargados al exportar desde assets/vendor/pdf. No se envían conversaciones a un servicio de PDF ni se genera una nueva respuesta. Los recursos públicos se consultan sin cookies. Se validan identidad de conversación, orden y duplicados antes de exportar; se excluye el borrador. La CSP admite self para cargar esas tipografías. El botón informa preparación, evita dobles descargas y permite reintentar tras un fallo. Los símbolos sin glifo se representan explícitamente como [U+XXXX], con una nota en el documento.

Dependencias oficiales y licencias: [jsPDF](https://github.com/parallax/jsPDF/releases/tag/v4.2.1), MIT; [Noto](https://github.com/notofonts/noto-fonts), SIL OFL. Sus bytes, fuentes y SHA256 están fijados en assets/vendor/pdf/MANIFEST.json. No se ejecuta HTML de los mensajes para crear el PDF.
