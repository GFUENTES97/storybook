# Infraestructura compartida — VPS IONOS

Esta máquina VPS aloja múltiples aplicaciones personales compartiendo recursos y un único reverse proxy **Caddy independiente** en `/home/deploy/proxy`. Cada aplicación gestiona únicamente su propio directorio y su propio archivo `.caddy` dentro de `/home/deploy/proxy/sites/`, evitando que ningún despliegue pise a otro.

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

| Proyecto / Servicio | Contenedor Docker | Directorio en VPS | Puerto interno (`expose`) | Dominio / URL | Archivo en `/home/deploy/proxy/sites/` | Notas |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Proxy compartido** | `proxy-caddy` (`caddy:2`) | `/home/deploy/proxy` | Host `80`, `443/tcp`, `443/udp` | Todos | `Caddyfile` (`import /etc/caddy/sites/*.caddy`) | Independiente de cualquier app. Reutiliza volúmenes `gastos_caddy_data` y `gastos_caddy_config`. Conectado a red externa `proxy_net`. |
| **Gastos (Prod)** | `gastos-gastos-1` | `/opt/gastos` | `8000` | `https://82-223-165-15.sslip.io` | `gastos.caddy` | Nunca tocar `/opt/gastos/data/`. Conectado a `proxy_net`. |
| **Gastos (Pre)** | `gastos-pre` | `/home/deploy/gastos-pre` | `8000` | `https://pre.82-223-165-15.sslip.io` | `gastos-pre.caddy` | Nunca tocar `/home/deploy/gastos-pre/`. Conectado a `proxy_net`. |
| **Storybook (Prod)** | `storybook` | `/home/deploy/storybook` | `8000` | `https://storybook.82-223-165-15.sslip.io` | `storybook.caddy` | FastAPI (2 workers) + React SPA + SQLite WAL en `/home/deploy/storybook/data/`. Fotos y backups cifrados en R2 (`prod/...`). `mem_limit: 320m`. Conectado a `proxy_net`. |
| **Storybook (Pre)** | `storybook-pre` | `/home/deploy/storybook-pre` | `8000` | `https://storybook-pre.82-223-165-15.sslip.io` | `storybook-pre.caddy` | FastAPI (**1 worker**) + React SPA + SQLite WAL aislada en `/home/deploy/storybook-pre/data/`. Prefijo R2 aislado (`pre/...`). `mem_limit: 256m`. Conectado a `proxy_net`. |

---

## Arquitectura del proxy independiente (`/home/deploy/proxy`)

- **Red compartida Docker:** `proxy_net` (creada una sola vez con `docker network create proxy_net`).
- **Volúmenes TLS preservados:** `gastos_caddy_data` y `gastos_caddy_config` declarados como `external: true` para no perder ni reemitir certificados Let's Encrypt existentes.
- **`/home/deploy/proxy/Caddyfile`:**
  ```caddyfile
  import /etc/caddy/sites/*.caddy
  ```
- **`/home/deploy/proxy/docker-compose.yml`:**
  ```yaml
  services:
    caddy:
      image: caddy:2
      container_name: proxy-caddy
      restart: unless-stopped
      ports:
        - "80:80"
        - "443:443"
        - "443:443/udp"
      volumes:
        - ./Caddyfile:/etc/caddy/Caddyfile:ro
        - ./sites:/etc/caddy/sites:ro
        - gastos_caddy_data:/data
        - gastos_caddy_config:/config
      networks:
        - proxy_net
      logging:
        driver: json-file
        options:
          max-size: "10m"
          max-file: "3"

  networks:
    proxy_net:
      external: true

  volumes:
    gastos_caddy_data:
      external: true
    gastos_caddy_config:
      external: true
  ```

---

## Reglas obligatorias de despliegue y convivencia

1. **Directorios aislados:**
   - Proxy compartido → `/home/deploy/proxy` (rutas por app en `/home/deploy/proxy/sites/<app>.caddy`).
   - `gastos` prod → `/opt/gastos` (datos en `/opt/gastos/data/`).
   - `gastos` pre → `/home/deploy/gastos-pre`.
   - `storybook` prod → `/home/deploy/storybook` (datos locales en `/home/deploy/storybook/data/`, propiedad de `uid 1000`).
   - `storybook` pre → `/home/deploy/storybook-pre` (datos locales en `/home/deploy/storybook-pre/data/`, propiedad de `uid 1000`, prefijo R2 `pre/`).
   - Cada proyecto despliega **únicamente** en su directorio y solo crea/actualiza su propio archivo `.caddy` en `/home/deploy/proxy/sites/`.

2. **Red y puertos en `docker-compose.yml` de cada app:**
   - **Nunca publicar puertos `80` ni `443`** en el host (son exclusivos de `proxy-caddy`).
   - Usar `expose: ["<PUERTO>"]` (sin `ports`) y conectar solo el contenedor web/API a la red externa `proxy_net`:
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
         networks: [proxy_net]
         logging:
           driver: json-file
           options:
             max-size: "10m"
             max-file: "3"

     networks:
       proxy_net:
         external: true
     ```

3. **HTTPS y dominio (archivo `.caddy` propio por app):**
   - Sin dominio propio, cualquier subdominio `<nombre>.82-223-165-15.sslip.io` resuelve a la IP y obtiene TLS automático con Let's Encrypt.
   - Cada despliegue de `storybook` copia su archivo (`deploy/caddy/storybook.caddy` o `deploy/caddy/storybook-pre.caddy`) a `/home/deploy/proxy/sites/` y recarga Caddy sin cortes:
     ```bash
     ssh deploy@82.223.165-15 'docker exec proxy-caddy caddy reload --config /etc/caddy/Caddyfile'
     ```
   - `gastos` hace exactamente lo mismo con `gastos.caddy` / `gastos-pre.caddy`. Ya **no** existe riesgo de que `rsync --delete` en `/opt/gastos` borre rutas de otras aplicaciones.

4. **Límites de RAM (`1.8 GiB` totales / ~`1.0 GiB` libres):**
   - Usar imágenes ligeras (`slim`/`alpine`, multi-stage builds), pocos workers (1–2 en `uvicorn`) y límites explícitos de memoria en Compose (`mem_limit`).
   - Configurar rotación de logs en todos los contenedores (`max-size: "10m"`, `max-file: "3"`).
   - **Cuidado con builds de frontend (`npm run build` / Vite) en el VPS:** limitar memoria de Node (`NODE_OPTIONS=--max-old-space-size=512`, ya configurado en `Dockerfile`) y nunca construir `prod` y `pre` simultáneamente en el VPS.

5. **Comandos prohibidos:**
   - **Nunca** ejecutar `docker system prune --volumes`.
   - **Nunca** borrar los volúmenes `gastos_caddy_data` ni `gastos_caddy_config`.
   - **Nunca** borrar la red `proxy_net` ni tocar archivos `.caddy` ajenos en `/home/deploy/proxy/sites/`.
   - **Nunca** parar ni reiniciar contenedores de otros proyectos ni `proxy-caddy` desde scripts de despliegue de una app (solo `caddy reload`).
