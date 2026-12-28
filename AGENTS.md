# PhotoLayra — pautas del proyecto independiente
- Mantener edición local-first sin backend, telemetría, cuentas ni ads activos. Nunca publicar datos de usuarios, claves, secretos ni archivos de trabajo personales.
- Identificadores estables: Android `dev.osmanjimenez.lumaplexa`, database `lumaplexa-local-v1`, esquema v2, respaldo `lumaplexa-backup`, espejo Store `/apps/lumaplexa/`. Cambiar nombre visible no cambia datos. Migraciones nuevas requieren tests.
- Mantener UX móvil táctil y accesible (targets ≥48px), claro/oscuro, composición por capas, cancelación, historial, alfa suave, export real y límites de memoria. No simular herramientas.
- Ejecutar npm typecheck, unitarias, E2E Chromium en 320/390/768/1024/1440 (claro/oscuro), comprobar datos existentes y alfa. PRs Android deben ejecutar AOSP real; distinguir emulador y dispositivo físico.
- Dejar documentación de alcance y brechas, licencias, privacidad, pruebas y snapshots auténticos. Sin publicar APK en push normal a main ni PR. Solo `workflow_dispatch.publish_apk=true` en main exacto con CI verde y verificación de release real. Push a `build/android` ejecuta QA privada, nunca firma owner ni publica APK. Debug beta no es firma de producción.
- No fusionar cambios manuales ni cambiar contratos de publicación sin aprobación correspondiente.
