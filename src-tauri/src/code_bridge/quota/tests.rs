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
            turn_cost: Some(0.15),
        },
        revision: "specific-head".into(),
        created: now(),
        run: None,
    }
}
fn armed(wait: Wait, path: PathBuf) -> Active {
    let mut e = Active::new(wait, now(), Some(8));
    e.awake = Some(awake::Awake::simulated());
    e.journal = Some(path);
    e
}

#[test]
fn partial_caps_and_unknown_or_unpinned_sessions_do_not_opt_in() {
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

#[test]
fn original_run_caps_survive_a_new_launch_without_a_fresh_allowance() {
    let mut request = spec();
    request["autonomy"] = json!({"stopByHost":true,"maxIterations":100,"maxCostUsd":10.0});
    let original = launch(&request).expect("preserve both caps for an authorized Run");
    assert_eq!(original.spawn_request()["autonomy"], request["autonomy"]);
    assert_eq!(launch(&original.spawn_request()), Some(original));
}

#[test]
fn retry_preserves_run_deadline_caps_and_counters_on_disk_and_in_pending_events() {
    for launched_as_run in [true, false] {
        let mut w = fixture();
        if launched_as_run {
            let mut request = spec();
            request["autonomy"] = json!({"stopByHost":true,"maxIterations":80,"maxCostUsd":9});
            w.launch = launch(&request).unwrap();
        }
        let start = w.created;
        let root = std::env::temp_dir().join(format!("code-run-{}", w.attempt));
        let mut e = Active::new(w, now(), Some(7));
        let run = json!({"iteration":77,"maxIterations":80,"costUsd":8.5,"maxCostUsd":9});
        if launched_as_run {
            assert!(!e.bind_run(None));
            assert!(e.wait.persist(&root).is_none());
            for (field, value) in [("maxIterations", json!(100)), ("maxCostUsd", json!(10))] {
                let mut wider = run.clone();
                wider[field] = value;
                assert!(!e.bind_run(Some(wider)));
            }
        }
        for (field, value) in [
            ("iteration", json!(80)),
            ("iteration", json!(0)),
            ("iteration", json!(1.5)),
            ("maxIterations", json!(101)),
            ("costUsd", json!(9)),
            ("costUsd", json!(-1)),
            ("costUsd", json!(0.14)),
            ("maxCostUsd", json!(11)),
            ("costUsd", json!("0")),
            ("prompt", json!("no")),
        ] {
            let mut invalid = run.clone();
            invalid[field] = value;
            assert!(!e.bind_run(Some(invalid)), "{field}");
        }
        assert!(!e.bind_run(Some(Value::Null)));
        assert!(e.bind_run(Some(run.clone())));
        let file = e.wait.persist(&root).unwrap();
        let mut e = armed(e.wait, file.clone());
        assert!(e.bind_run(Some(run.clone())));
        assert!(!e.bind_run(None));
        let mut different = run.clone();
        different["iteration"] = json!(1);
        assert!(!e.bind_run(Some(different.clone())));
        let due = e.due;
        e.checking = Some(Instant::now());
        assert!(e.postpone(due + 60000, due));
        let recovered = Wait::load(&file, "alice", due).unwrap();
        assert_eq!(recovered.created, start);
        let mut resumed = armed(recovered, file.clone());
        assert!(!resumed.can_check("alice", due + 59999));
        assert!(resumed.can_check("alice", due + 60000));
        let snapshot = resumed.state(true)["run"].clone();
        assert_eq!(snapshot["iteration"], 77);
        assert_eq!(snapshot["costUsd"], 8.5);
        assert_eq!(snapshot["maxCostUsd"], 9.0);
        assert_eq!(snapshot["maxIterations"], 80);
        assert_eq!(resumed.wait.probe()["run"], snapshot);
        for kind in ["quota_wait", "quota_started", "quota_refused"] {
            let event = resumed.wait.event(kind, resumed.due);
            assert_eq!(event["run"], snapshot);
            assert_eq!(event["expires_at"], iso(start + MAX_WAIT).unwrap());
        }
        assert!(!resumed.wait.runner_ready(&json!({"type":"__quota_ready"})));
        assert!(!resumed
            .wait
            .runner_ready(&json!({"type":"__quota_ready","run":different})));
        assert!(resumed
            .wait
            .runner_ready(&json!({"type":"__quota_ready","run":run})));
        resumed.checking = Some(Instant::now());
        assert!(resumed
            .claim(true, Some("specific-head"), resumed.due)
            .is_some());
        assert!(resumed
            .claim(true, Some("specific-head"), resumed.due)
            .is_none());
        assert!(!file.exists());
        fs::remove_dir(&root).unwrap();
    }
}

#[test]
fn failed_journal_removal_must_remain_retryable_before_confirming_a_cancellation() {
    let w = fixture();
    let dir = std::env::temp_dir().join(format!("code-retry-{}", w.attempt));
    fs::create_dir_all(&dir).unwrap();
    let mut e = armed(w, dir.clone());
    assert!(!e.remove());
    fs::remove_dir(&dir).unwrap();
    assert!(e.reserved());
    assert!(e.awake.is_none());
}

#[test]
fn cancellation_receipt_survives_a_page_reload_only_for_the_same_unclaimed_wait() {
    let mut records = Records::default();
    for claimed in [false, true] {
        let w = fixture();
        let attempt = w.attempt.clone();
        let expiry = w.created + MAX_WAIT;
        let root = std::env::temp_dir().join(format!("code-cancel-{attempt}"));
        let file = w.persist(&root).unwrap();
        let mut e = armed(w, file.clone());
        e.checking = Some(Instant::now());
        if claimed {
            assert!(e.claim(true, Some("specific-head"), e.due).is_some());
        }
        records.entries.insert(attempt.clone(), e);
        assert!(!records.cancel("bob", "sample", &attempt));
        assert_eq!(records.cancel("alice", "sample", &attempt), !claimed);
        assert!(!file.exists());
        assert_eq!(records.cancel("alice", "sample", &attempt), !claimed);
        assert!(!records.cancel("alice:other", "sample", &attempt));
        assert!(!records.cancel("alice", "different", &attempt));
        assert!(!records.cancel("alice", "sample", "unknown"));
        records.prune(expiry);
        assert!(!records.cancel("alice", "sample", &attempt));
        fs::remove_dir(&root).unwrap();
    }
}

#[test]
fn ending_a_window_revokes_its_offers_and_waits_even_during_a_check() {
    let agents = Sidecars::default();
    let root = std::env::temp_dir().join(format!("code-close-{}", uuid::Uuid::new_v4()));
    let mut paths = Vec::new();
    let mut ids = Vec::new();
    let mut inhibitors = Vec::new();
    for owner in ["alice:main", "alice:main", "alice:main-2", "bob:other"] {
        let mut wait = fixture();
        wait.launch.owner = owner.into();
        wait.launch.session = format!("s{}", ids.len());
        let path = wait.persist(&root).unwrap();
        let mut active = armed(wait, path.clone());
        let (hold, stop) = awake::Awake::observed();
        active.awake = Some(hold);
        inhibitors.push(stop);
        if ids.is_empty() {
            active.checking = Some(Instant::now());
        } else {
            active.gen = None;
        }
        ids.push(active.wait.attempt.clone());
        paths.push(path);
        agents
            .quota
            .0
            .lock()
            .unwrap()
            .entries
            .insert(active.wait.attempt.clone(), active);
    }
    let mut offer = fixture();
    offer.launch.owner = "alice:main".into();
    let offered = offer.attempt.clone();
    agents
        .quota
        .0
        .lock()
        .unwrap()
        .entries
        .insert(offered.clone(), Active::new(offer, now(), Some(1)));

    // A document reload keeps the waits eligible for reattachment.
    agents.soltar_janela("main");
    assert!(paths.iter().all(|path| path.exists()));
    assert_eq!(agents.quota.0.lock().unwrap().entries.len(), 5);
    use std::sync::mpsc::TryRecvError;
    assert!(inhibitors
        .iter()
        .all(|rx| rx.try_recv() == Err(TryRecvError::Empty)));

    // Sign-out, account replacement and destruction all end the window.
    agents.kill_one("main");
    agents.kill_one("main");
    let records = agents.quota.0.lock().unwrap();
    for i in 0..2 {
        assert!(
            !paths[i].exists(),
            "restart journal survived window teardown"
        );
        assert!(Wait::load(&paths[i], "alice:reopened", now()).is_none());
        assert!(!records.entries.contains_key(&ids[i]));
        assert_eq!(inhibitors[i].try_recv(), Err(TryRecvError::Disconnected));
    }
    assert!(!records.entries.contains_key(&offered));
    assert_eq!(records.entries.len(), 2);
    for i in 2..4 {
        assert!(paths[i].exists());
        assert_eq!(inhibitors[i].try_recv(), Err(TryRecvError::Empty));
    }
    drop(records);
    agents.kill_one("main-2");
    agents.kill_one("other");
    fs::remove_dir(root).unwrap();
}
