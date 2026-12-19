# Storybook

Aplicación web interactiva para crear y compartir *storybooks* (álbumes de fotos narrativos) con estética oscura tipo galería fotográfica, biblioteca global de fotos, pines interactivos y mapas vectoriales oscuros alimentados por metadatos EXIF GPS.

## Documentación clave

- [IMPLEMENTATION_ROADMAP_V1.md](./IMPLEMENTATION_ROADMAP_V1.md) — hoja de ruta completa por fases (V1).
- [INFRA.md](./INFRA.md) — reglas de convivencia del VPS compartido IONOS (`storybook`, `storybook-pre` y `gastos`).
- **Tablero Trello:** https://trello.com/b/MXHobaop/storybook-roadmap-backlog

## Desarrollo local

### Backend (Python 3.12 + FastAPI + SQLite WAL)

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### Frontend (React + TypeScript + Vite + Tailwind)

```bash
cd frontend
npm install
npm run dev
```

La interfaz abre en `http://localhost:5173` y hace proxy automático de `/api` hacia `http://localhost:8000`.
