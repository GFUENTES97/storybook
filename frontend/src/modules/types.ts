import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";

import type { MediaAsset } from "../api/media";
import type { PublicMediaItem, StorybookModule } from "../api/storybooks";

export type MediaLookup = Record<string, MediaAsset | PublicMediaItem>;

export interface ModuleEditorProps<T> {
  storybookId: string;
  moduleId: string;
  content: T;
  mediaMap: MediaLookup;
  allModules: StorybookModule[];
  onChange: (nextContent: T) => void;
  onRegisterMedia: (assets: MediaAsset[]) => void;
}

export interface ModuleViewerProps<T> {
  moduleId: string;
  content: T;
  mediaMap: MediaLookup;
  onJumpToModule?: (targetModuleId: string) => void;
}

export interface ModuleDefinition<T = Record<string, unknown>> {
  type: string;
  label: string;
  description: string;
  icon: LucideIcon;
  createDefault: () => T;
  Editor: ComponentType<ModuleEditorProps<T>>;
  Viewer: ComponentType<ModuleViewerProps<T>>;
}
