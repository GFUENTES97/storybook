# Infraestructura compartida — VPS IONOS

Esta máquina VPS aloja múltiples aplicaciones personales compartiendo recursos y un único reverse proxy **Caddy**. Respeta estrictamente las reglas de convivencia para que ningún despliegue pise a otro.

> [!IMPORTANT]
> Este archivo está diseñado para mantenerse sincronizado entre los repositorios que conviven en el servidor (`gastos` y `storybook`). **No incluir nunca secretos ni claves API aquí.**

---

## Acceso y especificaciones del servidor

- **Host / SSH:** `ssh deploy@82.223.165.15` (clave SSH sin contraseña; `root` y contraseñas desactivados; `sudo` requiere la contraseña de `deploy`, pedirla al usuario y no guardarla).
- **Usuario:** `deploy` (`uid=1000`, `gid=1000`, grupo `docker`). Usar `uid 1000` en los contenedores que monten volúmenes locales.
- **SO:** Ubuntu 24.04.5 LTS (`x86_64`, kernel 6.8).
- **Hardware:** `2 vCPU` (AMD EPYC-Milan) · **`1.8 GiB` RAM** (~`1.0 GiB` libre antes de `storybook`) + `2.0 GiB` Swap · `77 GiB` disco (`67 GiB` libres).
- **Docker:** Docker `29.10.1` · Docker Compose `v5.8.0`.
- **Puertos abiertos en el host:** `22` (SSH), `80` (HTTP), `443/tcp` y `443/udp` (HTTPS).

---

## Registro de servicios en convivencia

| Proyecto / Servicio | Contenedor Docker | Directorio en VPS | Puerto interno (`expose`) | Dominio / URL | Notas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Proxy compartido** | `gastos-caddy-1` (`caddy:2`) | `/opt/gastos` | Host `80`, `443/tcp`, `443/udp` | Todos | Gestiona TLS (Let's Encrypt) y reverse proxy en red `gastos_default`. |
| **Gastos (Prod)** | `gastos-gastos-1` | `/opt/gastos` | `8000` | `https://82-223-165-15.sslip.io` | Nunca tocar `/opt/gastos/data/`. |
| **Gastos (Pre)** | `gastos-pre` | `/home/deploy/gastos-pre` | `8000` | `https://pre.82-223-165-15.sslip.io` | Nunca tocar `/home/deploy/gastos-pre/`. |
| **Storybook (Prod)** *(nuevo)* | `storybook` | `/home/deploy/storybook` | `8000` | `https://storybook.82-223-165-15.sslip.io` | 1 contenedor ligero: FastAPI (1–2 workers) + React SPA + SQLite WAL en `/home/deploy/storybook/data/`. Fotos en R2 (`prod/variants/...`). `mem_limit: 320m`. |
| **Storybook (Pre)** *(nuevo)* | `storybook-pre` | `/home/deploy/storybook-pre` | `8000` | `https://storybook-pre.82-223-165-15.sslip.io` | 1 contenedor ligero: FastAPI (**1 worker**) + React SPA + SQLite WAL aislada en `/home/deploy/storybook-pre/data/`. Prefijo R2 aislado (`pre/variants/...`). `mem_limit: 256m`. |

> *(Si en el futuro se añade un contenedor de base de datos o servicio adicional para `storybook`, registrar su nombre de contenedor y red interna aquí antes de desplegar.)*

---

## Reglas obligatorias de despliegue y convivencia

1. **Directorios aislados:**
   - `gastos` prod → `/opt/gastos` (datos en `/opt/gastos/data/`).
   - `gastos` pre → `/home/deploy/gastos-pre`.
   - `storybook` prod → `/home/deploy/storybook` (datos locales en `/home/deploy/storybook/data/`, propiedad de `uid 1000`).
   - `storybook` pre → `/home/deploy/storybook-pre` (datos locales en `/home/deploy/storybook-pre/data/`, propiedad de `uid 1000`, prefijo R2 `pre/`).
   - Cada proyecto despliega **únicamente** en su directorio y nunca modifica archivos de datos ajenos.

2. **Red y puertos en `docker-compose.yml`:**
   - **Nunca publicar puertos `80` ni `443`** en el host (son exclusivos de `gastos-caddy-1`).
   - Usar `expose: ["<PUERTO>"]` (sin `ports`) y conectar solo el contenedor web/API a la red externa `gastos_default` (si un proyecto tiene BD interna propia, mantenerla en una red privada del proyecto sin exponerla a `gastos_default`):
     ```yaml
     services:
       app:
         build: .
         container_name: storybook # o storybook-pre en pre
         restart: unless-stopped
         expose: ["8000"]
         mem_limit: 320m # 256m en storybook-pre
         volumes:
           - ./data:/app/data
         networks: [gastos_default]
         logging:
           driver: json-file
           options:
             max-size: "10m"
             max-file: "3"

     networks:
       gastos_default:
         external: true
     ```

3. **HTTPS y dominio (Caddy compartido en `/opt/gastos/Caddyfile`):**
   - Sin dominio propio, cualquier subdominio `<nombre>.82-223-165-15.sslip.io` resuelve a la IP y obtiene TLS automático con Let's Encrypt.
   - Bloques de reverse proxy reservados para **Storybook (Prod y Pre)** en `/opt/gastos/Caddyfile`:
     ```caddyfile
     storybook.82-223-165-15.sslip.io {
         reverse_proxy storybook:8000
     }

     storybook-pre.82-223-165-15.sslip.io {
         reverse_proxy storybook-pre:8000
     }
     ```
   - **⚠️ Regla crítica de sincronización con `gastos`:** El `deploy.sh` del repositorio `gastos` ejecuta `rsync --delete` sobre `/opt/gastos`. Por tanto, **ambos bloques de `storybook` y `storybook-pre` deben añadirse también al `Caddyfile` dentro del repositorio de `gastos`** (de lo contrario, el siguiente despliegue de `gastos` borraría las rutas de `storybook`). *(Alternativa futura recomendada si se suman más apps: extraer Caddy a un `/opt/proxy` independiente).*
   - Recarga sin cortes tras editar `/opt/gastos/Caddyfile`:
     ```bash
     ssh deploy@82.223-165-15 'cd /opt/gastos && docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile'
     ```

4. **Límites de RAM (`1.8 GiB` totales / ~`1.0 GiB` libres):**
   - Usar imágenes ligeras (`slim`/`alpine`, multi-stage builds), pocos workers (1–2 en `uvicorn`) y límites explícitos de memoria en Compose (`mem_limit`).
   - Configurar rotación de logs en todos los contenedores (`max-size: "10m"`, `max-file: "3"`).
   - **Cuidado con builds de frontend (`npm run build` / Vite) en el VPS:** compilar TypeScript/Vite en una máquina con ~1 GiB libre puede provocar OOM y afectar a `gastos`. Recomendado: limitar memoria de Node (`NODE_OPTIONS=--max-old-space-size=512`) o construir la imagen Docker fuera del VPS (en local o CI) y subirla, o compilar el bundle estático antes del despliegue.

5. **Comandos prohibidos:**
   - **Nunca** ejecutar `docker system prune --volumes`.
   - **Nunca** borrar los volúmenes `gastos_caddy_data` ni `gastos_caddy_config`.
   - **Nunca** parar ni reiniciar `gastos-caddy-1`, `gastos-gastos-1` ni `gastos-pre` desde scripts de despliegue de `storybook`.
