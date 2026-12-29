use super::*;

fn spec() -> Value {
    json!({"engine":"claude","projectDir":"/demo","model":"example","modelDoClaude":true,
        "quotaNewTurn":true,"retomavel":true,"approval":"manual","sessao":"sample",
        "meta":{"projectId":42,"rotulo":"Test"},"autonomy":{"stopByHost":true},
        "apiKey":"never persist this","old_prompt":"do not repeat"})
}
fn launch(v: &Value) -> Option<Launch> {
    let info = sessao::info_da_sessao(v.get("meta"), "/demo", "claude", "manual");
    Launch::new(v, &info, "profile", "alice")
}
fn fixture() -> Wait {
    Wait {
        launch: launch(&spec()).unwrap(),
        attempt: uuid::Uuid::new_v4().to_string(),
        proof: Proof {
            session: uuid::Uuid::new_v4().to_string(),
            identity: "0".repeat(64),
            marker: "f".repeat(64),
            window: "five_hour".into(),
            reset: now() + 3000,
            spent: Some(2.15),
        },
        revision: "specific-head".into(),
        created: now(),
    }
}
fn armed(wait: Wait, path: PathBuf) -> Active {
    let mut e = Active::new(wait, now(), Some(8));
    e.awake = Some(awake::Awake::simulated());
    e.journal = Some(path);
    e
}

#[test]
fn constrained_runs_and_unknown_or_unpinned_sessions_do_not_opt_in() {
    let l = launch(&spec()).unwrap();
    assert_eq!(launch(&l.spawn_request()), Some(l));
    for (k, value) in [
        ("quotaNewTurn", json!(false)),
        ("modelDoClaude", json!(false)),
        ("autonomy", json!({"maxCostUsd":10})),
        ("autonomy", json!({"maxIterations":2})),
        ("model", json!("")),
        ("approval", json!("plan")),
        ("retomavel", json!(false)),
    ] {
        let mut v = spec();
        v[k] = value;
        assert!(launch(&v).is_none(), "{k}");
    }
}

#[test]
fn private_controls_cannot_use_the_page_send_channel() {
    let ledger = Ledger::default();
    for kind in [
        "__quota_check",
        "__quota_restore",
        "__quota_commit",
        "__quota_cancel",
    ] {
        assert!(!ledger.allow_page_input("alice", "sample", &json!({"type":kind})));
    }
    assert!(ledger.allow_page_input("alice", "sample", &json!({"type":"user"})));
}

#[test]
fn linux_mac_and_windows_share_the_same_fixed_deadline_and_recheck_rule() {
    let w = fixture();
    let start = w.created;
    let due = w.proof.reset;
    let dir = std::env::temp_dir().join(format!("code-due-{}", w.attempt));
    let file = w.persist(&dir).unwrap();
    let mut e = armed(w, file.clone());
    assert!(!e.can_check("bob", due));
    assert!(!e.can_check("alice", due - 1));
    assert!(e.can_check("alice", due));
    e.checking = Some(Instant::now());
    assert!(!e.can_check("alice", due));
    assert!(e.postpone(due, due));
    assert_eq!(e.due, due + 60_000);
    let restored = Wait::load(&file, "alice", due).unwrap();
    assert_eq!(restored.proof.reset, e.due);
    assert_eq!(restored.created, start);
    assert!(!e.can_check("alice", due + 59_999));
    assert!(e.can_check("alice", due + 60_000));
    e.checking = Some(Instant::now());
    assert!(!e.postpone(start + MAX_WAIT, due + 60_000));
    assert!(!e.valid("alice", start + MAX_WAIT));
    assert!(!e.valid("alice", start - 1));
    assert!(e.remove());
    fs::remove_dir(&dir).unwrap();
}

#[test]
fn a_wait_survives_restart_for_its_verified_owner_and_only_one_window_claims_it() {
    let w = fixture();
    let root = std::env::temp_dir().join(format!("code-quota-{}", w.attempt));
    let file = w.persist(&root).unwrap();
    assert!(w.persist(&root).is_none());
    assert!(Wait::load(&file, "bob", now()).is_none());
    assert!(Wait::load(&file, "bob:main", now()).is_none());
    let recovered = Wait::load(&file, "alice:main", now()).unwrap();
    assert!(recovered.eligible("alice:main", now()));
    assert!(!recovered.eligible("alice:win-open-1", now()));
    let stored = fs::read_to_string(&file).unwrap();
    assert!(
        !stored.contains("never persist")
            && !stored.contains("do not repeat")
            && !stored.contains("rotulo")
    );
    let copy = Wait::load(&file, "alice", now()).unwrap();
    assert_eq!(copy.launch, w.launch);
    let mut wire = Vec::new();
    assert!(Restore(copy.clone()).bind(&mut wire));
    let msg: Value = serde_json::from_slice(&wire).unwrap();
    assert_eq!(msg["proof"]["session"], w.proof.session);
    let event = w.event("quota_offer", w.proof.reset).to_string();
    for private in [
        &w.proof.identity,
        &w.proof.session,
        &w.proof.marker,
        &w.revision,
        &w.launch.owner,
    ] {
        assert!(!event.contains(private));
    }
    let mut first = armed(w, file.clone());
    let mut second = armed(copy, file.clone());
    assert!(first.remove());
    assert!(!second.remove());
    assert!(Wait::load(&file, "alice", now()).is_none());
    fs::remove_dir(&root).unwrap();
}

#[test]
fn cancellation_during_verification_releases_the_wait_and_removes_restart_state() {
    let w = fixture();
    let ledger = Ledger::default();
    let root = std::env::temp_dir().join(format!("code-quota-{}", w.attempt));
    let file = w.persist(&root).unwrap();
    let mut entry = armed(w.clone(), file.clone());
    entry.checking = Some(Instant::now());
    ledger
        .0
        .lock()
        .unwrap()
        .entries
        .insert(w.attempt.clone(), entry);
    assert!(!ledger.allow_launch("alice", "sample", Some(&w.launch), None));
    assert!(!ledger.allow_page_input("alice", "sample", &json!({"type":"user"})));
    ledger.stop("bob", "sample");
    assert!(file.exists());
    ledger.stop("alice", "sample");
    assert!(!file.exists());
    assert!(ledger.0.lock().unwrap().entries.is_empty());
    assert!(ledger.allow_launch("alice", "sample", Some(&w.launch), None));
    fs::remove_dir(&root).unwrap();
}

#[test]
fn malformed_or_expired_waits_never_authorize_a_turn() {
    let mut w = fixture();
    let at = w.created;
    for due in [0, at, at + MAX_WAIT, at + MAX_WAIT + 1] {
        w.proof.reset = due;
        assert!(!w.eligible("alice", at));
    }
    w.proof.reset = at + 1;
    assert!(w.eligible("alice", at));
    w.proof.window = "overage".into();
    assert!(!w.eligible("alice", at));
    w.proof.window = "seven_day".into();
    w.proof.marker.clear();
    assert!(!w.eligible("alice", at));
}

#[test]
fn only_an_authorized_verified_current_revision_can_consume_one_new_turn() {
    for (permission, revision, eligible) in [
        (true, Some("specific-head"), true),
        (true, Some("changed"), false),
        (true, None, false),
        (false, Some("specific-head"), false),
    ] {
        let wait = fixture();
        let dir = std::env::temp_dir().join(format!("code-claim-{}", wait.attempt));
        let path = wait.persist(&dir).unwrap();
        let mut entry = armed(wait, path.clone());
        entry.checking = Some(Instant::now());
        let command = entry.claim(permission, revision, entry.due);
        assert_eq!(command.is_some(), eligible);
        assert!(!path.exists());
        assert!(entry.awake.is_none());
        if let Some(command) = command {
            let message: Value = serde_json::from_str(&command).unwrap();
            assert_eq!(message["type"], "__quota_commit");
            assert_eq!(message["text"], MESSAGE);
            assert_eq!(message["expires"], entry.wait.created + MAX_WAIT);
            assert!(entry.committing);
            assert!(entry.claim(true, revision, entry.due).is_none());
        }
        fs::remove_dir(&dir).unwrap();
    }
}
