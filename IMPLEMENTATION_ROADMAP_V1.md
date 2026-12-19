# IMPLEMENTATION_ROADMAP_V1 — Storybook Interactivo

> **Estado:** Aprobado para ejecución · **Repositorio:** `https://github.com/GFUENTES97/storybook.git`
> **Backlog en Trello:** `https://trello.com/b/MXHobaop/storybook-roadmap-backlog`
> **Infraestructura compartida:** ver [INFRA.md](./INFRA.md)

---

## 1. Resumen ejecutivo de V1

Construir una aplicación web **responsive en español con estética oscura tipo galería fotográfica**, cuidada por igual en **móvil y escritorio** tanto en la **vista de edición** como en la **vista de presentación**.

- **Stack:** React + TypeScript (Vite, Tailwind CSS, `@dnd-kit`, MapLibre GL JS + OpenFreeMap Dark, `exifr`, `heic-to`) + Python 3.12 (FastAPI, SQLAlchemy 2, Alembic, `boto3`) + **SQLite (modo WAL)**.
- **Almacenamiento:** Cloudflare R2 (`storybook-storage`, `WEUR`, `r2.dev` público) solo con variantes WebP (`thumb` ~400 px y `display` ~1800 px), con prefijos aislados `prod/` y `pre/` y CORS configurado.
- **Arquitectura clave:**
  - **1 contenedor ligero por entorno** (`storybook` `mem_limit: 320m` y `storybook-pre` `mem_limit: 256m`) detrás del `gastos-caddy-1` existente en la red `gastos_default`.
  - **Registro de módulos extensible (`MODULE_REGISTRY`)** en backend (Pydantic discriminado) y frontend para añadir nuevos módulos en V2 sin refactorizar.
  - **Borrador autoguardado (`MODULES`) vs Versión publicada congelada (`published_snapshot`)** actualizada solo al pulsar **Publicar**.
  - **Biblioteca global por usuario** (cuota inicial `1 GB`), compatible con **Android y `.HEIC` (iPhone/Mac)**, extrayendo `taken_at` y **GPS EXIF de todas las fotos**.
  - **Backups diarios cifrados (AES-256) de SQLite hacia Cloudflare R2**.

---

## 2. Principios de ejecución y reglas de calidad

1. **Paridad móvil + escritorio desde el primer componente:** controles táctiles ≥44×44 px, *drag handle* dedicado para no romper el scroll en móvil y *bottom sheets* en pantallas pequeñas para pines y mapas.
2. **Privacidad estricta:**
   - Registro cerrado por código de invitación del admin; reseteo de contraseñas vía enlace temporal de un solo uso generado por el admin (sin SMTP).
   - Las coordenadas GPS de las fotos nunca se exponen en la API pública salvo dentro de los módulos de mapa donde el autor las incluya explícitamente.
3. **Convivencia segura en VPS IONOS (`1.8 GiB` RAM):**
   - Respetar al pie de la letra [INFRA.md](./INFRA.md).
   - Nunca compilar `prod` y `pre` a la vez en el VPS; construir bundle frontend en local o limitar Node (`NODE_OPTIONS=--max-old-space-size=512`).
   - Replicar siempre los bloques de `Caddyfile` en el repositorio de `gastos`.
4. **Cierre por fase:** cada fase concluye con pruebas automatizadas (`pytest`, `tsc --noEmit`) y una verificación funcional antes de pasar a la siguiente.

---

## 3. Plan detallado por fases

### Fase 0 · Cimientos, Repositorio y Cloudflare R2
*Objetivo: base de código limpia, entorno local fluido y conectividad/CORS reales verificados con R2.*

- **`F0-1` Inicialización de repositorio y estructura monorepo** `[Backend]` `[Frontend]` `[Infra & R2]`
  - Conectar con `https://github.com/GFUENTES97/storybook.git`, limpiar contenido heredado y hacer primer commit limpio (manteniendo `.env` fuera de Git vía `.gitignore`).
  - Crear esqueleto `backend/` (`pyproject.toml`, `ruff`, `pytest`) y `frontend/` (Vite + React + TypeScript + Tailwind CSS con tokens de tema oscuro tipo galería fotográfica e interfaz en español).
  - Configurar proxy `/api` en `vite.config.ts` para desarrollo local sin CORS.
  - **Criterio de aceptación:** `pytest` y `npm run build` pasan en limpio; `git status` no incluye `.env`.

- **`F0-2` Core Backend: FastAPI + SQLite (WAL) + Alembic** `[Backend]`
  - Configuración centralizada por variables de entorno (`pydantic-settings`), soporte `APP_ENV` (`local` | `pre` | `prod`) y `R2_KEY_PREFIX`.
  - Conexión SQLAlchemy 2 a SQLite con pragmas obligatorios (`journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`).
  - Configurar Alembic + endpoint `GET /api/health` (verifica conectividad BD y devuelve entorno/versión).
  - **Criterio de aceptación:** `GET /api/health` responde `200 OK` y la primera migración vacía aplica y revierte sin errores.

- **`F0-3` Cliente Cloudflare R2 y configuración automatizada de CORS** `[Backend]` `[Infra & R2]`
  - Servicio `r2.py` (`boto3` apuntando al endpoint EU `WEUR` y bucket `storybook-storage`, aislando claves por `{R2_KEY_PREFIX}/variants/{user_id}/{asset_id}/...`).
  - Script `backend/scripts/configure_r2_cors.py` que aplica CORS en `storybook-storage` permitiendo `PUT`, `GET`, `HEAD` desde `http://localhost:5173`, `https://storybook-pre.82-223-165-15.sslip.io` y `https://storybook.82-223-165-15.sslip.io`.
  - Test de integración manual/script de humo que genera una URL prefirmada, sube un objeto de prueba, verifica lectura vía `R2_PUBLIC_BASE_URL` y lo elimina.
  - **Criterio de aceptación:** CORS aplicado en R2 y ciclo subir → leer público → borrar verificado sin errores.

---

### Fase 1 · Autenticación por Invitación, Admin y Cuotas
*Objetivo: acceso cerrado, seguro y administrable sin servidor de correo SMTP.*

- **`F1-1` Modelos de Auth, seguridad y CLI `create-admin`** `[Backend]` `[Seguridad]`
  - Tablas `users` (`storage_quota_bytes` por defecto `1_073_741_824` = 1 GB), `sessions` (hash SHA-256 de token opaco), `invitations` (código único, cuota asignada, caducidad, `used_by`) y `password_reset_tokens` (un solo uso, 24 h).
  - Hash de contraseñas con **Argon2** (`argon2-cffi`), cookies `HttpOnly` / `Secure` (en HTTPS) / `SameSite=Lax` y middleware de validación CSRF por cabecera `Origin` en métodos mutadores.
  - Comando CLI `python -m app.cli create-admin` (idempotente) para crear la cuenta administradora inicial.
  - **Criterio de aceptación:** tests `pytest` cubren login, sesión inválida/expirada, CSRF rechazado y creación de admin.

- **`F1-2` Endpoints y pantallas de Login, Registro por invitación y Reset de contraseña** `[Backend]` `[Frontend]` `[UX / Diseño]` `[Seguridad]`
  - Endpoints: `POST /api/auth/register` (exige código de invitación válido), `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/reset-password` (canjea token temporal generado por el admin).
  - Pantallas en español con estética oscura elegante (móvil + escritorio): `/login`, `/registro?code=...` y `/restablecer-contrasena?token=...`.
  - **Criterio de aceptación:** un usuario no puede registrarse sin invitación válida; un código usado o caducado devuelve error claro; el enlace de reseteo funciona una sola vez.

- **`F1-3` Panel de Administración (Invitaciones, Cuotas y Reseteo)** `[Backend]` `[Frontend]` `[Seguridad]`
  - Endpoints protegidos (`role == "admin"`): crear/listar/revocar invitaciones (con cuota configurable, default `1 GB`), listar usuarios con uso/cuota en MB/GB, modificar cuota o activar/desactivar cuenta, y generar enlace temporal de reseteo de contraseña (botón "Copiar enlace").
  - Vista `/admin` limpia y usable en móvil y escritorio.
  - **Criterio de aceptación:** un usuario estándar recibe `403` en `/api/admin/*`; el admin crea una invitación, registra un usuario de test y le ajusta la cuota correctamente.

---

### Fase 2 · Biblioteca Global de Fotos (Android + `.HEIC`, EXIF GPS y R2)
*Objetivo: pipeline de imágenes rápido, barato, universal y listo para alimentar mapas y múltiples storybooks.*

- **`F2-1` Procesado de imágenes en cliente: EXIF GPS + `.HEIC` + WebP** `[Frontend]` `[Mapas]`
  - Módulo `frontend/src/lib/imageProcessor.ts`:
    1. Lee EXIF del archivo original con `exifr` (`taken_at`, `gps_lat`, `gps_lng`, orientación, cámara) de JPEG, Android y `.HEIC`/`.HEIF`.
    2. Si el archivo es `.heic`/`.heif` y el navegador no lo decodifica nativamente, carga bajo demanda (*lazy-load*) `heic-to` (`libheif` WASM).
    3. Genera en `<canvas>` / `OffscreenCanvas` 2 variantes WebP respetando orientación EXIF: `thumb` (máx. 400 px) y `display` (máx. 1800 px, calidad ~0.84).
    4. Procesa lotes con cola de concurrencia acotada (**2–3 fotos simultáneas**) para evitar picos de RAM en móviles.
  - **Criterio de aceptación:** fotos JPEG de Android y `.HEIC` de iPhone se procesan correctamente en Chrome/Safari/móvil extrayendo GPS y generando ambos WebP (<350 KB típicos).

- **`F2-2` API de Biblioteca Global, Cuotas estrictas y Borrado Seguro** `[Backend]` `[Infra & R2]` `[Seguridad]`
  - Modelo `media_assets` (`id`, `owner_id`, `status`, `original_filename`, `thumb_key`, `display_key`, `original_key` nullable para V2, `thumb_bytes`, `display_bytes`, `original_bytes` nullable, `width`, `height`, `taken_at`, `gps_lat`, `gps_lng`, `tags`, `exif_metadata`, `deleted_at`).
  - `POST /api/media/presign`: valida cuota (`storage_used_bytes + thumb_bytes + display_bytes <= storage_quota_bytes`) y devuelve URLs `PUT` firmadas con `Content-Length` y `Cache-Control: public, max-age=31536000, immutable`.
  - `POST /api/media/{id}/confirm`: marca `ready` y consolida `storage_used_bytes` de forma atómica.
  - `GET /api/media`: paginación + filtros por `tag`, `has_gps` (`true`/`false`), orden por `taken_at` o `created_at` y búsqueda por nombre/etiqueta.
  - `PATCH /api/media/{id}`: editar `tags`, `gps_lat`, `gps_lng`, `taken_at` (permite geolocalizar fotos de WhatsApp).
  - `GET /api/media/{id}/usage` y `DELETE /api/media/{id}`: informa si la foto está referenciada en borradores o `published_snapshot`; aplica *soft delete* (30 días) y descuenta cuota; tarea periódica purga `pending` >24 h y `deleted` >30 días en R2.
  - **Criterio de aceptación:** tests `pytest` verifican bloqueo al superar `1 GB`, aislamiento entre usuarios y detección de referencias antes de borrar.

- **`F2-3` UI de Biblioteca Global (móvil + escritorio)** `[Frontend]` `[UX / Diseño]`
  - Vista `/biblioteca` en tema oscuro: zona de subida en lote (arrastrar o selector múltiple móvil) con campo de **etiquetas del lote** antes/durante la subida y barra de progreso por foto.
  - Barra visual de cuota consumida (`X MB / 1 GB`).
  - Cuadrícula responsive con insignias discretas de GPS, filtros por etiquetas, fecha y *"Con GPS / Sin GPS"*.
  - Modal/*bottom sheet* de detalle de foto para editar etiquetas, ver/asignar ubicación en un mini-mapa (o buscador Photon) y borrar con aviso de uso.
  - **Criterio de aceptación:** subir 15+ fotos mezclando JPEG y HEIC con etiqueta de lote, filtrarlas por GPS y editar la ubicación de una foto sin GPS funciona fluido en móvil y escritorio.

---

### Fase 3 · Arquitectura Extensible de Módulos, Borrador Autoguardado y Publicación
*Objetivo: esqueleto sólido del editor modular que haga trivial añadir nuevos bloques en el futuro.*

- **`F3-1` Modelos de Storybook + `MODULE_REGISTRY` extensible (Backend y Frontend)** `[Backend]` `[Frontend]`
  - Modelos `storybooks` (`draft_version`, `published_version`, `published_snapshot`, `published_at`, `theme_config`, `cover_media_id`), `modules` (`id`, `storybook_id`, `type`, `position`, `content`) y `share_links` (`token`, `is_active`, `expires_at`).
  - Backend: esquemas Pydantic v2 con unión discriminada por `type` + `MODULE_REGISTRY` centralizado para validación, extracción de `media_id` referenciados y saneamiento público.
  - Frontend: `frontend/src/modules/registry.ts` con contrato `ModuleDefinition<T>` (`type`, `label`, `icon`, `createDefault`, `EditorComponent`, `PresentationComponent`, `extractMediaIds`).
  - **Criterio de aceptación:** añadir un módulo ficticio de prueba requiere solo registrar una definición sin tocar el bucle del editor ni del renderizador.

- **`F3-2` API de Storybooks, Autoguardado de Borrador y Publicación (`published_snapshot`)** `[Backend]`
  - CRUD de *storybooks*, creación/edición/borrado/reordenación atómica de módulos (`PUT /api/storybooks/{id}/modules/reorder`), incrementando `draft_version` en cada cambio.
  - `POST /api/storybooks/{id}/publish`: construye y guarda `published_snapshot` (título, subtítulo, portada, tema y módulos ordenados con copia limpia de configuración), igualando `published_version = draft_version` y actualizando `published_at`.
  - **Criterio de aceptación:** editar un borrador tras publicar no modifica `published_snapshot` hasta volver a llamar a `/publish`; cubierto por tests `pytest`.

- **`F3-3` Dashboard de Storybooks y Esqueleto del Editor (móvil + escritorio)** `[Frontend]` `[UX / Diseño]`
  - Vista `/` (Dashboard): tarjetas visuales oscuras de tus *storybooks* con portada, estado (*Borrador* / *Cambios sin publicar* / *Publicado*) y botón *Nuevo storybook*.
  - Vista `/editar/:id`:
    - Editor de **Portada** (título, subtítulo, fecha/ubicación, selector de foto de portada desde biblioteca global).
    - **Autoguardado con debounce (~800 ms)** + indicador de estado (*Guardando…* / *Borrador guardado* / *Cambios sin publicar*).
    - Botón destacado **"Publicar"**, botón **"Vista previa"** (del borrador) y botón **"Compartir"**.
    - Reordenación con `@dnd-kit` usando `PointerSensor` + `TouchSensor` en un **drag handle dedicado** + botones accesibles Subir/Bajar en cada bloque.
    - Menú **"Añadir módulo"** extensible (alimentado directamente desde `MODULE_REGISTRY`) y barra fija inferior/superior cómoda en móvil.
  - **Criterio de aceptación:** reordenar y editar módulos con autoguardado funciona sin conflictos con el scroll táctil en móvil.

---

### Fase 4 · Módulos V1: Texto, Foto con Pines Interactivos y Galerías
*Objetivo: experiencia narrativa y fotográfica rica en tema oscuro.*

- **`F4-1` Módulo Texto / Narrativa** `[Frontend]` `[UX / Diseño]`
  - Variantes de estilo dentro del módulo: **Capítulo / Encabezado de sección**, **Párrafo editorial** (formato ligero: negrita, cursiva, enlaces, listas), **Cita destacada**, **Tarjeta de nota** y **Separador visual**.
  - Renderizado tipográfico limpio con buen ritmo de lectura en móvil y escritorio.
  - **Criterio de aceptación:** se crea, edita, autoguarda y previsualiza con estética editorial coherente en ambos tamaños de pantalla.

- **`F4-2` Módulo Foto Destacada + Pines Interactivos** `[Frontend]` `[UX / Diseño]`
  - Selector de foto desde la biblioteca global (modal/*bottom sheet* con filtros por etiquetas y búsqueda).
  - Layouts seleccionables: *Ancho completo*, *Centrado editorial*, *Foto + texto a la izquierda*, *Foto + texto a la derecha* (apilado limpiamente en móvil).
  - **Editor de pines interactivos:** pulsar/hacer clic sobre la foto añade un pin en `(x_pct, y_pct)` (0–100 %); permite arrastrar/reubicar pines y editar título + nota en panel lateral (escritorio) o *bottom sheet* (móvil).
  - **Vista presentación:** pines discretos y pulsantes (objetivo táctil ≥44 px) que abren una tarjeta flotante/drawer limpia sin salirse de la pantalla.
  - **Criterio de aceptación:** las coordenadas porcentuales mantienen la posición exacta del pin al cambiar el tamaño de pantalla entre móvil y monitor ancho.

- **`F4-3` Módulo Galería / Agrupación de Fotos + Lightbox** `[Frontend]` `[UX / Diseño]`
  - Selección múltiple desde la biblioteca global y reordenación de las fotos dentro de la galería.
  - Layouts: **Cuadrícula**, **Mosaico / Collage** y **Carrusel horizontal** (con swipe táctil en móvil), cada foto con pie de foto y soporte opcional de pines interactivos.
  - **Lightbox a pantalla completa** en tema oscuro con navegación por teclado, flechas y swipe móvil, mostrando pie de foto y pines.
  - **Criterio de aceptación:** galerías de 2 a 20+ fotos cargan rápido usando `thumb` en la vista previa y `display` en el lightbox.

---

### Fase 5 · Mapas Vectoriales Oscuros y Recorrido Automático EXIF GPS
*Objetivo: mapas con interfaz cuidada tipo galería y máximo aprovechamiento del GPS de las fotos.*

- **`F5-1` Visor de Mapa Vectorial (MapLibre GL JS + OpenFreeMap Dark)** `[Frontend]` `[Mapas]` `[UX / Diseño]`
  - Componente reutilizable con `maplibre-gl` y estilo predeterminado `https://tiles.openfreemap.org/styles/dark` (selector opcional `liberty` / `positron`).
  - Marcadores HTML personalizados con **miniatura circular/redondeada de la foto** (o pin numerado minimalista) y popup oscuro enriquecido con foto, título y descripción.
  - Capa GeoJSON opcional de **línea de ruta** conectando los pines ordenados y auto-ajuste de encuadre (`fitBounds`) con margen cómodo.
  - Manejo correcto del scroll móvil (evitar secuestro accidental del scroll vertical al pasar por encima del mapa, p. ej. botón "Interactuar con el mapa" o gesto con dos dedos en móvil).
  - **Criterio de aceptación:** el mapa renderiza nítido y fluido en móvil y escritorio sin API keys y sin bloquear el scroll de la historia.

- **`F5-2` Editor de Mapas: Buscador Photon, Pines Manuales y Enlace Pin ↔ Módulo** `[Frontend]` `[Mapas]`
  - Añadir pines de 3 formas: eligiendo fotos geolocalizadas de la biblioteca, buscando un lugar en **Photon** (`photon.komoot.io/api/`) o tocando directamente en el mapa.
  - Editar título, descripción, foto asociada, orden de parada, activar/desactivar línea de ruta y **vincular un pin a cualquier módulo del *storybook*** (`target_module_id`).
  - En vista de presentación, el popup del pin vinculado muestra botón *"Ver en la historia"* que realiza *smooth scroll* al bloque destino y lo resalta brevemente.
  - **Criterio de aceptación:** editor usable en móvil (*bottom sheet* colapsable) y escritorio; el salto pin ↔ módulo funciona exactamente tras publicar.

- **`F5-3` Generador de Recorrido Automático en 1 Clic** `[Frontend]` `[Backend]` `[Mapas]`
  - Acción **"Generar recorrido automático desde las fotos del storybook"** al añadir o actualizar un módulo de mapa.
  - Recolecta automáticamente todas las fotos con `gps_lat`/`gps_lng` presentes en portada, fotos destacadas y galerías del borrador actual.
  - Permite elegir orden **cronológico (`taken_at`)** o **narrativo (orden de módulos)**, auto-vincula cada pin a su módulo origen (`target_module_id`), activa la línea de ruta y permite retocar/quitar paradas después.
  - **Criterio de aceptación:** en un storybook con fotos Android/iPhone con GPS, el recorrido completo se genera y dibuja en 1 clic sin configuración manual.

---

### Fase 6 · Vista de Presentación, Compartición, Backups R2 y Despliegue (Pre + Prod)
*Objetivo: experiencia de lectura impecable para padres/amigos, backups cifrados en R2 y despliegue seguro junto a `gastos`.*

- **`F6-1` Compartición por Enlace Privado y Vista de Presentación Pública** `[Backend]` `[Frontend]` `[Seguridad]` `[UX / Diseño]`
  - Endpoints: crear/listar/revocar `share_links` (token 32 bytes base64url) y endpoint público `GET /api/share/{token}` que devuelve **únicamente `published_snapshot`** + URLs públicas de las variantes usadas (ocultando cualquier dato privado y cualquier GPS de fotos que no estén en un módulo de mapa).
  - Cabecera HTTP `X-Robots-Tag: noindex, nofollow` y `<meta name="robots" content="noindex, nofollow">`.
  - Ruta `/s/:token`: experiencia editorial oscura de scroll vertical, índice flotante discreto de capítulos (si hay módulos de capítulo), lightbox, pines interactivos y mapas con saltos suaves; mensaje amable si el enlace fue revocado o el storybook aún no está publicado.
  - **Criterio de aceptación:** abrir `/s/:token` en modo incógnito en móvil muestra la versión publicada sin pedir login; revocar el enlace devuelve 404 inmediatamente; editar el borrador no afecta al enlace hasta pulsar Publicar.

- **`F6-2` Empaquetado Docker (Prod + Pre) y Backups Cifrados de SQLite a R2** `[Infra & R2]` `[Seguridad]`
  - `Dockerfile` multi-stage ligero (`node:22-alpine` con `NODE_OPTIONS=--max-old-space-size=512` → `python:3.12-slim` ejecutando con `uid=1000` y FastAPI sirviendo API + SPA compilada).
  - `docker-compose.yml` parametrizado para **Prod** (`storybook`, `mem_limit: 320m`, 1–2 workers, `/home/deploy/storybook/data`) y **Pre** (`storybook-pre`, `mem_limit: 256m`, **1 worker**, `/home/deploy/storybook-pre/data`), usando `expose: ["8000"]`, red externa `gastos_default` y rotación de logs (`10m` x 3).
  - Script `backend/scripts/backup_sqlite_to_r2.py` + `restore_sqlite_from_r2.py`: copia online consistente con `sqlite3.Connection.backup()`, compresión `gzip`, **cifrado AES-256** (`BACKUP_ENCRYPTION_KEY`) y subida diaria a R2 (bucket privado `storybook-backups` recomendado, con retención 30 días) + prueba de restauración en local.
  - **Criterio de aceptación:** la imagen corre con <120 MB RAM en reposo y una restauración completa desde un backup cifrado de R2 levanta la app con todos los datos intactos.

- **`F6-3` Despliegue en VPS IONOS (Pre → Prod) y Verificación de Convivencia** `[Infra & R2]`
  - Desplegar primero en `/home/deploy/storybook-pre` (`storybook-pre.82-223-165-15.sslip.io`), configurar cron de backup y validar flujo completo en móvil y ordenador real.
  - Añadir bloques `storybook` y `storybook-pre` a `/opt/gastos/Caddyfile` **y replicarlos en el repositorio de `gastos`** (evitando borrado por `rsync --delete`), recargar Caddy sin cortes (`caddy reload`).
  - Desplegar en `/home/deploy/storybook` (`storybook.82-223-165-15.sslip.io`), crear usuario admin de producción y confirmar que `gastos`, `gastos-pre`, `storybook-pre` y `storybook` conviven con margen holgado de RAM (`docker stats`).
  - **Criterio de aceptación:** HTTPS válido en ambos subdominios, subida de fotos a R2 en `pre/` y `prod/` aisladas, `gastos` intacto y consumo total del VPS saludable.

---

## 4. Backlog Post-V1 (Fuera de alcance inicial)

Registrado en Trello (`🚀 Post-V1 / Ideas futuras`) para no sobrecargar la V1:
1. **Copia de originales RAW / tamaño natural (Fase 2):** segundo bucket privado en R2 (`storybook-originals`) aprovechando columnas `original_key`/`original_bytes` ya presentes en BD + descarga temporal para el dueño.
2. **Importación desde Google Photos Picker API:** selector oficial de Google Photos como alternativa complementaria a la subida directa.
3. **Extras de compartición:** contraseña opcional o fecha de caducidad por enlace compartido, reacciones/comentarios ligeros de familia y amigos.
4. **Nuevos tipos de módulos (vía `MODULE_REGISTRY`):** tarjeta de resumen/estadísticas del viaje, comparador antes/después, audio/enlaces incrustados.
5. **Dominio propio en Cloudflare + Custom Domain R2:** sustituir `sslip.io` y `r2.dev` por dominio propio con caché CDN avanzada (sin cambios de código).
6. **Exportación offline / PDF** del storybook publicado.
