/** The serialized project contains only data. Raster bytes live in a separate local blob store. */
import type {PhotoEdits} from './photo.ts';
export const SCHEMA_VERSION = 2 as const;
export const LIMITS = Object.freeze({
  canvasPixels: 20_000_000,
  exportPixels: 20_000_000,
  assetPixels: 24_000_000,
  totalAssetPixels: 48_000_000,
  side: 8192,
  assetBytes: 16 * 1024 * 1024,
  totalAssetBytes: 48 * 1024 * 1024,
  maxLayers: 12,
  maxAssets: 24,
  history: 30,
  minLayerSize: 1,
  maxLayerSize: 32768,
  maxCoordinate: 65536,
  maxTextLength: 250,
  maxNameLength: 100,
  maxManifestBytes: 128 * 1024,
});
export type RasterMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type HexColor = string;
export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
export interface Asset extends Size {
  id: string;
  name: string;
  mime: RasterMime;
  bytes: number;
}
export interface Transform extends Size, Point {
  /** Center in original canvas pixels. Rotation clockwise in degrees. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  opacity: number;
  visible: boolean;
  locked: boolean;
}
interface BaseLayer extends Transform { id: string; name: string }
export type BlendMode='source-over'|'multiply'|'screen'|'overlay'|'darken'|'lighten'|'difference';
export interface RasterLayer extends BaseLayer { kind: 'raster'; assetId: string; edits: PhotoEdits; blend: BlendMode }
export type FontFamily = 'sans-serif' | 'serif' | 'monospace';
export interface TextLayer extends BaseLayer {
  kind: 'text';
  text: string;
  color: HexColor;
  fontSize: number;
  fontWeight: 400 | 700;
  fontFamily: FontFamily;
  align: 'left' | 'center' | 'right';
}
export interface ShapeLayer extends BaseLayer {
  kind: 'shape';
  shape: 'rectangle' | 'ellipse';
  color: HexColor;
}
export type Layer = RasterLayer | TextLayer | ShapeLayer;
/** Array order is paint order, from bottom to top. null background means transparent. */
export interface Project extends Size {
  schemaVersion: 2;
  id: string;
  name: string;
  background: HexColor | null;
  assets: Asset[];
  layers: Layer[];
}
export interface BackupFile { assetId: string; path: string }
export interface BackupManifest {
  format: 'lumaplexa-backup';
  schemaVersion: 2;
  project: Project;
  files: BackupFile[];
}
export type DomainErrorCode = 'invalid' | 'limit' | 'missing' | 'duplicate' | 'locked' | 'version';
export class DomainError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
