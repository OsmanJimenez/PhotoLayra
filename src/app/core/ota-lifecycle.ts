/** Pure display/restart safety contract shared with tests. */
export function otaWebVersion(value:unknown):string|null{
 if(typeof value!=='string'||!/^\d+\.\d+\.\d+(?:\+ota\.\d+)?$/.test(value))return null;
 return value.split('+')[0];
}
export function mayUnlockAfterActivationFailure(attempted:boolean,state:{enabled:boolean;pending:boolean;activationRequested?:boolean}|null):boolean{
 if(!attempted)return true;
 if(!state?.enabled)return false;
 return !state.pending||state.activationRequested===false;
}
