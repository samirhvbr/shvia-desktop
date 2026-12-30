//! Keep the machine awake only during the authorized wait. Failure to acquire an
//! OS inhibitor leaves the plan paused. Each handle has a hard monotonic deadline.
use std::{sync::mpsc, time::Duration};

pub(super) struct Awake {
    _release: mpsc::Sender<()>,
}

impl Awake {
    #[cfg(test)]
    pub(super) fn simulated() -> Self {
        Self::observed().0
    }

    #[cfg(test)]
    pub(super) fn observed() -> (Self, mpsc::Receiver<()>) {
        let (release, stop) = mpsc::channel();
        (Self { _release: release }, stop)
    }

    pub(super) fn acquire(duration: Duration) -> Option<Self> {
        let (release, stop) = mpsc::channel();
        let (ready, acquired) = mpsc::channel();
        std::thread::Builder::new()
            .name("code-wait".into())
            .spawn(move || {
                let Some(_inhibitor) = hold() else { return };
                if ready.send(()).is_ok() {
                    let _ = stop.recv_timeout(duration);
                }
            })
            .ok()?;
        acquired.recv_timeout(Duration::from_secs(3)).ok()?;
        Some(Self { _release: release })
    }
}

#[cfg(target_os = "linux")]
fn hold() -> Option<zbus::zvariant::OwnedFd> {
    // logind releases its lock on closing the descriptor, even after a crash.
    let bus = zbus::blocking::Connection::system().ok()?;
    let proxy = zbus::blocking::Proxy::new(
        &bus,
        "org.freedesktop.login1",
        "/org/freedesktop/login1",
        "org.freedesktop.login1.Manager",
    )
    .ok()?;
    proxy
        .call(
            "Inhibit",
            &(
                "sleep",
                "ShvIA Code",
                "Waiting for the plan to renew",
                "block",
            ),
        )
        .ok()
}

#[cfg(target_os = "macos")]
struct Hold(std::process::Child);

#[cfg(target_os = "macos")]
impl Drop for Hold {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[cfg(target_os = "macos")]
fn hold() -> Option<Hold> {
    let mut child = Hold(
        crate::processo::comando("/usr/bin/caffeinate")
            .args(["-i", "-w", &std::process::id().to_string()])
            .spawn()
            .ok()?,
    );
    std::thread::sleep(Duration::from_millis(120));
    child.0.try_wait().ok()?.is_none().then_some(child)
}

#[cfg(windows)]
fn hold() -> Option<()> {
    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }
    // SAFETY: ES_CONTINUOUS | ES_SYSTEM_REQUIRED takes no pointers. The OS
    // clears this thread's request on exit, even if the app is terminated.
    (unsafe { SetThreadExecutionState(0x8000_0001) } != 0).then_some(())
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
fn hold() -> Option<()> {
    None
}
