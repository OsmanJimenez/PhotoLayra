package dev.osmanjimenez.lumaplexa;
import static org.junit.Assert.*;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.junit.Test;

public class PhotoFilesPluginTest {
    @Test public void boundedCopyPreservesBytes() throws Exception {
        byte[] bytes = new byte[65771];
        for(int i=0;i<bytes.length;i++)bytes[i]=(byte)i;
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        assertEquals(bytes.length,PhotoFilesPlugin.copyBounded(new ByteArrayInputStream(bytes),out,bytes.length));
        assertArrayEquals(bytes,out.toByteArray());
    }
    @Test public void rejectsBeyondLimitBeforeWritingExtraBytes() throws Exception {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try {
            PhotoFilesPlugin.copyBounded(new ByteArrayInputStream(new byte[66000]),out,65536);
            fail("Must reject oversized input");
        }catch(IOException expected){assertEquals(65536,out.size());}
    }
}
