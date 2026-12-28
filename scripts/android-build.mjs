import { spawnSync } from 'node:child_process';
const task=process.argv[2]??'assembleDebug';
if(!['assembleDebug','bundleRelease','assembleRelease'].includes(task))throw new Error('Tarea Android inválida');
const command=process.platform==='win32'?'gradlew.bat':'./gradlew';
const result=spawnSync(command,[task],{cwd:new URL('../android/',import.meta.url),stdio:'inherit',shell:process.platform==='win32'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
