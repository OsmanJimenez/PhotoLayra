# Owner APK isolated signing checkpoint (inactive)

No workflow installed, keys generated, artifact published or Store pin changed. This is a separate branch prototype. The signer is dependency-free Node 24 plus trusted official Android build-tools 36.0.0 and Python stdlib; it does not run product source, npm, Gradle, Git hooks, network or arbitrary command arguments while keys are present. Runtime verification gate is fixed per product: PhotoLayra 1.4.0/code 5/schema 2, Markora 0.1.0/code 2/schema 1 (merged runtime 8d5fbbc9119ab348c04ce700477a7a3ed2e3be3e, CI 52381328336), Ritvena code 2 prospective/schema 1 compatibility protocol (theme preferences only, not IndexedDB), blocked until real AOSP. Update the reviewed fixed registry for each future native version.

## Legacy certificate evidence and migration

Actual prior APK fingerprints independently verified in Store approved-apks:
- PhotoLayra `dev.osmanjimenez.lumaplexa` code 4: `5a68aa6fb65cef1a67ee40f7184cd46a7543b9daba4ee399677638387b2be346`.
- Markora `dev.osmanjimenez.markora` code 1: `917990d9553ac7ab5c6734cd677cf7c688dc3b1a73f47180f74daa664efb100c`.
- Ritvena `dev.osmanjimenez.ritvena` code 1: `38df8f2d97401ad8864e69b92560a6f54555498e3fb032aaf3588e02f3b0cf44`.
- FusaTour code 1 (future contract, not enabled): `30e491e9c8e0f6876faaae6a38537fc4158b4b0c4c58107b9761d322b36517a9`.

If owner certificate differs, Android rejects installation over prior package despite greater versionCode. Export all persistent data and validate restoration first; use manually acknowledged reinstall only. Ritvena requires all open jobs/media and pending exports saved or explicitly discarded. Never auto-uninstall. No Play signing compatibility assumption. Store native trust pins need a separate owner-signed Store APK update; web-only OTA cannot enlarge native trust roots.

## Owner setup (one time per repository, outside chat)

1. Reuse the existing keystore if you actually hold its private key. Otherwise provision persistent Android signing key offline in your custody (e.g. JDK keytool; see PhotoLayra `docs/android-owner-signing.md`). Secure encrypted backup; do not reuse temporary CI debug certs, repo files, or send secrets. Verify public SHA-256 fingerprint with `keytool -list -v`.
2. GitHub repository Settings > Environments > `owner-android-signing`: restrict deployments to main, required owner approval where supported. Add environment secrets `ANDROID_KEYSTORE_BASE64` (base64 keystore), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Keep separate per app or explicitly owner-approved shared custody. No broad inherited secrets.
3. Set repository public variables `ANDROID_SIGNING_CERT_SHA256` (lowercase 64 hex), `ANDROID_STABLE_BETA_ENABLED=false`, `ANDROID_LEGACY_MIGRATION_ACK=false`. Only after backup/reinstall guidance and owner authorization set both flags true. Optional owner OTA capability requires actual reviewed native runtime, `OWNER_OTA_RSA_PUBLIC_KEY` PKCS#1 RSA-2048, `OWNER_OTA_MANIFEST_PUBLIC_KEY` P-256 SPKI base64url, public values only; OTA private keys belong in separate environment, never the APK signer.
4. Move a **completed, reviewed** product adapter workflow based on the inactive example into `.github/workflows/owner-apk.yml`, pinned by full trusted toolkit commit and reviewed SHA256 hashes; pin all actions, SDK and tools. Disable legacy marker/branch-triggered public debug release. `build/android` if retained is private QA only.

## Exact two-dispatch workflow contract

- Dispatch on exact main `publish_apk=false`, optional `enable_ota` explicit default false; no secrets. Build only after current exact-tree PR QA success (web/native and fixture AOSP); require actual checkout tree. Product-specific adapter builds root web and native APK+test APK, no fixture keys or assets, correct origin and code. Archive exactly `candidate.apk`, `instrumentation.apk`, `build-proof.json` (repository, commit, tree, runId, attempt, fixture=false, ota exact capability object as prior release evidence). Official job name `build-owner-candidate`, upload step `Upload exact candidate`, artifact name `owner-candidate-<run>-<attempt>`.
- Trusted collector `node collect.mjs candidate RUN_ID ARTIFACT_ID candidate` queries official GitHub API, verifies exact main run/job/attempt/artifact digest and actual downloaded archive SHA-256, strictly extracts bounded files without executing source, creates exact `approved-plan.json` and prints its SHA-256. Owner reviews commit/run/plan digest. A candidate APK or artifact metadata alone cannot self-attest.
- Dispatch again on same exact main with `publish_apk=true`, selected candidate run/artifact and `owner_plan_sha256` from approved plan. Collector revalidates; sign job receives only the verified private artifact and pinned toolkit. Tool dependencies installed before key-bearing step. Environment credentials only the single signing step. `node sign.mjs candidate signed` verifies expected payload hash, native app/test package, fixed code/version, actual origin, native updater registry/policy and RSA+EC anchors, no fixture assets; signs both APKs with same expected owner fingerprint and verifies byte identity for all nonsignature ZIP entries. Scratch keys erased in finally; no upload. Signed metadata class is nonpublic interim `beta-owner-signed-debug`.
- A fresh runner, no owner keys, installs and tests the exact re-signed app + instrumentation on actual AOSP. Verify certificate and bytes before and after, require test count >0 and pass (never skip). Produce `aosp-proof.json` with repository, commit, runId, attempt, conclusion:'success', runtime:'passed', device:'aosp', tests count, appSha256, instrumentationSha256, certificateSha256. Job `aosp-signed-owner-apk`, successful step `Run signed AOSP mandatory`, artifact `owner-signed-aosp-<run>-<attempt>`.
- Separate key-free prepare job: official collector `node collect.mjs aosp RUN_ID ARTIFACT_ID verified` validates current run/attempt, actual successful job and archived proof. `node release-proof.mjs signed verified/trusted-aosp-proof.json release` validates real signed APK fingerprint/bytes and exact AOSP evidence, writes private release candidate APK + checksum + compatible apk-manifest.json. The example intentionally has no write permission to releases. A final reviewed publisher must recheck exact main, workflow checks, expected owner cert and hashes, refuse existing tag and duplicate assets, create unique release only from this verified artifact, download HTTPS and compare checksum/manifest before advertising. No fixture or instrumentation can be included; old URLs and APKs remain untouched. Separate OTA publication uses signed web bundle only and independent keys.

`owner-apk.yml.example` is deliberately inert/fail-closed, with product build, AOSP, hash-pinned setup and official publication gates to be wired and validated separately. `node --test tests/owner-apk-contract.test.ts` is a synthetic contract spec; actual isolated signing fixture and distinct re-signed AOSP need CI before enabling any workflow. No claim of physical device verification or actual owner release.

## PR-only actual signer fixture

`core.mjs` is shared by production `sign.mjs` (strict explicit main dispatch remains unchanged) and separate `fixture.mjs` (actual GitHub Actions PhotoLayra pull_request only, forbids owner credential inputs, generates random disposable keystore with 1-day cert). Run after the existing fixture signer, before existing actual AOSP:
```yaml
- name: Isolated signer fixture on actual assembled APK plus instrumentation
  if: github.event_name == 'pull_request'
  run: node toolkit/owner-apk/fixture.mjs
- name: Real AOSP runtime smoke (mandatory)
  run: REQUIRE_ANDROID_RUNTIME=1 bash scripts/android-runtime-ci.sh
- name: Verify exact isolated fixture APK pair passed AOSP
  if: github.event_name == 'pull_request'
  run: node toolkit/owner-apk/fixture-after-aosp.mjs
```
Use both default Android (2 tests) and OTA fixture (3 tests) PR jobs. No new build/emulator, no owner keys; existing fixture signer remains separately exercised. The actual app/test payloads and native capability are validated before/after second re-sign, exact hashes and cert checked after AOSP, and otherwise matching synthetic QA proof still cannot promote fixture metadata. Do not upload APKs or proof as release artifacts. Production rejects fixture inputs, fixture path rejects owner signing inputs and publication flag. The PR integration itself and actual CI remain mandatory.

## Markora concrete inactive adapter

`markora-owner-apk.yml.example` supplies full separated jobs and commands with actions pinned to observed official v4 commit SHAs. Only after exact real fixture green, review the template and replace `REVIEWED_TOOLKIT_COMMIT` with the final immutable merged toolkit commit, then integrate into Markora `.github/workflows/owner-apk.yml` via PR and validate. It requires current exact native QA tree, secretless candidate build, read-only plan review, protected `markora-signing` environment, separate actual signed AOSP test and protected key-free `markora-release` environment. Manual three dispatches:
1. main / `publish_apk=false`, no candidate run id, exact successful PR `qa_run_id`, optional `enable_ota=true` only after `MARKORA_OWNER_OTA_ENABLED=true` and public anchors. Obtain run/attempt and candidate artifact ID.
2. main / `publish_apk=false`, candidate run and artifact IDs supplied: review-only official archive collector prints plan SHA.
3. same main / `publish_apk=true`, candidate IDs and approved plan SHA. Sign job uses explicit stable enable and migration acknowledgment; protected `markora-release` requires independent public release acknowledgement `OWNER_PUBLIC_RELEASE_ACK=true`. Owner private credentials are only environment secrets on signing step; never on candidate or publisher runner. Release stage verifies signed certificate/bytes and official exact signed AOSP evidence, prepares private APK/hash/manifest, rejects existing tags/releases, makes draft, compares draft assets, rechecks main, publishes and verifies public HTTPS bytes. If final verification fails, do not advertise or modify Store. No code here runs automatically; no keys or real release created.

`install-sdk.sh` is shared trusted official pinned archive setup, before secrets. `markora-proof.mjs` binds actual source checkout to required prior PR runtime job steps and candidate native permissions/capability; `publish-prepared.mjs` is key-free and only accepts Markora with explicit public ACK and matching signed AOSP proof. It is not activated on this checkpoint. Owner keys are still absent. Store catalogue and native pin update separately after real cert migration and public APK verification.
