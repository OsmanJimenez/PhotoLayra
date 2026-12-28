package dev.osmanjimenez.lumaplexa.ota;

import java.io.IOException;

/**
 * Native-only anti-rollback ledger. Persistence.commit must synchronously and
 * atomically persist all state fields. A reservation survives process death;
 * only a strictly newer revision can supersede an uncertain reservation.
 */
final class OtaRevisionLedger {
    static final long MAX_JS_REVISION=9007199254740991L;
    static final class State {
        final long confirmed, reserved, scheduledRevision;
        final String candidateId,scheduledId;
        State(long confirmed,long reserved,String candidateId,long scheduledRevision,String scheduledId) {
            if(confirmed<0||confirmed>MAX_JS_REVISION||reserved<0||reserved>MAX_JS_REVISION
                    ||reserved!=0&&reserved<=confirmed||scheduledRevision<0||scheduledRevision>confirmed
                    ||candidateId==null||scheduledId==null||!candidateId.isEmpty()&&reserved==0
                    ||scheduledId.isEmpty()!=(scheduledRevision==0)
                    ||!validIdOrEmpty(candidateId)||!validIdOrEmpty(scheduledId))
                throw new IllegalArgumentException("invalid OTA ledger");
            this.confirmed=confirmed;this.reserved=reserved;this.candidateId=candidateId;
            this.scheduledRevision=scheduledRevision;this.scheduledId=scheduledId;
        }
        long floor(){return Math.max(confirmed,reserved);}
    }
    interface Persistence {
        State read()throws IOException;
        void commit(State state)throws IOException;
    }
    private final Persistence p;
    OtaRevisionLedger(Persistence p){this.p=p;}
    State state()throws IOException{return p.read();}
    State reserve(long revision)throws IOException {
        State before=state();
        if(revision<=before.floor()||revision>MAX_JS_REVISION||!before.scheduledId.isEmpty())
            throw new IOException("OTA revision not eligible");
        p.commit(new State(before.confirmed,revision,"",before.scheduledRevision,before.scheduledId));
        return before;
    }
    void attach(long revision,String bundleId)throws IOException {
        State s=state();
        if(s.reserved!=revision||!s.candidateId.isEmpty()||!validId(bundleId))
            throw new IOException("OTA reservation mismatch");
        p.commit(new State(s.confirmed,revision,bundleId,s.scheduledRevision,s.scheduledId));
    }
    void confirm(long revision,String id)throws IOException {
        State s=state();
        if(s.reserved!=revision||!s.candidateId.equals(id)||!validId(id))
            throw new IOException("OTA stage mismatch");
        p.commit(new State(revision,0,"",revision,id));
    }
    // Only safe before any installed candidate was durably recorded.
    void abandonBeforeSchedule(long revision,State previous)throws IOException {
        State now=state();
        if(now.reserved!=revision||!now.candidateId.isEmpty()||now.confirmed!=previous.confirmed
                || previous.floor()>=revision)
            throw new IOException("OTA reservation cannot be abandoned");
        p.commit(previous);
    }
    void clearScheduled(String id)throws IOException {
        State s=state();
        if(!s.scheduledId.equals(id)||id.isEmpty())throw new IOException("OTA stage mismatch");
        p.commit(new State(s.confirmed,s.reserved,s.candidateId,0,""));
    }
    private static boolean validIdOrEmpty(String id){return id.isEmpty()||validId(id);}
    private static boolean validId(String id){return id!=null&&id.matches("[A-Za-z0-9_-]{1,128}");}
}
