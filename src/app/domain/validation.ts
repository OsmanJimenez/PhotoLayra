import {PHOTO_KEYS,photoBounds,photoDefaults,type PhotoEdits} from './photo.ts';
import { LIMITS, DomainError, SCHEMA_VERSION } from './model.ts';
import type { Asset, BackupFile, BackupManifest, HexColor, Layer, Project, RasterMime, Size, Transform } from './model.ts';

type Dict = Record<string, unknown>;
function fail(label: string, message: string, code: ConstructorParameters<typeof DomainError>[0] = 'invalid'): never {
  throw new DomainError(code, label + ': ' + message);
}
/** Strict, plain JSON objects; never accept a custom prototype, accessor or inherited property. */
function object(input: unknown, keys: readonly string[], label: string): Dict {
  if (!input || typeof input !== 'object' || Array.isArray(input) || (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    fail(label, 'objeto inválido');
  }
  const ownKeys = Reflect.ownKeys(input);
  const actual = new Set(ownKeys);
  if (actual.size !== keys.length || keys.some(key => !actual.has(key))) fail(label, 'campos faltantes o no permitidos');
  const clean: Dict = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor?.enumerable || !('value' in descriptor)) fail(label, 'propiedad inválida');
    clean[key] = descriptor.value;
  }
  return clean;
}
function array(input: unknown, max: number, label: string): unknown[] {
  if (!Array.isArray(input)) fail(label, 'lista inválida');
  if (input.length > max) fail(label, 'límite excedido', 'limit');
  // Reject holes and injected accessors without executing them.
  const result: unknown[] = [];
  for (let i = 0; i < input.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc || !('value' in desc)) fail(label, 'lista incompleta');
    result.push(desc.value);
  }
  return result;
}
function number(input: unknown, min: number, max: number, label: string, int = false): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || (int && !Number.isSafeInteger(input))) fail(label, 'número inválido');
  if (input < min || input > max) fail(label, 'fuera de rango', 'limit');
  return input === 0 ? 0 : input;
}
function bool(input: unknown, label: string): boolean {
  if (typeof input !== 'boolean') fail(label, 'booleano inválido');
  return input;
}
export function validateId(input: unknown, label = 'ID'): string {
  if (typeof input !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(input) || ['__proto__', 'prototype', 'constructor'].includes(input)) fail(label, 'identificador inválido');
  return input;
}
function string(input: unknown, max: number, label: string, allowEmpty = false): string {
  if (typeof input !== 'string' || input.length > max || (!allowEmpty && !input.trim()) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input)) fail(label, 'texto inválido');
  return input;
}
function name(input: unknown, label: string): string {
  const value = string(input, LIMITS.maxNameLength, label);
  if (/[\r\n\t]/.test(value)) fail(label, 'nombre inválido');
  return value;
}
function oneOf<T extends string | number>(input: unknown, values: readonly T[], label: string): T {
  if (!values.includes(input as T)) fail(label, 'valor no permitido');
  return input as T;
}
export function validateColor(input: unknown): HexColor {
  if (typeof input !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(input)) fail('Color', 'se requiere #RRGGBB');
  return input.toUpperCase();
}
function size(width: unknown, height: unknown, maxPixels: number, label: string): Size {
  const w = number(width, 1, LIMITS.side, label + ' ancho', true);
  const h = number(height, 1, LIMITS.side, label + ' alto', true);
  if (w * h > maxPixels) fail(label, 'demasiados píxeles', 'limit');
  return { width: w, height: h };
}
export function validateCanvasSize(width: unknown, height: unknown): Size {
  return size(width, height, LIMITS.canvasPixels, 'Lienzo');
}
export function validateExportSize(width: unknown, height: unknown): Size {
  return size(width, height, LIMITS.exportPixels, 'Exportación');
}
export function validateAsset(input: unknown): Asset {
  const a = object(input, ['id','name','mime','width','height','bytes'], 'Imagen');
  return {
    id: validateId(a.id, 'ID de imagen'),
    name: name(a.name, 'Nombre de imagen'),
    mime: oneOf<RasterMime>(a.mime, ['image/png','image/jpeg','image/webp'], 'Formato de imagen'),
    ...size(a.width, a.height, LIMITS.assetPixels, 'Imagen'),
    bytes: number(a.bytes, 1, LIMITS.assetBytes, 'Tamaño del archivo', true),
  };
}
const transformKeys = ['x','y','width','height','rotation','flipX','flipY','opacity','visible','locked'] as const;
const commonKeys = ['id','name','kind', ...transformKeys] as const;
function transform(o: Dict): Transform {
  return {
    x: number(o.x, -LIMITS.maxCoordinate, LIMITS.maxCoordinate, 'X'),
    y: number(o.y, -LIMITS.maxCoordinate, LIMITS.maxCoordinate, 'Y'),
    width: number(o.width, LIMITS.minLayerSize, LIMITS.maxLayerSize, 'Ancho de capa'),
    height: number(o.height, LIMITS.minLayerSize, LIMITS.maxLayerSize, 'Alto de capa'),
    rotation: number(o.rotation, -360, 360, 'Rotación'),
    flipX: bool(o.flipX, 'Voltear horizontal'),
    flipY: bool(o.flipY, 'Voltear vertical'),
    opacity: number(o.opacity, 0, 1, 'Opacidad'),
    visible: bool(o.visible, 'Visible'),
    locked: bool(o.locked, 'Bloqueada'),
  };
}
export function validateLayer(input: unknown, legacy=false): Layer {
  if (!input || typeof input !== 'object') fail('Capa', 'objeto inválido');
  const tag = Object.getOwnPropertyDescriptor(input, 'kind');
  if (!tag || !('value' in tag)) fail('Capa', 'tipo inválido');
  const kind = oneOf(tag.value, ['raster','text','shape'] as const, 'Tipo de capa');
  const specific = kind === 'raster' ? legacy?['assetId']:['assetId','edits','blend'] : kind === 'text' ? ['text','color','fontSize','fontWeight','fontFamily','align'] : ['shape','color'];
  const o = object(input, [...commonKeys, ...specific], 'Capa');
  const base = { id: validateId(o.id,'ID de capa'), name: name(o.name,'Nombre de capa'), ...transform(o) };
  if (kind === 'raster') return {...base, kind, assetId: validateId(o.assetId, 'Imagen de capa'),edits:legacy?photoDefaults():validatePhoto(o.edits),blend:legacy?'source-over':oneOf(o.blend,['source-over','multiply','screen','overlay','darken','lighten','difference'] as const,'Modo de fusión')};
  if (kind === 'text') return {
    ...base, kind,
    text: string(o.text, LIMITS.maxTextLength, 'Texto', true),
    color: validateColor(o.color),
    fontSize: number(o.fontSize, 1, 4096, 'Tamaño de letra'),
    fontWeight: oneOf(o.fontWeight, [400,700] as const,'Grosor'),
    fontFamily: oneOf(o.fontFamily,['sans-serif','serif','monospace'] as const,'Tipografía'),
    align: oneOf(o.align,['left','center','right'] as const,'Alineación'),
  };
  return {...base, kind, shape: oneOf(o.shape,['rectangle','ellipse'] as const,'Forma'), color: validateColor(o.color)};
}
function validatePhoto(input:unknown):PhotoEdits{
 const o=object(input,PHOTO_KEYS,'Ajustes fotográficos'),e=photoDefaults();
 for(const k of PHOTO_KEYS){const [lo,hi]=photoBounds(k);e[k]=number(o[k],lo,hi,k,true);}
 if(e.curveLow>e.curveMid||e.curveMid>e.curveHigh)fail('Curva','puntos no ordenados');
 return e;
}
function unique(ids: string[], label: string): void {
  if (new Set(ids).size !== ids.length) fail(label, 'identificadores repetidos', 'duplicate');
}
export function validateProject(input: unknown): Project {
  const p = object(input, ['schemaVersion','id','name','width','height','background','assets','layers'], 'Proyecto');
  if (p.schemaVersion !== 1 && p.schemaVersion !== SCHEMA_VERSION) fail('Proyecto', 'versión incompatible', 'version');
  const assets = array(p.assets, LIMITS.maxAssets, 'Imágenes').map(validateAsset);
  const layers = array(p.layers, LIMITS.maxLayers, 'Capas').map(l=>validateLayer(l,p.schemaVersion===1));
  unique(assets.map(a => a.id), 'Imágenes');
  unique(layers.map(a => a.id), 'Capas');
  const ids = new Set(assets.map(a => a.id));
  if (layers.some(l => l.kind === 'raster' && !ids.has(l.assetId))) fail('Capas', 'imagen no encontrada', 'missing');
  const pixels = assets.reduce((n,a) => n + a.width*a.height, 0);
  const bytes = assets.reduce((n,a) => n + a.bytes, 0);
  if (pixels > LIMITS.totalAssetPixels || bytes > LIMITS.totalAssetBytes) fail('Proyecto', 'imágenes superan el presupuesto de memoria', 'limit');
  return {
    schemaVersion: SCHEMA_VERSION,
    id: validateId(p.id, 'ID de proyecto'),
    name: name(p.name, 'Nombre de proyecto'),
    ...validateCanvasSize(p.width,p.height),
    background: p.background === null ? null : validateColor(p.background),
    assets,
    layers,
  };
}
/** Current schema only; any future migrations must be deterministic and tested before adding a version. */
export function migrateProject(input: unknown): Project { return validateProject(input); }
export function assetPath(asset: Asset): string {
  const a = validateAsset(asset);
  const ext = a.mime === 'image/png' ? 'png' : a.mime === 'image/jpeg' ? 'jpg' : 'webp';
  return 'assets/' + a.id + '.' + ext;
}
export function createBackupManifest(project: Project): BackupManifest {
  const p = validateProject(project);
  return { format:'lumaplexa-backup', schemaVersion: SCHEMA_VERSION, project:p, files:p.assets.map(a => ({assetId:a.id,path:assetPath(a)})) };
}
/** Checks manifest metadata, exact paths and completeness. Caller MUST validate decoded file MIME/bytes/pixels. */
export function validateBackupManifest(input: unknown): BackupManifest {
  const m = object(input,['format','schemaVersion','project','files'],'Copia');
  if (m.format !== 'lumaplexa-backup') fail('Copia','formato incompatible');
  if (m.schemaVersion !== 1 && m.schemaVersion !== SCHEMA_VERSION) fail('Copia','versión incompatible','version');
  const original=Object.getOwnPropertyDescriptor(m.project??{},'schemaVersion');
  if(original?.value!==m.schemaVersion)fail('Copia','versiones discordantes','version');
  const project = validateProject(m.project);
  const expected = new Map(project.assets.map(a => [a.id,assetPath(a)]));
  const files = array(m.files,LIMITS.maxAssets,'Archivos de copia').map((value):BackupFile => {
    const f = object(value,['assetId','path'],'Archivo de copia');
    const assetId = validateId(f.assetId,'ID de archivo');
    const path = expected.get(assetId);
    if (!path || f.path !== path) fail('Archivo de copia','ruta o imagen incorrecta');
    return {assetId,path};
  });
  unique(files.map(f => f.assetId),'Archivos de copia');
  if(files.length !== expected.size) fail('Copia','faltan imágenes','missing');
  return {format:'lumaplexa-backup',schemaVersion:SCHEMA_VERSION,project,files};
}
export function parseBackupManifest(json: string): BackupManifest {
  if (typeof json !== 'string' || new TextEncoder().encode(json).byteLength > LIMITS.maxManifestBytes) fail('Copia','manifiesto demasiado grande','limit');
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { fail('Copia','JSON inválido'); }
  return validateBackupManifest(parsed);
}
