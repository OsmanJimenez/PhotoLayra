package dev.osmanjimenez.lumaplexa;

import android.net.Uri;

/** AndroidTest-only bridge to the actual SAF-selected result; never part of app
 * assets, never annotated or accessible to WebView. */
public final class OtaQaBackupProbe {
    private OtaQaBackupProbe(){}
    public static Uri take(MainActivity activity){
        if(!BuildConfig.PHOTOLAYRA_OTA_FIXTURE)throw new SecurityException("QA backup fixture disabled");
        PhotoFilesPlugin files=(PhotoFilesPlugin)activity.getBridge().getPlugin("PhotoFiles").getInstance();
        return files.consumeFixtureDocument();
    }
}
