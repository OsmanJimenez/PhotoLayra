import Dexie,{type Table} from 'dexie';
import type {Project,Asset} from '../domain/index';
export interface ProjectRecord {id:string;project:Project;createdAt:number;updatedAt:number;thumbnail?:Blob}
export interface StoredAsset {key:string;projectId:string;assetId:string;meta:Asset;blob:Blob}
export interface Settings {id:'settings';theme:'system'|'light'|'dark';jpegQuality:number}
export const DEFAULT_SETTINGS:Settings={id:'settings',theme:'system',jpegQuality:.92};
export class LumaplexaDb extends Dexie{
 projects!:Table<ProjectRecord,string>;assets!:Table<StoredAsset,string>;settings!:Table<Settings,string>;
 constructor(name='lumaplexa-local-v1'){super(name);this.version(1).stores({projects:'id,updatedAt,createdAt',assets:'key,projectId,assetId',[ 'settings' ]:'id'});}
}
export const db=new LumaplexaDb();
export const assetKey=(projectId:string,assetId:string)=>projectId+':'+assetId;
