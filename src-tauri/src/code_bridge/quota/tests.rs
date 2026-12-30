use super::*;

fn spec() -> Value {
    json!({"engine":"claude","projectDir":"/demo","model":"example","modelDoClaude":true,
        "quotaNewTurn":true,"quotaApproval":true,"retomavel":true,"approval":"manual","sessao":"sample",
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
        ("quotaApproval", json!(false)),
        ("approval", json!("auto")),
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
    e.prepare_restart(due);
    let restored = Wait::load(&file.with_extension("restart"), "alice", due).unwrap();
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
    assert!(Wait::load(&file, "alice:main", now()).is_none());
    let agents = Sidecars::default();
    agents
        .quota
        .0
        .lock()
        .unwrap()
        .entries
        .insert(w.attempt.clone(), armed(w.clone(), file.clone()));
    agents.kill_all();
    let handoff = file.with_extension("restart");
    assert!(Wait::load(&handoff, "bob", now()).is_none());
    assert!(Wait::load(&handoff, "bob:main", now()).is_none());
    let recovered = Wait::load(&handoff, "alice:main", now()).unwrap();
    assert!(Wait::load(&handoff, "alice:other", now()).is_none());
    assert!(Wait::load(&file, "alice:other", now()).is_none());
    assert!(recovered.eligible("alice:main", now()));
    assert!(!recovered.eligible("alice:win-open-1", now()));
    let stored = fs::read_to_string(&file).unwrap();
    assert!(
        !stored.contains("never persist")
            && !stored.contains("do not repeat")
            && !stored.contains("rotulo")
    );
    let current = armed(recovered, file.clone());
    current.prepare_restart(now());
    let copy = Wait::load(&handoff, "alice", now()).unwrap();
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
        e.prepare_restart(due);
        let recovered = Wait::load(&file.with_extension("restart"), "alice", due).unwrap();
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
        assert!(!resumed
            .wait
            .runner_ready(&json!({"type":"__quota_ready","approval":"manual"})));
        assert!(!resumed
            .wait
            .runner_ready(&json!({"type":"__quota_ready","approval":"manual","run":different})));
        assert!(resumed
            .wait
            .runner_ready(&json!({"type":"__quota_ready","approval":"manual","run":run})));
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

#[cfg(unix)]
pub(in super::super) fn check_revocation(owner: &str, mode: u32, end: impl FnOnce(&Sidecars)) {
    use std::os::unix::fs::PermissionsExt;
    let agents = Sidecars::default();
    let mut w = fixture();
    w.launch.owner = owner.into();
    let dir = std::env::temp_dir().join(format!("wait-denied-{}", w.attempt));
    let path = w.persist(&dir).unwrap();
    let mut entry = armed(w.clone(), path.clone());
    let (hold, stop) = awake::Awake::observed();
    entry.awake = Some(hold);
    entry.checking = Some(Instant::now());
    agents
        .quota
        .0
        .lock()
        .unwrap()
        .entries
        .insert(w.attempt.clone(), entry);
    fs::set_permissions(&path, fs::Permissions::from_mode(mode)).unwrap();
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o500)).unwrap();
    end(&agents);
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(
        stop.try_recv(),
        Err(std::sync::mpsc::TryRecvError::Disconnected)
    );
    assert!(agents.quota.0.lock().unwrap().entries.is_empty());
    // Exit with a writable directory. The revoked wait must not be handed off.
    agents.kill_all();
    let next = format!("{}:new", partition(owner));
    let restored = fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .any(|f| Wait::load(&f.path(), &next, now()).is_some());
    fs::remove_dir_all(dir).unwrap();
    assert!(!restored, "revoked consent was recovered in another window");
}

#[test]
fn the_process_approval_is_visible_and_must_match_before_consuming_a_wait() {
    let mut w = fixture();
    let mut v = spec();
    v["approval"] = json!("auto");
    let info = sessao::info_da_sessao(v.get("meta"), "/demo", "claude", "auto");
    w.launch = Launch::new(&v, &info, "profile", "alice").unwrap();
    for kind in [
        "quota_offer",
        "quota_wait",
        "quota_started",
        "quota_refused",
    ] {
        assert_eq!(w.event(kind, w.proof.reset)["approval"], "auto");
    }
    assert!(!w.runner_ready(&json!({"type":"__quota_ready","approval":"manual"})));
    assert!(!w.runner_ready(&json!({"type":"__quota_ready"})));
    assert!(w.runner_ready(&json!({"type":"__quota_ready","approval":"auto"})));
}

#[test]
fn a_crash_or_an_old_journal_cannot_reauthorize_a_turn() {
    let w = fixture();
    let root = std::env::temp_dir().join(format!("wait-crash-{}", w.attempt));
    let active = w.persist(&root).unwrap();
    let old = active.with_extension("json");
    fs::copy(&active, &old).unwrap();
    for file in [&active, &old] {
        assert!(Wait::load(file, "alice:new", now()).is_none());
    }
    let e = armed(w, active.clone());
    e.prepare_restart(now());
    let handoff = active.with_extension("restart");
    let wait = Wait::load(&handoff, "alice:new", now()).unwrap();
    let mut e = armed(wait, active.clone());
    e.awake.take();
    e.prepare_restart(now());
    assert!(!handoff.exists());
    assert!(Wait::load(&active, "alice:next", now()).is_none());
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn a_failed_cancel_or_an_unwritable_exit_never_passes_on_a_wait() {
    use std::os::unix::fs::PermissionsExt;
    for cancel in [false, true] {
        let agents = Sidecars::default();
        let wait = fixture();
        let id = wait.attempt.clone();
        let dir = std::env::temp_dir().join(format!("wait-cancel-{id}"));
        let path = wait.persist(&dir).unwrap();
        agents
            .quota
            .0
            .lock()
            .unwrap()
            .entries
            .insert(id.clone(), armed(wait, path.clone()));
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o500)).unwrap();
        if cancel {
            assert!(!agents
                .quota
                .0
                .lock()
                .unwrap()
                .cancel("alice", "sample", &id));
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
        }
        agents.kill_all();
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
        assert!(!path.with_extension("restart").exists());
        assert!(Wait::load(&path, "alice:other", now()).is_none());
        fs::remove_dir_all(dir).unwrap();
    }
}

#[test]
fn a_runner_cannot_approve_a_turn_at_another_level() {
    let w = fixture();
    assert!(!w.runner_ready(&json!({"type":"__quota_ready","approval":"auto"})));
    assert!(!w.runner_ready(&json!({"type":"__quota_ready"})));
}

#[test]
fn codex_offers_the_sandbox_even_when_the_page_selected_manual() {
    let mut w = fixture();
    let mut v = spec();
    v["engine"] = json!("codex");
    v["modelDoCodex"] = json!(true);
    let info = sessao::info_da_sessao(v.get("meta"), "/demo", "codex", "manual");
    w.launch = Launch::new(&v, &info, "codex", "alice").unwrap();
    let offer = w.event("quota_offer", w.proof.reset);
    assert_eq!(offer["approval"], "sandbox");
    assert_eq!(offer["selectedApproval"], "manual");
    assert!(!w.runner_ready(&json!({"type":"__quota_ready","approval":"manual"})));
    assert!(w.runner_ready(&json!({"type":"__quota_ready","approval":"sandbox"})));
}

#[test]
fn approval_changes_revoke_the_offer_and_any_armed_or_checking_wait() {
    for (engine, selected, effective) in [
        ("claude", "auto", "auto"),
        ("claude", "edit", "edit"),
        ("claude", "manual", "manual"),
        ("codex", "manual", "sandbox"),
    ] {
        for stage in ["offer", "armed", "checking", "restore"] {
            let other = if selected == "manual" {
                "auto"
            } else {
                "manual"
            };
            for (policy, choice) in [
                (json!(effective), json!(other)),
                (json!(other), json!(selected)),
                (json!(effective), Value::Null),
                (Value::Null, json!(selected)),
                (json!(effective), json!("full")),
                (json!(effective), json!("plan")),
            ] {
                let mut w = fixture();
                w.launch.info["aprovacao"] = json!(selected);
                w.launch.info["motor"] = json!(engine);
                let id = w.attempt.clone();
                let mut records = Records::default();
                let root = std::env::temp_dir().join(format!("wait-level-{id}"));
                let mut e = Active::new(w.clone(), now(), Some(4));
                if stage != "offer" {
                    e = armed(w.clone(), w.persist(&root).unwrap());
                    if stage == "checking" {
                        e.checking = Some(Instant::now());
                    }
                    if stage == "restore" {
                        e.gen = None;
                    }
                }
                records.entries.insert(id.clone(), e);
                // Another account cannot revoke the original wait.
                assert!(records
                    .authorized("bob", "sample", &id, &policy, &choice)
                    .is_none());
                let event = w.event("quota_offer", w.proof.reset);
                assert!(records
                    .authorized(
                        "alice",
                        "sample",
                        &id,
                        &event["approval"],
                        &event["selectedApproval"]
                    )
                    .is_some());
                assert!(records
                    .authorized("alice", "sample", &id, &policy, &choice)
                    .is_none());
                assert!(records.entries.is_empty());
                if stage != "offer" {
                    fs::remove_dir(root).unwrap();
                }
            }
        }
    }
}

#[test]
fn a_new_offer_binds_the_confirmed_level_even_when_the_process_started_in_auto() {
    let mut w = fixture();
    let mut original = w.launch.clone();
    original.info["aprovacao"] = json!("auto");
    assert!(original.at_level("plan").is_none());
    assert!(original.at_level("unknown").is_none());
    w.launch = original.at_level("manual").unwrap();
    assert!(w.launch.confirms_approval(&json!("manual")));
    assert!(!w.launch.confirms_approval(&json!("auto")));
    let event = w.event("quota_offer", w.proof.reset);
    assert_eq!(event["approval"], "manual");
    assert_eq!(event["selectedApproval"], "manual");
    assert_eq!(w.launch.spawn_request()["approval"], "manual");
    assert!(w.runner_ready(&json!({"type":"__quota_ready","approval":"manual"})));
    assert!(!w.runner_ready(&json!({"type":"__quota_ready","approval":"auto"})));
    assert_eq!(w.launch.at_level("auto").unwrap(), original);
}

#[test]
fn changing_approval_revokes_consent_even_if_the_page_never_asks_again() {
    let agents = Sidecars::default();
    for stage in ["offer", "armed", "checking"] {
        let w = fixture();
        let root = std::env::temp_dir().join(format!("wait-change-{}", w.attempt));
        let mut e = Active::new(w.clone(), now(), Some(8));
        if stage != "offer" {
            e = armed(w.clone(), w.persist(&root).unwrap());
            if stage == "checking" {
                e.checking = Some(Instant::now());
            }
        }
        let records = &agents.quota.0;
        records.lock().unwrap().entries.insert(w.attempt.clone(), e);
        approval_requested(&agents, "key", "alice", "sample", &json!("manual"));
        approval_requested(&agents, "key", "bob", "sample", &json!("auto"));
        assert!(records.lock().unwrap().entries.contains_key(&w.attempt));
        approval_requested(&agents, "key", "alice", "sample", &json!("auto"));
        assert!(records.lock().unwrap().entries.is_empty());
        if stage != "offer" {
            fs::remove_dir(root).unwrap();
        }
    }
}

fn saved_wait() -> (PathBuf, PathBuf, Wait) {
    let mut w = fixture();
    w.launch.owner = "alice:main".into();
    let root = std::env::temp_dir().join(format!("wait-admission-{}", w.attempt));
    let dir = root.join("alice");
    let file = w.persist(&dir).unwrap();
    let first = Sidecars::default();
    begin_waits(&first, &root);
    first
        .quota
        .0
        .lock()
        .unwrap()
        .entries
        .insert(w.attempt.clone(), armed(w.clone(), file.clone()));
    first.kill_all();
    assert!(file.with_extension("restart").exists());
    (root, dir, w)
}

fn pending(agents: &Sidecars, dir: &Path, owner: &str) -> usize {
    agents.quota.bind(owner);
    let mut records = agents.quota.0.lock().unwrap();
    records.load(dir, owner, now(), |_| Some(awake::Awake::simulated()));
    records
        .entries
        .values()
        .filter(|e| e.wait.launch.owner == owner)
        .count()
}

#[cfg(unix)]
#[test]
fn a_restart_that_cannot_claim_the_wait_does_not_pass_it_to_another_restart() {
    use std::os::unix::fs::PermissionsExt;
    let (root, dir, _) = saved_wait();
    let second = Sidecars::default();
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o500)).unwrap();
    begin_waits(&second, &root);
    assert_eq!(pending(&second, &dir, "alice:main"), 0);
    second.kill_one("main");
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
    // Even an abrupt process exit cannot leave a reusable handoff.
    drop(second);
    let third = Sidecars::default();
    begin_waits(&third, &root);
    assert_eq!(pending(&third, &dir, "alice:next"), 0);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_handoff_needs_the_first_verified_window_even_before_it_lists_waits() {
    for close_before_pending in [true, false] {
        let (root, dir, _) = saved_wait();
        let second = Sidecars::default();
        begin_waits(&second, &root);
        second.quota.bind("alice:second");
        assert_eq!(pending(&second, &dir, "alice:other"), 0);
        if close_before_pending {
            second.kill_one("second");
            assert_eq!(pending(&second, &dir, "alice:second"), 0);
        } else {
            assert_eq!(pending(&second, &dir, "alice:second"), 1);
        }
        second.kill_all();
        let third = Sidecars::default();
        begin_waits(&third, &root);
        assert_eq!(
            pending(&third, &dir, "alice:next"),
            usize::from(!close_before_pending)
        );
        third.kill_one("next");
        fs::remove_dir_all(root).unwrap();
    }
}

fn begin_waits(agents: &Sidecars, root: &Path) {
    agents.begin_code_waits(Some(root.join("cache")), Some(root.join("data")), &root.join("temp"));
}

#[cfg(unix)]
#[test]
fn an_unreadable_or_unremovable_handoff_cannot_skip_a_process() {
    use std::os::unix::fs::PermissionsExt;
    let chmod = |path: &Path, mode| {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    };
    for failed in ["cache/code-waits-next.json", "data/code-waits-next.token"] {
        for (dir_mode, file_mode) in [(0o500, 0o600), (0o500, 0o400), (0o500, 0), (0o700, 0)] {
            for clean_exit in [true, false] {
                let (root, dir, _) = saved_wait();
                let path = root.join(failed);
                let parent = path.parent().unwrap();
                chmod(&path, file_mode);
                chmod(parent, dir_mode);
                let second = Sidecars::default();
                begin_waits(&second, &root);
                assert_eq!(pending(&second, &dir, "alice:second"), 0);
                if file_mode == 0o600 {
                    assert_eq!(fs::metadata(&path).unwrap().len(), 0);
                }
                second.kill_one("second");
                if clean_exit {
                    second.kill_all();
                }
                drop(second);
                chmod(parent, 0o700);
                if path.exists() {
                    chmod(&path, 0o600);
                }
                let third = Sidecars::default();
                begin_waits(&third, &root);
                assert_eq!(pending(&third, &dir, "alice:next"), 0);
                fs::remove_dir_all(root).unwrap();
            }
        }
    }
}

#[test]
fn a_missing_path_still_consumes_the_other_half_of_a_handoff() {
    for cache_known in [true, false] {
        let (root, dir, _) = saved_wait();
        let second = Sidecars::default();
        second.begin_code_waits(
            cache_known.then(|| root.join("cache")),
            (!cache_known).then(|| root.join("data")),
            &root.join("temp"),
        );
        assert_eq!(pending(&second, &dir, "alice:second"), 0);
        drop(second);
        let third = Sidecars::default();
        begin_waits(&third, &root);
        assert_eq!(pending(&third, &dir, "alice:next"), 0);
        fs::remove_dir_all(root).unwrap();
    }
}

#[test]
fn the_restart_token_must_belong_to_the_same_exit() {
    let (root, dir, _) = saved_wait();
    let (other, _, _) = saved_wait();
    let token = "data/code-waits-next.token";
    fs::copy(other.join(token), root.join(token)).unwrap();
    let second = Sidecars::default();
    begin_waits(&second, &root);
    assert_eq!(pending(&second, &dir, "alice:second"), 0);
    fs::remove_dir_all(root).unwrap();
    fs::remove_dir_all(other).unwrap();
}

#[cfg(unix)]
#[test]
fn invalidating_an_unremovable_handoff_never_writes_through_a_link() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let (root, _, _) = saved_wait();
    let cache = root.join("cache");
    let target = root.join("untouched");
    fs::write(&target, b"keep").unwrap();
    symlink(&target, cache.join("symlink")).unwrap();
    fs::hard_link(&target, cache.join("hardlink")).unwrap();
    fs::set_permissions(&cache, fs::Permissions::from_mode(0o500)).unwrap();
    for link in ["symlink", "hardlink"] {
        assert!(!RestartIndex::invalidate(&cache.join(link)));
        assert_eq!(fs::read(&target).unwrap(), b"keep");
    }
    fs::set_permissions(&cache, fs::Permissions::from_mode(0o700)).unwrap();
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn an_unavailable_app_volume_cannot_carry_consent_across_a_closed_window() {
    use std::os::unix::fs::PermissionsExt;
    for clean_exit in [true, false] {
        let (root, dir, _) = saved_wait();
        let access = |mode| {
            for name in ["cache", "data"] {
                fs::set_permissions(root.join(name), fs::Permissions::from_mode(mode)).unwrap();
            }
        };
        access(0);
        let second = Sidecars::default();
        begin_waits(&second, &root);
        assert_eq!(pending(&second, &dir, "alice:second"), 0);
        second.kill_one("second");
        if clean_exit {
            second.kill_all();
        }
        drop(second);
        access(0o700);
        let third = Sidecars::default();
        begin_waits(&third, &root);
        assert_eq!(pending(&third, &dir, "alice:third"), 0);
        fs::remove_dir_all(root).unwrap();
    }
}

#[test]
fn a_cleared_temporary_directory_requires_manual_continuation() {
    let (root, dir, _) = saved_wait();
    fs::remove_dir_all(root.join("temp")).unwrap();
    let second = Sidecars::default();
    begin_waits(&second, &root);
    assert_eq!(pending(&second, &dir, "alice:second"), 0);
    fs::remove_dir_all(root).unwrap();
}
