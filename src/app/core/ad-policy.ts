export interface AdPolicy{enabled():boolean;initialize():Promise<void>}
export const adPolicy:AdPolicy={enabled:()=>false,initialize:async()=>{}};
