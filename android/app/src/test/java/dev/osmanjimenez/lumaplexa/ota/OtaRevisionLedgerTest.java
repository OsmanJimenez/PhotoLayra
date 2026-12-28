package dev.osmanjimenez.lumaplexa.ota;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.IOException;

public class OtaRevisionLedgerTest {
    static final class Stored implements OtaRevisionLedger.Persistence {
        OtaRevisionLedger.State value=new OtaRevisionLedger.State(0,0,"",0,"");
        boolean fail;
        @Override public OtaRevisionLedger.State read(){return value;}
        @Override public void commit(OtaRevisionLedger.State s)throws IOException{
            if(fail)throw new IOException("fixture failure");value=s;
        }
    }
    @Test public void reservesWithoutAdvancingConfirmedThenCommitsLocalStage()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        l.reserve(1);assertEquals(0,l.state().confirmed);assertEquals(1,l.state().floor());
        l.attach(1,"signedBundle");l.confirm(1,"signedBundle");
        assertEquals(1,l.state().confirmed);assertEquals(0,l.state().reserved);
        assertEquals("signedBundle",l.state().scheduledId);
    }
    @Test public void simulatedRestartKeepsReservedFloorAndCandidate()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        l.reserve(2);l.attach(2,"candidate");
        OtaRevisionLedger afterRestart=new OtaRevisionLedger(p);
        assertEquals(2,afterRestart.state().floor());
        assertEquals("candidate",afterRestart.state().candidateId);
        assertThrows(IOException.class,()->afterRestart.reserve(2));
        assertThrows(IOException.class,()->afterRestart.reserve(1));
        afterRestart.confirm(2,"candidate");assertEquals(2,afterRestart.state().confirmed);
    }
    @Test public void rollbackOrActivationClearsStagedRecordWithoutDecreasingHighWater()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        l.reserve(3);l.attach(3,"staged");l.confirm(3,"staged");l.clearScheduled("staged");
        assertEquals(3,l.state().confirmed);assertEquals("",l.state().scheduledId);
        assertThrows(IOException.class,()->l.reserve(3));assertThrows(IOException.class,()->l.reserve(2));
        l.reserve(4);assertEquals(4,l.state().floor());
    }
    @Test public void reservationFailureBeforeInstallCanRestoreEarlierQuarantine()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        l.reserve(1); // uncertain older reservation remains quarantined
        OtaRevisionLedger.State previous=l.reserve(2);l.abandonBeforeSchedule(2,previous);
        assertEquals(1,l.state().floor());assertEquals(0,l.state().confirmed);
    }
    @Test public void cannotAbandonPersistedCandidate()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        OtaRevisionLedger.State previous=l.reserve(1);l.attach(1,"stage");
        assertThrows(IOException.class,()->l.abandonBeforeSchedule(1,previous));assertEquals(1,l.state().floor());
    }
    @Test public void stagedUpdateMustBeActivatedOrClearedBeforeNewReservation()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        l.reserve(1);l.attach(1,"stage");l.confirm(1,"stage");
        assertThrows(IOException.class,()->l.reserve(2));assertEquals("stage",l.state().scheduledId);
        assertThrows(IOException.class,()->l.clearScheduled("other"));l.clearScheduled("stage");l.reserve(2);
    }
    @Test public void storageFailureAtReservationPreventsInstallationAndCommitFailureKeepsFloor()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        p.fail=true;assertThrows(IOException.class,()->l.reserve(1));assertEquals(0,l.state().floor());
        p.fail=false;l.reserve(1);l.attach(1,"stage");p.fail=true;
        assertThrows(IOException.class,()->l.confirm(1,"stage"));assertEquals(1,l.state().floor());
        assertEquals(0,l.state().confirmed);assertEquals("stage",l.state().candidateId);
        p.fail=false;l.confirm(1,"stage");assertEquals(1,l.state().confirmed);
    }
    @Test public void rejectsMismatchedCandidateAndUnsafeRevision()throws Exception{
        Stored p=new Stored();OtaRevisionLedger l=new OtaRevisionLedger(p);
        assertThrows(IOException.class,()->l.reserve(OtaRevisionLedger.MAX_JS_REVISION+1));
        l.reserve(1);
        assertThrows(IOException.class,()->l.attach(2,"stage"));
        assertThrows(IOException.class,()->l.attach(1,"../stage"));
        l.attach(1,"stage");
        assertThrows(IOException.class,()->l.confirm(1,"other"));
        assertThrows(IOException.class,()->l.confirm(2,"stage"));
    }
}
