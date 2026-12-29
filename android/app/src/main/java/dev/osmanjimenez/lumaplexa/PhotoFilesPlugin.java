package dev.osmanjimenez.lumaplexa;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Access is limited to individual URIs selected explicitly by the user and app-owned cache. */
@CapacitorPlugin(name = "PhotoFiles")
public class PhotoFilesPlugin extends Plugin {
    // Instrumentation-only observation of the real SAF document selected by Android.
    // Never exposed to JavaScript; production builds cannot use this accessor.
    private volatile Uri fixtureLastDocument;
    Uri consumeFixtureDocument() {
        if(!BuildConfig.PHOTOLAYRA_OTA_FIXTURE) throw new SecurityException("QA fixture disabled");
        Uri result=fixtureLastDocument;fixtureLastDocument=null;return result;
    }
    static final long MAX_IMPORT = 16L * 1024 * 1024;
    static final long MAX_EXPORT = 96L * 1024 * 1024;
    static final int CHUNK = 196608;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() { io.shutdown(); super.handleOnDestroy(); }

    @PluginMethod
    public void pickImage(PluginCall call) {
        try {
            // AndroidX chooses the platform Photo Picker when present, OEM fallback where
            // available, then ACTION_OPEN_DOCUMENT on API 26–28 and other unsupported devices.
            Intent intent = new ActivityResultContracts.PickVisualMedia().createIntent(
                getContext(), new PickVisualMediaRequest.Builder()
                    .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build());
            startActivityForResult(call, intent, "pickedImage");
        } catch (Exception e) {
            call.reject("No pudimos abrir el selector de fotos. Vuelve a intentarlo.", "PICKER_UNAVAILABLE");
        }
    }

    @ActivityCallback
    private void pickedImage(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            call.reject("No recibimos una imagen del selector. Prueba otra.", "INVALID_SELECTION");
            return;
        }
        io.execute(() -> {
            File file = null;
            try {
                ContentResolver resolver = getContext().getContentResolver();
                String name = "Imagen";
                try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0);
                } catch (IllegalArgumentException ignored) {}
                name = name.substring(0, Math.min(name.length(), 100));
                String mime = resolver.getType(uri);
                if (mime == null) mime = "application/octet-stream";
                String token = UUID.randomUUID().toString();
                file = importFile(token);
                try (InputStream input = resolver.openInputStream(uri); OutputStream output = new FileOutputStream(file)) {
                    if (input == null) throw new java.io.IOException("empty stream");
                    copyBounded(input, output, MAX_IMPORT);
                }
                if (file.length() < 16) throw new java.io.IOException("empty image");
                call.resolve(new JSObject().put("token", token).put("name", name)
                    .put("mime", mime).put("bytes", file.length()).put("cancelled", false));
            } catch (SecurityException e) {
                if (file != null) file.delete();
                call.reject("No pudimos acceder a esa foto. Selecciona otra o vuelve a elegirla; no necesitamos acceso a toda tu galería.", "ACCESS_DENIED");
            } catch (Exception e) {
                if (file != null) file.delete();
                call.reject("No pudimos leer la imagen; verifica que esté disponible y no supere 16 MB.", "READ_FAILED");
            }
        });
    }

    private File importFile(String token) {
        if (token == null || !token.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
            throw new IllegalArgumentException("invalid token");
        return new File(getContext().getCacheDir(), "photolayra-pick-" + token);
    }

    @PluginMethod
    public void readPickedChunk(PluginCall call) {
        io.execute(() -> {
            try {
                File file = importFile(call.getString("token"));
                int offset = call.getInt("offset", -1);
                if (offset < 0 || offset >= file.length() || file.length() > MAX_IMPORT)
                    throw new IllegalArgumentException("invalid offset");
                byte[] data = new byte[(int) Math.min(CHUNK, file.length() - offset)];
                try (RandomAccessFile reader = new RandomAccessFile(file, "r")) {
                    reader.seek(offset);
                    reader.readFully(data);
                }
                call.resolve(new JSObject().put("data", Base64.encodeToString(data, Base64.NO_WRAP)));
            } catch (Exception e) {
                call.reject("No pudimos cargar la foto elegida. Vuelve a seleccionarla.", "READ_FAILED");
            }
        });
    }

    @PluginMethod
    public void discardPicked(PluginCall call) {
        try { importFile(call.getString("token")).delete(); call.resolve(); }
        catch (Exception e) { call.reject("Selección no válida.", "INVALID_SELECTION"); }
    }

    static boolean supportsExport(String name, String mime) {
        return ("image/png".equals(mime) && name.endsWith(".png")) ||
               ("image/jpeg".equals(mime) && name.endsWith(".jpg")) ||
               ("image/webp".equals(mime) && name.endsWith(".webp")) ||
               ("application/json".equals(mime) && name.endsWith(".json"));
    }

    private File cachedExport(PluginCall call) throws Exception {
        String path = call.getString("path", "");
        String name = call.getString("filename", "");
        String mime = call.getString("mime", "");
        if (!name.matches("[A-Za-z0-9_ .-]{1,90}") || name.startsWith(".")
            || !path.matches("lumaplexa-[0-9]{10,17}-[A-Za-z0-9_ .-]{1,90}") || !path.endsWith("-" + name)
            || !supportsExport(name, mime))
            throw new IllegalArgumentException("invalid export");
        File file = new File(getContext().getCacheDir(), path);
        if (!file.isFile() || file.length() < 1 || file.length() > MAX_EXPORT ||
            !file.getCanonicalFile().getParentFile().equals(getContext().getCacheDir().getCanonicalFile()))
            throw new IllegalArgumentException("invalid cached export");
        return file;
    }

    @PluginMethod
    public void saveExport(PluginCall call) {
        try {
            File file = cachedExport(call);
            String name = call.getString("filename"), mime = call.getString("mime");
            if (Build.VERSION.SDK_INT >= 29 && mime.startsWith("image/")) {
                io.execute(() -> saveMediaStore(call, file, name, mime));
            } else {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                    .putExtra(Intent.EXTRA_TITLE, name);
                startActivityForResult(call, intent, "saveDocument");
            }
        } catch (Exception e) {
            call.reject("No pudimos preparar el archivo. Vuelve a intentarlo.", "WRITE_FAILED");
        }
    }

    private void saveMediaStore(PluginCall call, File file, String name, String mime) {
        ContentResolver resolver = getContext().getContentResolver();
        Uri dest = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/PhotoLayra");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            dest = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
            if (dest == null) throw new java.io.IOException("insert failed");
            writeExport(resolver, file, dest);
            ContentValues published = new ContentValues();
            published.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(dest, published, null, null) != 1)
                throw new java.io.IOException("publish failed");
            call.resolve(new JSObject().put("destination", "gallery").put("cancelled", false));
        } catch (Exception e) {
            if (dest != null) try { resolver.delete(dest, null, null); } catch (Exception ignored) {}
            saveError(call, e);
        }
    }

    @ActivityCallback
    private void saveDocument(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri dest = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || dest == null || !"content".equals(dest.getScheme())) {
            call.reject("No recibimos un destino válido. Vuelve a elegir dónde guardarlo.", "WRITE_FAILED");
            return;
        }
        io.execute(() -> {
            try {
                writeExport(getContext().getContentResolver(), cachedExport(call), dest);
                if(BuildConfig.PHOTOLAYRA_OTA_FIXTURE)fixtureLastDocument=dest;
                call.resolve(new JSObject().put("destination", "document").put("cancelled", false));
            } catch (Exception e) {
                saveError(call, e);
            }
        });
    }

    private void saveError(PluginCall call, Exception e) {
        if (e instanceof SecurityException)
            call.reject("No pudimos escribir en ese destino. Elige otro lugar para guardar el archivo.", "ACCESS_DENIED");
        else
            call.reject("No se pudo completar la exportación. Comprueba el espacio y vuelve a intentarlo.", "WRITE_FAILED");
    }

    private static void writeExport(ContentResolver resolver, File file, Uri uri) throws Exception {
        try (InputStream input = new FileInputStream(file); OutputStream output = resolver.openOutputStream(uri, "w")) {
            if (output == null) throw new java.io.IOException("empty destination");
            copyBounded(input, output, MAX_EXPORT);
        }
    }

    static long copyBounded(InputStream input, OutputStream output, long max) throws Exception {
        byte[] buffer = new byte[32768];
        long total = 0;
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (count == 0) continue;
            total += count;
            if (total > max) throw new java.io.IOException("size limit");
            output.write(buffer, 0, count);
        }
        output.flush();
        return total;
    }
}
