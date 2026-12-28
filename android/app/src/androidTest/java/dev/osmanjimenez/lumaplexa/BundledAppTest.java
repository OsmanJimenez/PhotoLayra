package dev.osmanjimenez.lumaplexa;

import android.Manifest;
import android.app.Instrumentation;
import android.graphics.Bitmap;
import java.io.File;
import java.io.FileOutputStream;
import android.view.MotionEvent;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityNodeInfo;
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
    private void clickAt(ActivityScenario<MainActivity> scenario,String selector,double fraction) throws Exception {
        dismissLauncherAnr();
        String quoted=org.json.JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{const el=Array.from(document.querySelectorAll("+quoted+")).find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0);if(!el)return false;el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});return true;})()"));
        // Wait for compositor, any bottom sheet transition and scroll to settle.
        SystemClock.sleep(650);
        dismissLauncherAnr();
        JSONArray rect=new JSONArray(eval(scenario,"(()=>{const el=Array.from(document.querySelectorAll("+quoted+")).find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0);if(!el)return null;const r=el.getBoundingClientRect(),x=Math.max(0,r.left)+(Math.min(innerWidth,r.right)-Math.max(0,r.left))*"+fraction+",y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2,target=document.elementFromPoint(x,y);return [x,y,devicePixelRatio,el.contains(target),target?.tagName,el.tagName]})()"));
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
    }
    @Test public void localCompositionAndBack() throws Exception {
        var context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("dev.osmanjimenez.lumaplexa",context.getPackageName());
        assertEquals(PackageManager.PERMISSION_DENIED,context.checkSelfPermission(Manifest.permission.INTERNET));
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
}
