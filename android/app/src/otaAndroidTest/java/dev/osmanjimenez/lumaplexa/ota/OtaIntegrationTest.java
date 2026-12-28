package dev.osmanjimenez.lumaplexa.ota;

import android.Manifest;
import android.app.Instrumentation;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import dev.osmanjimenez.lumaplexa.BuildConfig;
import dev.osmanjimenez.lumaplexa.MainActivity;
import dev.osmanjimenez.lumaplexa.OtaQaBackupProbe;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Tests the real native OTA facade, streaming/framing and patched Capgo
 * installer against ephemeral encrypted signed fixtures from the test APK.
 * The instrumented loopback connector is native-test-only and never ships
 * in the production app; production direct TLS transport remains fixed-host. */
@RunWith(AndroidJUnit4.class)
public class OtaIntegrationTest {
    private static final Instrumentation inst=InstrumentationRegistry.getInstrumentation();
    private static final String NAME="QA-OTA-fixture";
    private String eval(ActivityScenario<MainActivity> scenario,String js)throws Exception {
        AtomicReference<String> value=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
        scenario.onActivity(a->a.getBridge().getWebView().evaluateJavascript(js,r->{value.set(r);done.countDown();}));
        assertTrue("WebView evaluation callback",done.await(12,TimeUnit.SECONDS));return value.get();
    }
    private void waitFor(ActivityScenario<MainActivity> scenario,String js)throws Exception {
        long end=SystemClock.elapsedRealtime()+60000;String result="";
        while(SystemClock.elapsedRealtime()<end){
            try{result=eval(scenario,js);if("true".equals(result))return;}catch(IllegalStateException ignored){}
            SystemClock.sleep(250);
        }
        try{
            System.out.println("OTA failure UI: "+eval(scenario,"document.body?.innerText?.slice(0,1800)"));
            System.out.println("OTA failure metadata: "+eval(scenario,"JSON.stringify({origin:location.origin,hash:location.hash,marker:document.querySelector('meta[name=photolayra-ota-fixture]')?.content})"));
        }catch(Exception ignored){}
        fail("OTA WebView condition not met: "+js+" last="+result);
    }
    private void tap(ActivityScenario<MainActivity> scenario,String selector)throws Exception {
        String q=JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{const e=document.querySelector("+q+");if(!e)return false;e.scrollIntoView({block:'center',behavior:'instant'});return true})()"));
        SystemClock.sleep(400);
        JSONArray rect=new JSONArray(eval(scenario,"(()=>{const e=document.querySelector("+q+");const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return [x,y,devicePixelRatio,e.contains(document.elementFromPoint(x,y))]})()"));
        assertTrue("OTA tap target visible "+selector+" "+rect,rect.getBoolean(3));
        int[] origin=new int[2];scenario.onActivity(a->a.getBridge().getWebView().getLocationOnScreen(origin));
        float x=(float)(origin[0]+rect.getDouble(0)*rect.getDouble(2)),y=(float)(origin[1]+rect.getDouble(1)*rect.getDouble(2));
        long t=SystemClock.uptimeMillis();
        MotionEvent down=MotionEvent.obtain(t,t,MotionEvent.ACTION_DOWN,x,y,0),up=MotionEvent.obtain(t,t+60,MotionEvent.ACTION_UP,x,y,0);
        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{assertTrue(inst.getUiAutomation().injectInputEvent(down,true));SystemClock.sleep(60);assertTrue(inst.getUiAutomation().injectInputEvent(up,true));}finally{down.recycle();up.recycle();}
    }
    private void goGallery(ActivityScenario<MainActivity> s)throws Exception{
        eval(s,"location.hash='#/';true");
        waitFor(s,"!!document.querySelector('lm-gallery .quick-photo')&&location.origin==='https://localhost'");
    }
    private void goSettings(ActivityScenario<MainActivity> s)throws Exception{
        eval(s,"location.hash='#/settings';true");
        waitFor(s,"!!document.querySelector('lm-settings [data-ota-check],lm-settings [data-ota-activate]')");
    }
    private void connectFixture(ActivityScenario<MainActivity> s,FixtureServer server){
        s.onActivity(a->{
            PhotoLayraOtaPlugin p=(PhotoLayraOtaPlugin)a.getBridge().getPlugin("PhotoLayraOta").getInstance();
            assertNotNull(p);p.setFixtureConnector(server::open);
        });
    }
    private static byte[] readAll(InputStream in)throws IOException {
        try(InputStream source=in;ByteArrayOutputStream dest=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;while((n=source.read(buf))!=-1){dest.write(buf,0,n);if(dest.size()>11*1024*1024)throw new IOException("fixture bound");}return dest.toByteArray();
        }
    }
    private static final class FixtureServer implements Closeable {
        enum Mode {GOOD,BAD,TAMPER_MANIFEST,TAMPER_BUNDLE}
        final byte[] goodManifest,goodBundle,badManifest,badBundle;
        final ServerSocket listener; final Thread thread;
        volatile Mode mode=Mode.GOOD;volatile int manifestRequests,redirectRequests,bundleRequests;
        FixtureServer()throws Exception{
            var assets=inst.getContext().getAssets();
            goodManifest=readAll(assets.open("ota-fixtures/good-manifest.json"));goodBundle=readAll(assets.open("ota-fixtures/good.zip.enc"));
            badManifest=readAll(assets.open("ota-fixtures/bad-manifest.json"));badBundle=readAll(assets.open("ota-fixtures/bad.zip.enc"));
            listener=new ServerSocket(0,6,InetAddress.getByName("127.0.0.1"));
            thread=new Thread(()->{while(!listener.isClosed())try(Socket peer=listener.accept()){serve(peer);}catch(IOException e){if(!listener.isClosed())System.out.println("OTA fixture socket: "+e.getClass().getSimpleName());}},"photolayra-ota-fixture-server");
            thread.setDaemon(true);thread.start();
        }
        OtaTransport.Response open(URI url)throws IOException{
            String path;
            if(url.equals(OtaTransport.MANIFEST_URI))path="/manifest";
            else if("github.com".equals(url.getHost()))path="/redirect";
            else if("release-assets.githubusercontent.com".equals(url.getHost()))path="/payload";
            else throw new IOException("unexpected fixture origin");
            Socket socket=new Socket();socket.connect(new InetSocketAddress("127.0.0.1",listener.getLocalPort()),10000);socket.setSoTimeout(10000);
            try{
                socket.getOutputStream().write(("GET "+path+" HTTP/1.1\r\nHost: fixture.local\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                socket.getOutputStream().flush();
                return OtaTransport.parseHttp(new BufferedInputStream(socket.getInputStream()),socket);
            }catch(IOException e){socket.close();throw e;}
        }
        private void serve(Socket peer)throws IOException{
            peer.setSoTimeout(10000);BufferedReader request=new BufferedReader(new InputStreamReader(peer.getInputStream(),StandardCharsets.US_ASCII));
            String line=request.readLine();if(line==null)return;
            String header;do{header=request.readLine();}while(header!=null&&!header.isEmpty());
            String path=line.split(" ")[1];OutputStream out=peer.getOutputStream();Mode selected=mode;
            if(path.equals("/redirect")){
                redirectRequests++;
                out.write(("HTTP/1.1 302 Found\r\nLocation: https://release-assets.githubusercontent.com/photolayra-qa/bundle.zip.enc?fixture=1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));out.flush();return;
            }
            byte[] payload;
            if(path.equals("/manifest")){manifestRequests++;payload=(selected==Mode.BAD?badManifest:goodManifest).clone();if(selected==Mode.TAMPER_MANIFEST)payload[payload.length/2]^=1;}
            else if(path.equals("/payload")){bundleRequests++;payload=(selected==Mode.BAD?badBundle:goodBundle).clone();if(selected==Mode.TAMPER_BUNDLE)payload[payload.length/2]^=1;}
            else throw new IOException("unexpected fixture path");
            out.write(("HTTP/1.1 200 OK\r\nContent-Length: "+payload.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            for(int i=0;i<payload.length;i+=8192){out.write(payload,i,Math.min(8192,payload.length-i));}out.flush();
        }
        @Override public void close()throws IOException{listener.close();}
    }
    private void createProject(ActivityScenario<MainActivity> s)throws Exception{
        assertEquals("true",eval(s,"(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle='rgba(30,90,210,0.5)';x.fillRect(0,0,64,64);c.toBlob(b=>{const dt=new DataTransfer();dt.items.add(new File([b],'"+NAME+".png',{type:'image/png'}));const input=document.querySelector('lm-gallery input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));},'image/png');return true})()"));
        waitFor(s,"location.hash.includes('/editor/')&&document.querySelector('.project-title')?.innerText.includes('"+NAME+"')&&document.querySelector('lm-stage canvas')?.width>0");
    }
    private void collect(AccessibilityNodeInfo n,List<AccessibilityNodeInfo> all){
        if(n==null)return;all.add(n);for(int i=0;i<n.getChildCount();i++)collect(n.getChild(i),all);
    }
    private boolean tapSystemSave(){
        AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
        if(root==null||!String.valueOf(root.getPackageName()).contains("documentsui"))return false;
        List<AccessibilityNodeInfo> nodes=new ArrayList<>();collect(root,nodes);
        for(AccessibilityNodeInfo n:nodes){
            String id=String.valueOf(n.getViewIdResourceName()),t=String.valueOf(n.getText());
            if(n.isEnabled()&&n.isVisibleToUser()&&(id.endsWith(":id/action_menu_save")||t.equalsIgnoreCase("Save")||t.equalsIgnoreCase("Guardar"))){
                AccessibilityNodeInfo b=n;for(int i=0;i<3&&!b.isClickable()&&b.getParent()!=null;i++)b=b.getParent();
                if(b.performAction(AccessibilityNodeInfo.ACTION_CLICK))return true;
            }
        }return false;
    }
    private byte[] backup(ActivityScenario<MainActivity> s)throws Exception{
        tap(s,".bottom-export");
        waitFor(s,"!!document.querySelector('lm-sheet .backup button')");
        tap(s,"lm-sheet .backup button");
        long end=SystemClock.elapsedRealtime()+30000;boolean clicked=false;
        while(SystemClock.elapsedRealtime()<end){if(tapSystemSave()){clicked=true;break;}SystemClock.sleep(300);}
        assertTrue("ACTION_CREATE_DOCUMENT Save clicked",clicked);
        waitFor(s,"document.body.innerText.includes('Respaldo guardado')");
        AtomicReference<Uri> chosen=new AtomicReference<>();
        s.onActivity(a->chosen.set(OtaQaBackupProbe.take(a)));
        assertNotNull("Actual SAF document URI",chosen.get());
        byte[] bytes=readAll(inst.getTargetContext().getContentResolver().openInputStream(chosen.get()));
        assertTrue("Actual saved backup bytes",bytes.length>100);
        JSONObject json=new JSONObject(new String(bytes,StandardCharsets.UTF_8));JSONObject project=json.getJSONObject("manifest").getJSONObject("project");
        assertEquals(NAME,project.getString("name"));assertEquals(64,project.getInt("width"));assertEquals(64,project.getInt("height"));
        JSONObject assets=json.getJSONObject("data");
        JSONObject photo=project.getJSONArray("assets").getJSONObject(0);
        byte[] png=Base64.decode(assets.getString(photo.getString("id")),Base64.DEFAULT);
        Bitmap bmp=BitmapFactory.decodeByteArray(png,0,png.length);
        assertNotNull(bmp);assertEquals(64,bmp.getWidth());assertEquals(64,bmp.getHeight());assertTrue(Math.abs(Color.alpha(bmp.getPixel(2,2))-128)<=1);bmp.recycle();
        return bytes;
    }
    private void restore(ActivityScenario<MainActivity> s,byte[] saved)throws Exception{
        goGallery(s);String encoded=Base64.encodeToString(saved,Base64.NO_WRAP);
        assertEquals("true",eval(s,"(()=>{const b=Uint8Array.from(atob('"+encoded+"'),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([b],'"+NAME+".lumaplexa.json',{type:'application/json'}));const input=document.querySelector('lm-gallery input[accept*=json]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()"));
        waitFor(s,"location.hash.includes('/editor/')&&document.querySelector('.project-title')?.innerText.includes('"+NAME+" (importado)')&&!!document.querySelector('lm-stage canvas')");
    }
    private void inspectCurrent(ActivityScenario<MainActivity> s,String version)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+30000;
        while(SystemClock.elapsedRealtime()<deadline){
            eval(s,"window.__otaCurrent=null;Capacitor.nativePromise('CapacitorUpdater','current',{}).then(v=>window.__otaCurrent=v);true");
            SystemClock.sleep(300);
            if("true".equals(eval(s,"window.__otaCurrent?.bundle?.version?.includes('"+version+"')&&window.__otaCurrent?.bundle?.status==='success'")))return;
        }
        fail("Current healthy verified bundle not observed: "+version);
    }
    private void status(ActivityScenario<MainActivity> s)throws Exception{
        eval(s,"window.__otaStatus=null;Capacitor.nativePromise('PhotoLayraOta','status',{}).then(v=>window.__otaStatus=v);true");
        waitFor(s,"!!window.__otaStatus&&window.__otaStatus.enabled===true");
    }
    @Test public void signedUpdatePersistsAndFailedBundleRollsBack()throws Exception{
        assertTrue("Fixture only",BuildConfig.PHOTOLAYRA_OTA_FIXTURE);
        assertEquals(PackageManager.PERMISSION_GRANTED,inst.getTargetContext().checkSelfPermission(Manifest.permission.INTERNET));
        try(FixtureServer server=new FixtureServer();ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
            goGallery(s);connectFixture(s,server);createProject(s);
            byte[] saved=backup(s);System.out.println("OTA QA actual SAF backup bytes/alpha verified");
            // Use native Back to close the export and editor safely; existing project must survive.
            inst.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);SystemClock.sleep(400);
            inst.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);goGallery(s);goSettings(s);
            System.out.println("OTA QA invalid manifest");server.mode=FixtureServer.Mode.TAMPER_MANIFEST;tap(s,"[data-ota-check]");
            waitFor(s,"document.body.innerText.includes('No hay una actualización firmada compatible')&&!!document.querySelector('[data-ota-check]')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            System.out.println("OTA QA tampered ciphertext");server.mode=FixtureServer.Mode.TAMPER_BUNDLE;tap(s,"[data-ota-check]");
            waitFor(s,"!!document.querySelector('[data-ota-download]')");tap(s,"[data-ota-download]");
            waitFor(s,"document.body.innerText.includes('No se pudo descargar o validar')&&!!document.querySelector('[data-ota-check]')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            System.out.println("OTA QA good signed stage or replay");server.mode=FixtureServer.Mode.GOOD;tap(s,"[data-ota-check]");
            waitFor(s,"!!document.querySelector('[data-ota-download]')");tap(s,"[data-ota-download]");
            waitFor(s,"!!document.querySelector('[data-ota-activate]')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===1&&window.__otaStatus.pending&&!window.__otaStatus.activationRequested&&!document.querySelector('meta[name=photolayra-ota-fixture]')"));
            tap(s,"[data-ota-activate]");
            waitFor(s,"document.querySelector('meta[name=photolayra-ota-fixture]')?.content==='good'&&location.origin==='https://localhost'&&!!document.querySelector('lm-gallery h1,lm-settings h1')");
            inspectCurrent(s,"1.4.1");
            goSettings(s);waitFor(s,"document.body.innerText.includes(\'Versión web 1.4.1\')&&document.body.innerText.includes(\'Android 1.4.0\')");
            goGallery(s);
            waitFor(s,"Array.from(document.querySelectorAll('.open-project')).some(e=>e.innerText.includes('"+NAME+"'))");
            tap(s,".open-project[aria-label='Abrir "+NAME+"']");
            waitFor(s,"document.querySelector('.project-title')?.innerText.includes('"+NAME+"')&&!!document.querySelector('lm-stage canvas')");
            inst.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);goGallery(s);
            // Reload retained all IndexedDB bytes; restore the actual SAF backup after update.
            restore(s,saved);inst.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);goGallery(s);goSettings(s);connectFixture(s,server);
            System.out.println("OTA QA signed bad readiness fixture");server.mode=FixtureServer.Mode.BAD;tap(s,"[data-ota-check]");
            waitFor(s,"!!document.querySelector('[data-ota-download]')");tap(s,"[data-ota-download]");
            waitFor(s,"!!document.querySelector('[data-ota-activate]')");
            tap(s,"[data-ota-activate]");
            waitFor(s,"document.querySelector('meta[name=photolayra-ota-fixture]')?.content==='bad'&&location.origin==='https://localhost'");
            // Bad signed fixture intentionally calls no notifyAppReady. Capgo must
            // actually roll back to the previously successful good local bundle.
            waitFor(s,"document.querySelector('meta[name=photolayra-ota-fixture]')?.content==='good'&&!!document.querySelector('lm-gallery h1,lm-settings h1')&&location.origin==='https://localhost'");
            inspectCurrent(s,"1.4.1");
            goGallery(s);waitFor(s,"Array.from(document.querySelectorAll('.open-project')).filter(e=>e.innerText.includes('"+NAME+"')).length>=2");
            goSettings(s);connectFixture(s,server);status(s);
            assertEquals("true",eval(s,"window.__otaStatus.revision===2&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.GOOD;tap(s,"[data-ota-check]");
            waitFor(s,"document.body.innerText.includes('No hay una actualización firmada compatible')&&!!document.querySelector('[data-ota-check]')");
            assertTrue("Manifest stream, CDN redirect and encrypted bundle transfer",server.manifestRequests>=5&&server.redirectRequests>=3&&server.bundleRequests>=3);
            System.out.println("PhotoLayra signed OTA fixture: manifest/bundle tamper rejected; good actual streamed staged bundle activated, DB+SAF backup restored, bad actual bundle rolled back, replay rejected.");
        }
    }
}
