// Keep this opt-in education separate from project settings and IndexedDB schema.
export const ONBOARDING_KEY = 'photolayra:first-use:v1';
type Preferences = Pick<Storage, 'getItem' | 'setItem'>;
let seenForSession = false;
function preferences(): Preferences | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}
export function onboardingSeen(storage = preferences()): boolean {
  if (seenForSession) return true;
  try { return storage?.getItem(ONBOARDING_KEY) === 'seen'; } catch { return false; }
}
export function completeOnboarding(storage = preferences()): void {
  seenForSession = true; // Continue without repeatedly showing the card if storage is restricted.
  try { storage?.setItem(ONBOARDING_KEY, 'seen'); } catch { /* no permission or storage prompt */ }
}
export type PhotoPickerIssue = { title: string; detail: string };
export function photoPickerIssue(error: unknown): PhotoPickerIssue {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  if (code === 'ACCESS_DENIED') {
    return {
      title: 'No tenemos acceso a esta imagen.',
      detail: 'El proveedor no permitió abrir el archivo elegido. Puedes volver a seleccionarlo o elegir otra foto; no hace falta conceder acceso a toda tu galería.',
    };
  }
  return {
    title: 'No pudimos abrir el selector o la imagen.',
    detail: 'Comprueba que el archivo esté disponible y sea una imagen compatible. Puedes reintentar o continuar sin foto.',
  };
}
