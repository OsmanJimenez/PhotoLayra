// Read-only trusted GitHub artifact collector, never run on signing runner.
// Downloads exact archive through official API and validates API SHA-256 before
// extraction. It does not execute candidate files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {assert,product,sha,hex40,hex64,payloadProof} from './contract.mjs';
const repo=process.env.GITHUB_REPOSITORY,commit=process.env.GITHUB_SHA;
const p=product(repo);
assert(p.runtimeVerified&&hex40(commit)&&process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch','Only exact owner main dispatch collector');
const args=process.argv.slice(2);assert(args.length===4&&['candidate','aosp'].includes(args[0]),'Usage collect.mjs candidate|aosp runId artifactId outputDir');
const [mode,runId,artifactId,out]=args;
assert(/^[1-9]\d*$/.test(runId)&&/^[1-9]\d*$/.test(artifactId)&&!fs.existsSync(out),'Invalid artifact selection');
const common={PATH:process.env.PATH,HOME:process.env.HOME,GH_TOKEN:process.env.GH_TOKEN,GH_NO_UPDATE_NOTIFIER:'1'};
const gh=(route,max=4*1024*1024)=>execFileSync('gh',['api','--method','GET','repos/'+repo+'/'+route],{env:common,maxBuffer:max});
const json=route=>JSON.parse(gh(route).toString('utf8'));
const main=json('git/ref/heads/main').object.sha;assert(main===commit,'Main moved');
const run=json('actions/runs/'+runId),attempt=run.run_attempt;
assert(run.id===Number(runId)&&run.repository.full_name===repo&&run.path==='.github/workflows/owner-apk.yml'&&run.head_sha===commit&&run.head_branch==='main'&&run.event==='workflow_dispatch'&&Number.isSafeInteger(attempt)&&attempt>0,'Wrong official workflow run');
if(mode==='candidate')assert(run.conclusion==='success'&&run.status==='completed','Candidate run not successful');
else assert(Number(runId)===Number(process.env.GITHUB_RUN_ID)&&attempt===Number(process.env.GITHUB_RUN_ATTEMPT),'AOSP must belong to current signing run/attempt');
const jobs=json('actions/runs/'+runId+'/attempts/'+attempt+'/jobs?per_page=100');
const name=mode==='candidate'?'build-owner-candidate':'aosp-signed-owner-apk',step=mode==='candidate'?'Upload exact candidate':'Run signed AOSP mandatory';
const match=jobs.jobs.filter(j=>j.name===name&&j.conclusion==='success'&&j.steps?.some(s=>s.name===step&&s.conclusion==='success'));
assert(match.length===1,'Required official successful job/step absent');
const artifact=json('actions/artifacts/'+artifactId);
const expectedName=(mode==='candidate'?'owner-candidate-':'owner-signed-aosp-')+runId+'-'+attempt;
assert(artifact.id===Number(artifactId)&&artifact.name===expectedName&&artifact.expired===false&&artifact.workflow_run?.id===Number(runId)&&/^sha256:[a-f0-9]{64}$/.test(artifact.digest),'Wrong/expired artifact or missing official digest');
const limit=mode==='candidate'?210*1024*1024:1024*1024;
assert(artifact.size_in_bytes>0&&artifact.size_in_bytes<=limit,'Artifact size bound');
const archive=gh('actions/artifacts/'+artifactId+'/zip',limit);
assert(archive.length<=limit&&sha(archive)===artifact.digest.slice(7),'Downloaded official archive digest differs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'owner-collect-'));
try{
 const z=path.join(temp,'artifact.zip');fs.writeFileSync(z,archive,{mode:0o600});
 const expected=mode==='candidate'?['candidate.apk','instrumentation.apk','build-proof.json']:['aosp-proof.json'];
 execFileSync('python3',['-c',String.raw`import sys,zipfile,os
z,out,*expected=sys.argv[1:]
with zipfile.ZipFile(z) as f:
 names=f.namelist()
 if sorted(names)!=sorted(expected): raise SystemExit('Unexpected artifact entries')
 for n in expected:
  i=f.getinfo(n)
  limit=100*1024*1024 if n.endswith('.apk') else 65536
  if i.file_size<=0 or i.file_size>limit: raise SystemExit('Artifact entry bound')
  with open(os.path.join(out,n),'xb') as w: w.write(f.read(i))
`,z,temp,...expected],{env:{PATH:process.env.PATH},stdio:'pipe'});
 if(mode==='candidate'){
  const m=JSON.parse(fs.readFileSync(path.join(temp,'build-proof.json'),'utf8'));
  const tree=json('git/commits/'+commit).tree.sha;
  assert(m.repository===repo&&m.commit===commit&&m.tree===tree&&m.runId===Number(runId)&&m.attempt===attempt&&m.fixture===false,'Build proof checkout mismatch');
  const part=n=>{const b=fs.readFileSync(path.join(temp,n));return {sha256:sha(b),bytes:b.length}};
  const plan={repository:repo,commit,tree,runId:Number(runId),attempt,artifactId:Number(artifactId),artifactSha256:artifact.digest.slice(7),app:part('candidate.apk'),instrumentation:part('instrumentation.apk'),ota:m.ota,fixture:false};
  const planBytes=Buffer.from(JSON.stringify(plan,null,2)+'\n'),digest=sha(planBytes);payloadProof(plan,digest,repo,commit);
  fs.mkdirSync(out,{mode:0o700});for(const n of expected.filter(n=>n.endsWith('.apk')))fs.copyFileSync(path.join(temp,n),path.join(out,n));
  fs.writeFileSync(path.join(out,'approved-plan.json'),planBytes,{flag:'wx'});console.log('OWNER_PLAN_SHA256='+digest);
 }else{
  const proof=JSON.parse(fs.readFileSync(path.join(temp,'aosp-proof.json'),'utf8'));
  assert(proof.repository===repo&&proof.commit===commit&&proof.runId===Number(runId)&&proof.attempt===attempt&&proof.runtime==='passed'&&proof.device==='aosp'&&proof.conclusion==='success'&&Number.isSafeInteger(proof.tests)&&proof.tests>0&&[proof.appSha256,proof.instrumentationSha256,proof.certificateSha256].every(hex64),'Invalid signed AOSP proof');
  fs.mkdirSync(out,{mode:0o700});fs.writeFileSync(path.join(out,'trusted-aosp-proof.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});console.log('Official successful signed AOSP artifact verified.');
 }
}finally{fs.rmSync(temp,{recursive:true,force:true})}
