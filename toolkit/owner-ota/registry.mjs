// Reviewed fixed registry. Product contracts are not caller-controlled.
// Markora/Ritvena are prospective contracts, not enabled OTA integrations.
const common=Object.freeze({channel:'sideload',protocol:1,origin:'https://localhost',maxZip:10*1024*1024,maxExpanded:64*1024*1024,maxFiles:512});
const product=(id,repo,applicationId,root,selector,buildCommand,pages,db,dataSchema,nativeCode,ready,qa,workflow)=>Object.freeze({...common,id,repo,applicationId,root,selector,buildCommand,pages,manifestUrl:pages+'updates/manifest.json',releaseRoot:'https://github.com/'+repo+'/releases/download/',db,dataSchema,nativeCode,ready,qa:Object.freeze(qa),workflow});
const entries=[
 product('photolayra','OsmanJimenez/PhotoLayra','dev.osmanjimenez.lumaplexa','dist/lumaplexa/browser','lm-root','npm run build -- --base-href /','https://osmanjimenez.github.io/PhotoLayra/','lumaplexa-local-v1',2,5,true,['web','android','ota-fixture'],'.github/workflows/ci.yml'),
 product('markora','OsmanJimenez/Markora','dev.osmanjimenez.markora','dist/markora/browser','mk-root','npm run build:android','https://osmanjimenez.github.io/Markora/','markora-local-db',1,2,false,['web','android','ota-fixture'],'.github/workflows/owner-ci.yml'),
 // WorkspaceStateService currently holds media in memory; don't invent a DB schema.
 // Native code 2 is prospective after owner cert migration. The null schema blocks signing.
 product('ritvena','OsmanJimenez/Ritvena','dev.osmanjimenez.ritvena','dist/ritvena/browser','rv-root','npm run build:android','https://osmanjimenez.github.io/Ritvena/',null,null,2,false,['web','android','ota-fixture'],'.github/workflows/owner-ci.yml')
];
export const PRODUCTS=Object.freeze(Object.fromEntries(entries.map(p=>[p.repo,p])));
export function contractFor(repo,{requireReady=true}={}){
 const c=Object.hasOwn(PRODUCTS,repo)?PRODUCTS[repo]:null;
 if(!c||requireReady&&(!c.ready||!Number.isSafeInteger(c.dataSchema)))throw Error('Product contract not approved for owner OTA');
 return c;
}
