import { LIMITS } from './model.ts';
import type { Project } from './model.ts';
import { validateProject } from './validation.ts';
export interface History { readonly past: readonly Project[]; readonly present: Project; readonly future: readonly Project[] }
/** Freeze metadata trees. No raster bytes are copied. The project type remains interoperable with editable UI drafts. */
function snapshot(project:Project):Project{
  const p=validateProject(project);
  for(const a of p.assets)Object.freeze(a);
  for(const l of p.layers){if(l.kind==='raster')Object.freeze(l.edits);Object.freeze(l);}
  Object.freeze(p.assets);Object.freeze(p.layers);
  return Object.freeze(p);
}
function state(past:readonly Project[],present:Project,future:readonly Project[]):History{
  return Object.freeze({past:Object.freeze([...past]),present,future:Object.freeze([...future])});
}
export function createHistory(initial:Project):History{
  return state([],snapshot(initial),[]);
}
/** Commit once per completed gesture; no-op edits preserve redo. Stores at most 30 previous versions. */
export function commit(history:History,next:Project):History{
  const present=snapshot(next);
  if(JSON.stringify(present)===JSON.stringify(history.present))return history;
  return state([...history.past,history.present].slice(-LIMITS.history),present,[]);
}
export function undo(history:History):History{
  if(!history.past.length)return history;
  return state(history.past.slice(0,-1),history.past[history.past.length-1],[history.present,...history.future]);
}
export function redo(history:History):History{
  if(!history.future.length)return history;
  return state([...history.past,history.present].slice(-LIMITS.history),history.future[0],history.future.slice(1));
}
export function canUndo(history:History):boolean{return history.past.length>0;}
export function canRedo(history:History):boolean{return history.future.length>0;}
/** Blob GC guard: all asset references in past/present/future, including unplaced assets. */
export function historyAssetIds(history:History):Set<string>{
  return new Set([...history.past,history.present,...history.future].flatMap(p=>p.assets.map(a=>a.id)));
}
