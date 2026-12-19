import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Compass,
  ImagePlus,
  Link2,
  MapPin as MapPinIcon,
  Route,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { storybooksApi, type MapModuleContent, type MapPin } from "../api/storybooks";
import { MediaPickerModal } from "../components/MediaPickerModal";
import { searchPlaces, type PlaceSuggestion } from "../lib/geocoding";
import type { MediaLookup, ModuleEditorProps, ModuleViewerProps } from "./types";

const MAP_STYLE_URLS: Record<MapModuleContent["style"], string> = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  positron: "https://tiles.openfreemap.org/styles/positron",
};

interface MapCanvasProps {
  styleName: MapModuleContent["style"];
  pins: MapPin[];
  showRoute: boolean;
  mediaMap: MediaLookup;
  interactive: boolean;
  onMapClick?: (lng: number, lat: number) => void;
  onJumpToModule?: (moduleId: string) => void;
  heightClass?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function MapCanvas({
  styleName,
  pins,
  showRoute,
  mediaMap,
  interactive,
  onMapClick,
  onJumpToModule,
  heightClass = "h-[360px] sm:h-[460px]",
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onMapClickRef = useRef(onMapClick);
  const onJumpRef = useRef(onJumpToModule);
  onMapClickRef.current = onMapClick;
  onJumpRef.current = onJumpToModule;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLE_URLS[styleName] ?? MAP_STYLE_URLS.dark,
      center: pins[0] ? [pins[0].lng, pins[0].lat] : [-3.7038, 40.4168],
      zoom: pins.length > 0 ? 6 : 3,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    map.on("click", (e) => {
      onMapClickRef.current?.(
        Number(e.lngLat.lng.toFixed(6)),
        Number(e.lngLat.lat.toFixed(6))
      );
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [styleName]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (interactive) {
      map.scrollZoom.enable();
      map.dragPan.enable();
      map.touchZoomRotate.enable();
    } else {
      map.scrollZoom.disable();
      map.dragPan.disable();
      map.touchZoomRotate.disable();
    }
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const ordered = [...pins].sort((a, b) => a.order - b.order);

    for (let i = 0; i < ordered.length; i++) {
      const pin = ordered[i];
      const asset = pin.media_id ? mediaMap[pin.media_id] : null;

      const markerEl = document.createElement("button");
      markerEl.type = "button";
      markerEl.className =
        "group relative flex items-center justify-center rounded-full border-2 border-[#d4a853] bg-[#13151a] shadow-lg transition-transform hover:scale-110 cursor-pointer";
      markerEl.style.width = asset ? "42px" : "30px";
      markerEl.style.height = asset ? "42px" : "30px";
      markerEl.title = pin.title || `Parada ${i + 1}`;

      if (asset) {
        markerEl.innerHTML = `<img src="${escapeHtml(asset.thumb_url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:9999px;" /><span style="position:absolute;bottom:-6px;right:-6px;background:#d4a853;color:#0b0c0e;font-size:10px;font-weight:700;width:18px;height:18px;border-radius:9999px;display:flex;align-items:center;justify-content:center;">${i + 1}</span>`;
      } else {
        markerEl.innerHTML = `<span style="color:#e3c27e;font-size:11px;font-weight:700;">${i + 1}</span>`;
      }

      const popupNode = document.createElement("div");
      popupNode.style.minWidth = "180px";
      popupNode.style.maxWidth = "240px";
      popupNode.style.color = "#f3f4f6";
      popupNode.style.fontFamily = "Inter, system-ui, sans-serif";

      const imgHtml = asset
        ? `<img src="${escapeHtml(asset.thumb_url)}" alt="" style="width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />`
        : "";
      const titleHtml = `<div style="font-weight:600;font-size:13px;color:#f3f4f6;">${escapeHtml(
        pin.title || `Parada ${i + 1}`
      )}</div>`;
      const descHtml = pin.description
        ? `<div style="font-size:12px;color:#9aa1b1;margin-top:4px;line-height:1.4;">${escapeHtml(
            pin.description
          )}</div>`
        : "";
      popupNode.innerHTML = `${imgHtml}${titleHtml}${descHtml}`;

      if (pin.target_module_id && onJumpRef.current) {
        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.textContent = "Ver en la historia →";
        jumpBtn.style.marginTop = "8px";
        jumpBtn.style.fontSize = "12px";
        jumpBtn.style.fontWeight = "600";
        jumpBtn.style.color = "#e3c27e";
        jumpBtn.style.cursor = "pointer";
        jumpBtn.onclick = () => {
          if (pin.target_module_id) onJumpRef.current?.(pin.target_module_id);
        };
        popupNode.appendChild(jumpBtn);
      }

      const popup = new maplibregl.Popup({ offset: 22, closeButton: true }).setDOMContent(
        popupNode
      );
      const marker = new maplibregl.Marker({ element: markerEl })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
    }

    const syncRouteLayer = () => {
      const sourceId = "storybook-route-source";
      const layerId = "storybook-route-layer";
      const coords = showRoute && ordered.length >= 2 ? ordered.map((p) => [p.lng, p.lat]) : [];
      const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: coords },
      };

      const existingSource = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(geojson);
      } else {
        map.addSource(sourceId, { type: "geojson", data: geojson });
        map.addLayer({
          id: layerId,
          type: "line",
          source: sourceId,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#d4a853",
            "line-width": 2.5,
            "line-dasharray": [2, 2],
            "line-opacity": 0.85,
          },
        });
      }
    };

    if (map.isStyleLoaded()) {
      syncRouteLayer();
    } else {
      map.once("load", syncRouteLayer);
    }

    if (ordered.length === 1) {
      map.flyTo({ center: [ordered[0].lng, ordered[0].lat], zoom: 11, duration: 500 });
    } else if (ordered.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      ordered.forEach((p) => bounds.extend([p.lng, p.lat]));
      map.fitBounds(bounds, { padding: 55, maxZoom: 13, duration: 500 });
    }
  }, [pins, showRoute, mediaMap]);

  return <div ref={containerRef} className={`w-full rounded-xl overflow-hidden ${heightClass}`} />;
}

export function MapModuleEditor({
  storybookId,
  content,
  mediaMap,
  allModules,
  onChange,
  onRegisterMedia,
}: ModuleEditorProps<MapModuleContent>) {
  const [placeQuery, setPlaceQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [pickerMode, setPickerMode] = useState<"new_pin" | string | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoMsg, setAutoMsg] = useState<string | null>(null);

  const linkableModules = allModules.filter((m) => m.type !== "map");

  const addPin = (pin: Omit<MapPin, "id" | "order">) => {
    const next: MapPin = {
      ...pin,
      id: crypto.randomUUID(),
      order: content.pins.length,
    };
    onChange({ ...content, pins: [...content.pins, next] });
  };

  const updatePin = (pinId: string, patch: Partial<MapPin>) => {
    onChange({
      ...content,
      pins: content.pins.map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
    });
  };

  const movePin = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= content.pins.length) return;
    const copy = [...content.pins];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onChange({
      ...content,
      pins: copy.map((p, i) => ({ ...p, order: i })),
    });
  };

  const removePin = (pinId: string) => {
    const remaining = content.pins
      .filter((p) => p.id !== pinId)
      .map((p, i) => ({ ...p, order: i }));
    onChange({ ...content, pins: remaining });
  };

  const handleAutoJourney = async (orderBy: "taken_at" | "module_order") => {
    setAutoLoading(true);
    setAutoMsg(null);
    try {
      const res = await storybooksApi.autoJourney(storybookId, orderBy);
      if (res.pins.length === 0) {
        setAutoMsg(
          "Ninguna foto de este storybook tiene coordenadas GPS todavía. Puedes añadir pines buscando un lugar o asignando GPS en tu Biblioteca."
        );
      } else {
        onChange({
          ...content,
          mode: "auto_journey",
          order_by: orderBy,
          show_route: true,
          pins: res.pins,
        });
        setAutoMsg(
          `Recorrido generado con ${res.pins.length} parada(s)` +
            (res.skipped_without_gps > 0
              ? ` (${res.skipped_without_gps} foto(s) sin GPS omitidas).`
              : ".")
        );
      }
    } finally {
      setAutoLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          type="text"
          value={content.title}
          onChange={(e) => onChange({ ...content, title: e.target.value })}
          placeholder="Título del mapa (ej. Nuestro recorrido por Japón)"
          className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={content.style}
            onChange={(e) =>
              onChange({ ...content, style: e.target.value as MapModuleContent["style"] })
            }
            className="min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-ink"
          >
            <option value="dark">Estilo Oscuro (Galería)</option>
            <option value="liberty">Estilo Clásico (Liberty)</option>
            <option value="positron">Estilo Minimalista claro</option>
          </select>

          <button
            type="button"
            onClick={() => onChange({ ...content, show_route: !content.show_route })}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
              content.show_route
                ? "border-accent bg-accent/15 text-accent-soft"
                : "border-border-subtle bg-canvas text-ink-muted"
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span>Línea de ruta</span>
          </button>
        </div>
      </div>

      {/* Generador 1-clic de recorrido automático EXIF GPS */}
      <div className="rounded-xl border border-accent/30 bg-accent/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-accent-soft flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Recorrido automático desde el GPS de tus fotos
          </p>
          <p className="text-[11px] text-ink-muted">
            Crea todas las paradas automáticamente y las enlaza con cada bloque de la historia.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={autoLoading}
            onClick={() => void handleAutoJourney("taken_at")}
            className="min-h-[40px] rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
          >
            {autoLoading ? "Generando…" : "Por fecha EXIF"}
          </button>
          <button
            type="button"
            disabled={autoLoading}
            onClick={() => void handleAutoJourney("module_order")}
            className="min-h-[40px] rounded-lg border border-accent/50 bg-canvas px-3 py-1.5 text-xs font-medium text-accent-soft hover:bg-surface cursor-pointer"
          >
            Por orden narrativo
          </button>
        </div>
      </div>

      {autoMsg && <p className="text-xs text-accent-soft">{autoMsg}</p>}

      {/* Buscador de lugares Photon + añadir desde biblioteca */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void searchPlaces(placeQuery).then(setSuggestions);
                }
              }}
              placeholder="Buscar lugar para añadir pin (ej. Shibuya, Tokio)…"
              className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-canvas pl-9 pr-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void searchPlaces(placeQuery).then(setSuggestions)}
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface-elevated px-3.5 text-xs text-ink cursor-pointer"
          >
            Buscar
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPickerMode("new_pin")}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 text-xs text-ink hover:border-accent/60 cursor-pointer"
        >
          <ImagePlus className="h-3.5 w-3.5 text-accent" />
          <span>Desde foto con GPS</span>
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className="rounded-xl border border-border-subtle bg-canvas p-2 space-y-1">
          {suggestions.map((s, idx) => (
            <button
              key={`${s.lat}-${s.lng}-${idx}`}
              type="button"
              onClick={() => {
                addPin({
                  lat: s.lat,
                  lng: s.lng,
                  title: s.label,
                  description: s.sublabel,
                  media_id: null,
                  target_module_id: null,
                });
                setSuggestions([]);
                setPlaceQuery("");
              }}
              className="w-full min-h-[40px] rounded-lg px-3 py-1.5 text-left text-xs hover:bg-surface-elevated cursor-pointer"
            >
              <span className="font-medium text-ink">{s.label}</span>
              {s.sublabel && <span className="ml-1.5 text-ink-muted">{s.sublabel}</span>}
            </button>
          ))}
        </div>
      )}

      {/* Mapa interactivo de edición */}
      <div className="space-y-1.5">
        <MapCanvas
          styleName={content.style}
          pins={content.pins}
          showRoute={content.show_route}
          mediaMap={mediaMap}
          interactive
          onMapClick={(lng, lat) =>
            addPin({
              lng,
              lat,
              title: `Parada ${content.pins.length + 1}`,
              description: "",
              media_id: null,
              target_module_id: null,
            })
          }
          heightClass="h-[320px] sm:h-[380px]"
        />
        <p className="text-[11px] text-ink-muted flex items-center gap-1">
          <MapPinIcon className="h-3.5 w-3.5 text-accent" />
          También puedes tocar directamente en el mapa para añadir una parada manual.
        </p>
      </div>

      {/* Lista editable de paradas */}
      {content.pins.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Paradas ({content.pins.length})
          </h4>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {content.pins.map((pin, idx) => {
              const thumb = pin.media_id ? mediaMap[pin.media_id]?.thumb_url : null;
              return (
                <div
                  key={pin.id}
                  className="rounded-xl border border-border-subtle bg-canvas p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-canvas">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={pin.title}
                      onChange={(e) => updatePin(pin.id, { title: e.target.value })}
                      placeholder="Nombre del lugar"
                      className="flex-1 min-h-[38px] rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs text-ink"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePin(idx, -1)}
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle text-ink-muted disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === content.pins.length - 1}
                      onClick={() => movePin(idx, 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle text-ink-muted disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePin(pin.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-red-500/30 text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={pin.description}
                      onChange={(e) => updatePin(pin.id, { description: e.target.value })}
                      placeholder="Nota corta del punto…"
                      className="min-h-[38px] rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs text-ink"
                    />

                    <div className="flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                      <select
                        value={pin.target_module_id ?? ""}
                        onChange={(e) =>
                          updatePin(pin.id, { target_module_id: e.target.value || null })
                        }
                        className="w-full min-h-[38px] rounded-md border border-border-subtle bg-surface px-2 text-xs text-ink"
                      >
                        <option value="">Sin salto a módulo</option>
                        {linkableModules.map((m, i) => (
                          <option key={m.id} value={m.id}>
                            Bloque #{i + 1} ({m.type})
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPickerMode(pin.id)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {thumb && (
                        <img src={thumb} alt="" className="h-5 w-5 rounded-full object-cover" />
                      )}
                      <span>{thumb ? "Cambiar foto" : "Asociar foto"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerMode !== null}
        onlyWithGps={pickerMode === "new_pin"}
        title={
          pickerMode === "new_pin"
            ? "Elegir foto geolocalizada para añadir parada"
            : "Elegir miniatura para esta parada"
        }
        onClose={() => setPickerMode(null)}
        onSelect={(picked) => {
          const asset = picked[0];
          if (!asset) return;
          onRegisterMedia([asset]);
          if (pickerMode === "new_pin") {
            if (asset.gps_lat !== null && asset.gps_lng !== null) {
              addPin({
                lat: asset.gps_lat,
                lng: asset.gps_lng,
                title: asset.original_filename.replace(/\.[^.]+$/, ""),
                description: asset.taken_at
                  ? new Date(asset.taken_at).toLocaleDateString("es-ES")
                  : "",
                media_id: asset.id,
                target_module_id: null,
              });
            }
          } else if (pickerMode) {
            updatePin(pickerMode, { media_id: asset.id });
          }
        }}
      />
    </div>
  );
}

export function MapModuleViewer({
  content,
  mediaMap,
  onJumpToModule,
}: ModuleViewerProps<MapModuleContent>) {
  const [mapUnlocked, setMapUnlocked] = useState(false);

  if (content.pins.length === 0) return null;

  return (
    <section className="mx-auto max-w-5xl space-y-3">
      {content.title && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-2xl font-medium text-ink flex items-center gap-2">
            <Compass className="h-5 w-5 text-accent" />
            <span>{content.title}</span>
          </h3>
          <span className="text-xs text-ink-muted">{content.pins.length} parada(s)</span>
        </div>
      )}

      <div className="relative rounded-2xl border border-border-subtle bg-surface overflow-hidden shadow-2xl shadow-black/50">
        <MapCanvas
          styleName={content.style}
          pins={content.pins}
          showRoute={content.show_route}
          mediaMap={mediaMap}
          interactive={mapUnlocked}
          onJumpToModule={onJumpToModule}
        />

        {!mapUnlocked && (
          <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/55 via-transparent to-transparent p-4 pointer-events-none">
            <button
              type="button"
              onClick={() => setMapUnlocked(true)}
              className="pointer-events-auto min-h-[44px] rounded-full border border-accent/60 bg-canvas/90 px-5 py-2 text-xs font-semibold text-accent-soft shadow-lg backdrop-blur-md hover:bg-canvas cursor-pointer"
            >
              Interactuar con el mapa
            </button>
          </div>
        )}

        {mapUnlocked && (
          <button
            type="button"
            onClick={() => setMapUnlocked(false)}
            className="absolute bottom-3 left-3 z-10 min-h-[38px] rounded-full border border-border-subtle bg-canvas/90 px-3.5 py-1.5 text-[11px] font-medium text-ink-muted hover:text-ink backdrop-blur-md cursor-pointer"
          >
            Bloquear mapa para hacer scroll
          </button>
        )}
      </div>
    </section>
  );
}
