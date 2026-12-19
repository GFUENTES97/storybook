/**
 * Registro extensible de módulos de Storybook (Frontend).
 *
 * Para añadir un nuevo tipo de bloque en el futuro:
 * 1. Crear su componente Editor + Viewer.
 * 2. Añadir una entrada aquí en `MODULE_REGISTRY`.
 * El menú "Añadir módulo", el editor y la vista de presentación lo adoptan automáticamente.
 */
import { AlignLeft, Image, Images, Map } from "lucide-react";

import type {
  GalleryModuleContent,
  MapModuleContent,
  PhotoModuleContent,
  TextModuleContent,
} from "../api/storybooks";
import { GalleryModuleEditor, GalleryModuleViewer } from "./GalleryModule";
import { MapModuleEditor, MapModuleViewer } from "./MapModule";
import { PhotoModuleEditor, PhotoModuleViewer } from "./PhotoModule";
import { TextModuleEditor, TextModuleViewer } from "./TextModule";
import type { ModuleDefinition } from "./types";

const textModuleDef: ModuleDefinition<TextModuleContent> = {
  type: "text",
  label: "Texto / Capítulo",
  description: "Encabezados, narrativa, citas, tarjetas o separadores.",
  icon: AlignLeft,
  createDefault: () => ({
    style: "editorial",
    heading: "",
    body: "",
  }),
  Editor: TextModuleEditor,
  Viewer: TextModuleViewer,
};

const photoModuleDef: ModuleDefinition<PhotoModuleContent> = {
  type: "photo",
  label: "Foto destacada",
  description: "Imagen protagonista con pines interactivos y texto opcional.",
  icon: Image,
  createDefault: () => ({
    media_id: null,
    caption: "",
    side_text: "",
    layout: "centered",
    pins: [],
  }),
  Editor: PhotoModuleEditor,
  Viewer: PhotoModuleViewer,
};

const galleryModuleDef: ModuleDefinition<GalleryModuleContent> = {
  type: "gallery",
  label: "Galería de fotos",
  description: "Cuadrícula, mosaico o carrusel con visor a pantalla completa.",
  icon: Images,
  createDefault: () => ({
    layout: "grid",
    caption: "",
    items: [],
  }),
  Editor: GalleryModuleEditor,
  Viewer: GalleryModuleViewer,
};

const mapModuleDef: ModuleDefinition<MapModuleContent> = {
  type: "map",
  label: "Mapa interactivo",
  description: "Mapa oscuro vectorial con pines, rutas y recorrido EXIF GPS.",
  icon: Map,
  createDefault: () => ({
    title: "Recorrido del viaje",
    style: "dark",
    mode: "custom",
    order_by: "taken_at",
    show_route: true,
    pins: [],
  }),
  Editor: MapModuleEditor,
  Viewer: MapModuleViewer,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const MODULE_REGISTRY: Record<string, ModuleDefinition<any>> = {
  text: textModuleDef,
  photo: photoModuleDef,
  gallery: galleryModuleDef,
  map: mapModuleDef,
};

export const MODULE_DEFINITIONS = Object.values(MODULE_REGISTRY);
