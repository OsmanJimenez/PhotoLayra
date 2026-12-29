package dev.osmanjimenez.lumaplexa;

import android.Manifest;
import android.app.Instrumentation;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.MediaStore;
import android.os.Build;
import android.os.Environment;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Locale;
import java.io.File;
import java.io.FileOutputStream;
import android.view.MotionEvent;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import org.json.JSONArray;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class BundledAppTest {
    private String eval(ActivityScenario<MainActivity> scenario, String js) throws Exception {
        AtomicReference<String> value = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, result -> {value.set(result);done.countDown();}));
        assertTrue("WebView callback timeout",done.await(10,TimeUnit.SECONDS));
        return value.get();
    }
    private void waitFor(ActivityScenario<MainActivity> scenario,String js) throws Exception {
        long deadline=SystemClock.elapsedRealtime()+35000;
        String value;
        do {
            value=eval(scenario,js);
            if("true".equals(value))return;
            SystemClock.sleep(300);
        }while(SystemClock.elapsedRealtime()<deadline);
        try {
            Bitmap bitmap=inst.getUiAutomation().takeScreenshot();
            if(bitmap!=null){try(FileOutputStream out=new FileOutputStream(new File(inst.getTargetContext().getFilesDir(),"native-failure.png"))){bitmap.compress(Bitmap.CompressFormat.PNG,100,out);}finally{bitmap.recycle();}}
            System.out.println("Lumaplexa UI: "+eval(scenario,"document.body.innerText.slice(0,1600)"));
            System.out.println("Lumaplexa diagnostics: "+eval(scenario,"JSON.stringify({events:window.__lmQaEvents||[],errors:window.__lmQaErrors||[],origin:location.origin,secure:isSecureContext,uuid:typeof crypto.randomUUID,viewport:[innerWidth,innerHeight,devicePixelRatio]})"));
        }catch(Exception diagnosticError){System.out.println("Diagnostic capture unavailable: "+diagnosticError.getClass().getSimpleName());}
        fail("Condition not met in real WebView: "+js+", last="+value);
    }
    private static final Instrumentation inst=InstrumentationRegistry.getInstrumentation();
    // Only a known Android emulator launcher ANR may be dismissed: never the app under test.
    private void dismissLauncherAnr() {
        AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
        if(root==null)return;
        var launcher=root.findAccessibilityNodeInfosByText("Quickstep isn't responding");
        if(launcher.isEmpty())return;
        assertEquals("Android system dialog", "android", String.valueOf(root.getPackageName()));
        var close=root.findAccessibilityNodeInfosByText("Close app");
        assertFalse("Expected close action on launcher dialog",close.isEmpty());
        AccessibilityNodeInfo button=close.get(0);
        for(int i=0;i<4&&!button.isClickable()&&button.getParent()!=null;i++)button=button.getParent();
        assertTrue("Dismiss launcher ANR", button.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        System.out.println("Dismissed emulator Quickstep ANR, not Lumaplexa");
        SystemClock.sleep(1200);
    }
    private void click(ActivityScenario<MainActivity> scenario,String selector) throws Exception {clickAt(scenario,selector,.5);}

    private void awaitVisualState(ActivityScenario<MainActivity> scenario) throws Exception {
        CountDownLatch ready=new CountDownLatch(1);
        final long requestId=SystemClock.uptimeMillis();
        scenario.onActivity(activity->activity.getBridge().getWebView().postVisualStateCallback(
            requestId,new WebView.VisualStateCallback(){@Override public void onComplete(long id){if(id==requestId)ready.countDown();}}
        ));
        assertTrue("Native WebView visual state callback timeout",ready.await(8,TimeUnit.SECONDS));
    }

    private boolean externalTap(String selector) {
        return ".quick-photo".equals(selector) || "lm-sheet .backup button".equals(selector)
            || "lm-sheet [sheet-footer] button.secondary.full".equals(selector);
    }

    private void assertTrustedTap(ActivityScenario<MainActivity> scenario,String selector) throws Exception {
        String q=org.json.JSONObject.quote(selector);
        // Native system pickers may pause the activity. Their tests call this
        // immediately after the verified chooser returns; no second tap.
        String condition="Boolean(window.__lmTapProbe?.selector==="+q+
            "&&window.__lmTapProbe.down&&(window.__lmTapProbe.click||window.__lmTapProbe.range&&window.__lmTapProbe.input))";
        long end=SystemClock.elapsedRealtime()+2500;
        while(SystemClock.elapsedRealtime()<end){
            if("true".equals(eval(scenario,condition)))return;
            SystemClock.sleep(100);
        }
        try {
            Bitmap bitmap=inst.getUiAutomation().takeScreenshot();
            if(bitmap!=null){try(FileOutputStream out=new FileOutputStream(new File(inst.getTargetContext().getFilesDir(),"native-failure.png"))){bitmap.compress(Bitmap.CompressFormat.PNG,100,out);}finally{bitmap.recycle();}}
        }catch(Exception ignored){}
        fail("Native trusted DOM tap did not reach "+selector+" probe="+eval(scenario,"JSON.stringify(window.__lmTapProbe||{})"));
    }

    private void clickAt(ActivityScenario<MainActivity> scenario,String selector,double fraction) throws Exception {
        dismissLauncherAnr();
        String quoted=org.json.JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{const el=Array.from(document.querySelectorAll("+quoted+")).find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0);if(!el)return false;el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});window.__lmVisualReady=false;requestAnimationFrame(()=>requestAnimationFrame(()=>window.__lmVisualReady=true));return true;})()"));
        waitFor(scenario,"window.__lmVisualReady===true");
        awaitVisualState(scenario);
        // Wait for compositor, any bottom sheet transition and scroll to settle.
        SystemClock.sleep(650);
        dismissLauncherAnr();
        JSONArray rect=new JSONArray(eval(scenario,"(()=>{const el=Array.from(document.querySelectorAll("+quoted+")).find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0);if(!el)return null;const r=el.getBoundingClientRect(),x=Math.max(0,r.left)+(Math.min(innerWidth,r.right)-Math.max(0,r.left))*"+fraction+",y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2,target=document.elementFromPoint(x,y);window.__lmTapAbort?.abort();const abort=new AbortController();window.__lmTapAbort=abort;const probe={selector:"+quoted+",down:false,click:false,input:false,range:el.matches('input[type=range]')};window.__lmTapProbe=probe;for(const type of ['pointerdown','touchstart','click','input'])document.addEventListener(type,e=>{if(!e.isTrusted||!e.composedPath().includes(el))return;if(type==='pointerdown'||type==='touchstart')probe.down=true;else probe[type]=true;},{capture:true,signal:abort.signal});return [x,y,devicePixelRatio,el.contains(target),target?.tagName,el.tagName]})()"));
        System.out.println("Lumaplexa tap "+selector+" "+rect);
        assertTrue("Tap target obscured: "+selector+" "+rect,rect.getBoolean(3));
        int[] origin=new int[2];
        scenario.onActivity(activity->activity.getBridge().getWebView().getLocationOnScreen(origin));
        float x=(float)(origin[0]+rect.getDouble(0)*rect.getDouble(2));
        float y=(float)(origin[1]+rect.getDouble(1)*rect.getDouble(2));
        long time=SystemClock.uptimeMillis();
        MotionEvent down=MotionEvent.obtain(time,time,MotionEvent.ACTION_DOWN,x,y,0),up=MotionEvent.obtain(time,time+80,MotionEvent.ACTION_UP,x,y,0);
        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{assertTrue(inst.getUiAutomation().injectInputEvent(down,true));SystemClock.sleep(80);assertTrue(inst.getUiAutomation().injectInputEvent(up,true));}finally{down.recycle();up.recycle();}
        if(!externalTap(selector))assertTrustedTap(scenario,selector);
    }
    @Test public void localCompositionAndBack() throws Exception {
        var context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("dev.osmanjimenez.lumaplexa",context.getPackageName());
        assertEquals(BuildConfig.PHOTOLAYRA_OTA_ENABLED?PackageManager.PERMISSION_GRANTED:PackageManager.PERMISSION_DENIED,context.checkSelfPermission(Manifest.permission.INTERNET));
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)){
            waitFor(scenario,"location.origin==='https://localhost' && document.title==='PhotoLayra' && !!document.querySelector('lm-gallery h1')");
            eval(scenario,"window.__lmQaEvents=[];window.__lmQaErrors=[];for(const e of ['pointerdown','click'])document.addEventListener(e,x=>window.__lmQaEvents.push([e,x.target?.tagName,x.target?.textContent?.slice(0,80),x.clientX,x.clientY]),true);window.addEventListener('error',e=>window.__lmQaErrors.push(e.message));window.addEventListener('unhandledrejection',e=>window.__lmQaErrors.push(String(e.reason)));");
            // Synthetic raster bytes in the real packaged WebView, not mocked project data.
            assertEquals("true",eval(scenario,"(()=>{const c=document.createElement('canvas');c.width=800;c.height=600;const ctx=c.getContext('2d');ctx.fillStyle='#4966ac';ctx.fillRect(100,100,600,400);c.toBlob(b=>{const dt=new DataTransfer();dt.items.add(new File([b],'QA proyecto.png',{type:'image/png'}));const input=document.querySelector('lm-gallery input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));});return true;})()"));
            waitFor(scenario,"location.hash.includes('/editor/') && document.querySelector('lm-stage canvas') && document.querySelector('.project-title').innerText.includes('QA proyecto')");
            // Verify real photo tool in the packaged WebView; use a native slider tap, not fake metadata.
            click(scenario,".editor-bottom button:nth-child(2)");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog] [aria-label=\"Mejorar foto\"]'))");
            click(scenario,"[role=dialog] [aria-label='Mejorar foto']");
            waitFor(scenario,"document.querySelector('#photo-slider')?.value==='0'");
            click(scenario,".parameter-tabs button:nth-child(2)");
            waitFor(scenario,"document.querySelector('#photo-slider')?.getAttribute('aria-label')==='Brillo'");
            clickAt(scenario,"#photo-slider",.8);
            waitFor(scenario,"Number(document.querySelector('#photo-slider')?.value)>0");
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!document.querySelector('#photo-slider') && location.hash.includes('/editor/')");
            click(scenario,".editor-bottom button:nth-child(2)");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog] [aria-label=\"Mejorar foto\"]'))");
            click(scenario,"[role=dialog] [aria-label='Mejorar foto']");
            click(scenario,".parameter-tabs button:nth-child(2)");
            waitFor(scenario,"document.querySelector('#photo-slider')?.value==='0'");
            click(scenario,".photo-actions button:nth-child(2)");
            waitFor(scenario,"!document.querySelector('#photo-slider')");
            click(scenario,".editor-bottom button:nth-child(2)");
            waitFor(scenario,"document.querySelectorAll('.photo-tool-grid button').length===11 && Boolean(document.querySelector('[aria-label=\"Girar capa\"]'))");
            click(scenario,"[aria-label='Girar capa']");
            waitFor(scenario,"document.querySelector('#rotation-slider')?.value==='0'");
            click(scenario,"[aria-label='Girar 90 grados a la derecha']");
            waitFor(scenario,"document.querySelector('#rotation-slider')?.value==='90'");
            click(scenario,"[aria-label='Voltear horizontal']");
            waitFor(scenario,"document.querySelector('[aria-label=\"Voltear horizontal\"]')?.getAttribute('aria-pressed')==='true'");
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!document.querySelector('#rotation-slider') && location.hash.includes('/editor/')");
            click(scenario,".editor-bottom button:nth-child(2)");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog] [aria-label=Añadir]'))");
            click(scenario,"[role=dialog] [aria-label=Añadir]");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog]'))");
            click(scenario,".add-option:nth-of-type(2)");
            waitFor(scenario,"document.querySelector('.workspace-status')?.innerText.includes('Texto')");
            // Adding text intentionally opens the mobile inspector; verify and dismiss it with Back first.
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog]')) && document.querySelector('[role=dialog]').innerText.includes('Ajustar capa')");
            // Exercise the new precision controls with actual native touchscreen taps.
            click(scenario,"[role=dialog] [aria-label='Alinear a la izquierda del lienzo']");
            waitFor(scenario,"document.querySelector('[role=dialog] input[aria-label=\"Centro X\"]')?.value==='320'");
            click(scenario,"[role=dialog] [aria-label='Alinear arriba del lienzo']");
            waitFor(scenario,"document.querySelector('[role=dialog] input[aria-label=\"Centro Y\"]')?.value==='54'");
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!document.querySelector('[role=dialog]') && location.hash.includes('/editor/')");
            click(scenario,".editor-bottom button:nth-child(3)");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog]'))");
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!document.querySelector('[role=dialog]') && location.hash.includes('/editor/')");
            waitFor(scenario,"document.querySelector('.project-title')?.innerText.includes('Guardado')");
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!!document.querySelector('lm-gallery .open-project')");
            click(scenario,"lm-gallery .open-project");
            waitFor(scenario,"location.hash.includes('/editor/') && Boolean(document.querySelector('lm-stage canvas'))");
            // Capacitor recreation may start at the gallery; validate actual persisted data,
            // not an implementation-specific route restoration. Both supported starts retain the project.
            scenario.recreate();
            waitFor(scenario,"Boolean(document.querySelector('lm-gallery .open-project')) || Boolean(document.querySelector('.project-title')?.innerText.includes('QA proyecto'))");
            if ("true".equals(eval(scenario,"Boolean(document.querySelector('lm-gallery .open-project'))"))) {
                waitFor(scenario,"document.querySelector('lm-gallery .open-project')?.innerText.includes('QA proyecto')");
                click(scenario,"lm-gallery .open-project");
            }
            waitFor(scenario,"location.hash.includes('/editor/') && Boolean(document.querySelector('lm-stage canvas')) && document.querySelector('.project-title')?.innerText.includes('QA proyecto') && document.querySelector('.editor-bottom button:nth-child(3)')?.innerText.includes('2')");
            click(scenario,".editor-bottom button:nth-child(2)");
            waitFor(scenario,"Boolean(document.querySelector('[role=dialog] [aria-label=Ajustar]'))");
            click(scenario,"[role=dialog] [aria-label=Ajustar]");
            waitFor(scenario,"document.querySelector('[role=dialog] input[aria-label=\"Centro X\"]')?.value==='320' && document.querySelector('[role=dialog] input[aria-label=\"Centro Y\"]')?.value==='54'");

        }
    }
    private void collectNodes(AccessibilityNodeInfo node, ArrayList<AccessibilityNodeInfo> nodes) {
        if (node == null) return;
        nodes.add(node);
        for (int i=0;i<node.getChildCount();i++) collectNodes(node.getChild(i), nodes);
    }
    private String waitSystemPicker() throws Exception {
        long deadline=SystemClock.elapsedRealtime()+18000;
        while(SystemClock.elapsedRealtime()<deadline) {
            AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
            if(root!=null) {
                String pkg=String.valueOf(root.getPackageName());
                if(pkg.contains("providers.media")||pkg.contains("photopicker")||pkg.contains("documentsui"))return pkg;
            }
            SystemClock.sleep(400);
        }
        fail("Android system photo/document picker did not appear");
        return "";
    }
    private void selectOnlyPhoto() throws Exception {
        long deadline=SystemClock.elapsedRealtime()+23000;
        String dump="";
        while(SystemClock.elapsedRealtime()<deadline) {
            AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
            ArrayList<AccessibilityNodeInfo> nodes=new ArrayList<>();collectNodes(root,nodes);
            ArrayList<AccessibilityNodeInfo> images=new ArrayList<>();
            StringBuilder description=new StringBuilder();
            for(AccessibilityNodeInfo node:nodes) {
                String id=String.valueOf(node.getViewIdResourceName()), cls=String.valueOf(node.getClassName());
                String label=String.valueOf(node.getContentDescription())+" "+String.valueOf(node.getText());
                description.append(id).append(" ").append(cls).append(" ").append(label).append("\n");
                String lower=(id+" "+label).toLowerCase(Locale.ROOT);
                boolean matches=lower.contains("qa-native-source") || lower.contains("icon_thumbnail") ||
                    lower.contains("photo_picker_item") || (lower.contains("photo")&&cls.contains("ImageView")&&!lower.contains("camera"));
                if(matches&&node.isVisibleToUser())images.add(node);
            }
            for(AccessibilityNodeInfo node:images) {
                AccessibilityNodeInfo target=node;
                for(int i=0;i<5&&target!=null&&!target.isClickable();i++)target=target.getParent();
                if(target!=null&&target.isClickable()&&target.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
            }
            dump=description.toString();
            SystemClock.sleep(500);
        }
        System.out.println("Photo picker accessibility: "+dump);
        fail("No selectable photo thumbnail found in system picker");
    }

    @Test public void scopedPhotoPickerGalleryExportAndShare() throws Exception {
        // The AOSP CI is API 35. MediaStore seed is synthetic, owned by the app;
        // tests do not inject file data through the WebView for this flow.
        assertTrue(Build.VERSION.SDK_INT>=29);
        var app=inst.getTargetContext();
        assertEquals(PackageManager.PERMISSION_DENIED,app.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE));
        assertEquals(PackageManager.PERMISSION_DENIED,app.checkSelfPermission("android.permission.READ_MEDIA_IMAGES"));
        assertEquals(PackageManager.PERMISSION_DENIED,app.checkSelfPermission("android.permission.MANAGE_EXTERNAL_STORAGE"));
        assertEquals(PackageManager.PERMISSION_DENIED,app.checkSelfPermission("android.permission.ACCESS_MEDIA_LOCATION"));
        ContentResolver resolver=app.getContentResolver();
        Uri collection=MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        ContentValues row=new ContentValues();
        row.put(MediaStore.MediaColumns.DISPLAY_NAME,"QA-native-source.png");
        row.put(MediaStore.MediaColumns.MIME_TYPE,"image/png");
        row.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_PICTURES+"/PhotoLayraQA");
        row.put(MediaStore.MediaColumns.IS_PENDING,1);
        Uri source=resolver.insert(collection,row);
        assertNotNull(source);
        Bitmap sample=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);
        sample.eraseColor(0x8066AACC);
        try(OutputStream out=resolver.openOutputStream(source,"w")) {
            assertNotNull(out);assertTrue(sample.compress(Bitmap.CompressFormat.PNG,100,out));
        }finally{sample.recycle();}
        ContentValues published=new ContentValues();published.put(MediaStore.MediaColumns.IS_PENDING,0);
        assertEquals(1,resolver.update(source,published,null,null));
        Uri exported=null,exportedWebp=null;
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
            waitFor(scenario,"location.origin==='https://localhost' && !!document.querySelector('.quick-photo')");
            // Confirm optional first launch can be skipped and stays skipped on recreation.
            if("true".equals(eval(scenario,"Boolean(document.querySelector('.first-use-skip'))"))) {
                click(scenario,".first-use-skip");
                waitFor(scenario,"!document.querySelector('.first-use') && localStorage.getItem('photolayra:first-use:v1')==='seen'");
                scenario.recreate();
                waitFor(scenario,"!!document.querySelector('.quick-photo') && !document.querySelector('.first-use')");
            }
            // Real picker cancellation is not denial and does not create a project or loop.
            click(scenario,".quick-photo");
            waitSystemPicker();
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"!!document.querySelector('.quick-photo') && !document.querySelector('.quick-photo').disabled && !document.querySelector('.photo-issue')");
            assertTrustedTap(scenario,".quick-photo");
            click(scenario,".quick-photo");
            waitSystemPicker();
            selectOnlyPhoto();
            // Android Photo Picker may deliberately redact the original display name to a numeric ID.
            // Verify the actual selected raster by size/layer, then explicitly give the export a name.
            waitFor(scenario,"location.hash.includes('/editor/')&&Boolean(document.querySelector('.status-size')?.innerText.includes('64 × 64 px'))&&document.querySelector('.editor-bottom button:nth-child(3)')?.innerText.includes('1')");
            assertTrustedTap(scenario,".quick-photo");
            click(scenario,".project-title");
            waitFor(scenario,"Boolean(document.querySelector('lm-sheet input'))");
            assertEquals("true",eval(scenario,"(()=>{const input=document.querySelector('lm-sheet input');input.value='QA-native-export';input.dispatchEvent(new Event('input',{bubbles:true}));return true;})()"));
            click(scenario,"lm-sheet .primary");
            waitFor(scenario,"document.querySelector('.project-title')?.innerText.includes('QA-native-export')&&!document.querySelector('lm-sheet')");
            click(scenario,".bottom-export");
            waitFor(scenario,"Boolean(document.querySelector('lm-sheet .primary')) && document.querySelector('lm-sheet').innerText.includes('Guardar PNG')");
            click(scenario,"lm-sheet .primary");
            long deadline=SystemClock.elapsedRealtime()+24000;
            while(SystemClock.elapsedRealtime()<deadline&&exported==null) {
                try(var cursor=resolver.query(collection,new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.RELATIVE_PATH+"=? AND "+MediaStore.MediaColumns.DISPLAY_NAME+" LIKE ? AND "+MediaStore.MediaColumns.IS_PENDING+"=0",
                    new String[]{Environment.DIRECTORY_PICTURES+"/PhotoLayra/","QA-native-export%.png"} ,null)) {
                    if(cursor!=null&&cursor.moveToFirst())exported=android.content.ContentUris.withAppendedId(collection,cursor.getLong(0));
                }
                if(exported==null)SystemClock.sleep(400);
            }
            assertNotNull("Export must be published to MediaStore Pictures/PhotoLayra",exported);
            try(InputStream input=resolver.openInputStream(exported)) {
                Bitmap png=BitmapFactory.decodeStream(input);
                assertNotNull(png);assertEquals(64,png.getWidth());assertEquals(64,png.getHeight());
                assertEquals("Soft alpha must survive native save",128,android.graphics.Color.alpha(png.getPixel(32,32)));
                png.recycle();
            }
            // The same composition must also export a real WebP preserving alpha.
            click(scenario,"lm-sheet [aria-label='Formato WebP']");
            waitFor(scenario,"document.querySelector('lm-sheet')?.innerText.includes('Guardar WebP')&&!document.querySelector('lm-sheet .primary').disabled");
            click(scenario,"lm-sheet .primary");
            deadline=SystemClock.elapsedRealtime()+24000;
            while(SystemClock.elapsedRealtime()<deadline&&exportedWebp==null) {
                try(var cursor=resolver.query(collection,new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.RELATIVE_PATH+"=? AND "+MediaStore.MediaColumns.DISPLAY_NAME+" LIKE ? AND "+MediaStore.MediaColumns.MIME_TYPE+"=? AND "+MediaStore.MediaColumns.IS_PENDING+"=0",
                    new String[]{Environment.DIRECTORY_PICTURES+"/PhotoLayra/","QA-native-export%.webp","image/webp"},null)) {
                    if(cursor!=null&&cursor.moveToFirst())exportedWebp=android.content.ContentUris.withAppendedId(collection,cursor.getLong(0));
                }
                if(exportedWebp==null)SystemClock.sleep(400);
            }
            assertNotNull("WebP must be published to MediaStore with correct MIME",exportedWebp);
            assertEquals("image/webp",resolver.getType(exportedWebp));
            try(InputStream input=resolver.openInputStream(exportedWebp)) {
                assertNotNull(input);
                Bitmap webp=BitmapFactory.decodeStream(input);
                assertNotNull(webp);assertEquals(64,webp.getWidth());assertEquals(64,webp.getHeight());
                assertEquals("Soft alpha must survive WebP save",128,android.graphics.Color.alpha(webp.getPixel(32,32)));
                webp.recycle();
            }
            // A backup export uses the real system document selector and cancel is safe.
            click(scenario,"lm-sheet .backup button");
            waitSystemPicker();
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"location.hash.includes('/editor/')&&Boolean(document.querySelector('lm-sheet .backup button'))&&!document.querySelector('lm-sheet .backup button').disabled");
            assertTrustedTap(scenario,"lm-sheet .backup button");
            click(scenario,"lm-sheet [sheet-footer] button.secondary.full");
            // Specific actual chooser; if selector changes the below package assertion fails rather than claiming success.
            long shareDeadline=SystemClock.elapsedRealtime()+12000;
            boolean chooser=false;
            while(SystemClock.elapsedRealtime()<shareDeadline) {
                AccessibilityNodeInfo node=inst.getUiAutomation().getRootInActiveWindow();
                if(node!=null && !String.valueOf(node.getPackageName()).equals(app.getPackageName())) {
                    String pkg=String.valueOf(node.getPackageName());
                    if(pkg.equals("android")||pkg.contains("intentresolver")){chooser=true;break;}
                }
                SystemClock.sleep(300);
            }
            assertTrue("Android share chooser",chooser);
            inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            waitFor(scenario,"location.hash.includes('/editor/')&&!!document.querySelector('.bottom-export')");
            assertTrustedTap(scenario,"lm-sheet [sheet-footer] button.secondary.full");
        } finally {
            if(exported!=null)resolver.delete(exported,null,null);
            if(exportedWebp!=null)resolver.delete(exportedWebp,null,null);
            resolver.delete(source,null,null);
        }
    }

}
