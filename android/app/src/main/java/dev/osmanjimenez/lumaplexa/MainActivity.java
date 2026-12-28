package dev.osmanjimenez.lumaplexa;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhotoFilesPlugin.class);
        if (BuildConfig.PHOTOLAYRA_OTA_ENABLED) {
            try {
                Class<? extends Plugin> ota = Class.forName(
                    "dev.osmanjimenez.lumaplexa.ota.PhotoLayraOtaPlugin"
                ).asSubclass(Plugin.class);
                registerPlugin(ota);
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException("Enabled PhotoLayra OTA plugin missing", e);
            }
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
