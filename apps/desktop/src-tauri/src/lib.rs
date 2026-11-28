//! Desktop shell. Responsibilities are deliberately small:
//! - one app instance at a time
//! - start the Node sidecar (API + embedded PostgreSQL) with a per-launch token
//! - hand the sidecar's port and token to the web UI
//! - on exit, close the sidecar's stdin so it shuts PostgreSQL down gracefully

use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent, State};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackendStatus {
    state: &'static str,
    port: Option<u16>,
    token: Option<String>,
    message: Option<String>,
}

struct Sidecar {
    status: Mutex<BackendStatus>,
    child: Mutex<Option<Child>>,
    stdin: Mutex<Option<ChildStdin>>,
}

impl Sidecar {
    fn set(&self, s: BackendStatus) {
        *self.status.lock().unwrap() = s;
    }
    fn fail(&self, message: impl Into<String>) {
        self.set(BackendStatus { state: "failed", port: None, token: None, message: Some(message.into()) });
    }
}

#[tauri::command]
fn backend_status(sidecar: State<Arc<Sidecar>>) -> BackendStatus {
    sidecar.status.lock().unwrap().clone()
}

/// How the sidecar is launched. Development runs the TypeScript sources with tsx;
/// the packaged build (bundled Node + server) is delivered in Phase 11.
fn sidecar_command(token: &str) -> Result<Command, String> {
    if cfg!(debug_assertions) {
        let server_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("server");
        let mut cmd = Command::new("node");
        cmd.args(["--import", "tsx", "src/main.ts", "--port", "0", "--token", token]);
        cmd.current_dir(server_dir);
        Ok(cmd)
    } else {
        Err("This build has no bundled sidecar yet. Packaging is part of Phase 11; use `npm run dev` for now.".into())
    }
}

fn start_sidecar(sidecar: Arc<Sidecar>) {
    let token = uuid::Uuid::new_v4().simple().to_string();
    let mut cmd = match sidecar_command(&token) {
        Ok(c) => c,
        Err(e) => return sidecar.fail(e),
    };
    cmd.env("UPSC_WATCH_STDIN", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return sidecar.fail(format!("Could not start the local server (is Node.js installed?): {e}")),
    };
    let stdout = child.stdout.take().expect("piped stdout");
    *sidecar.stdin.lock().unwrap() = child.stdin.take();
    *sidecar.child.lock().unwrap() = Some(child);

    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        let mut ready = false;
        for line in reader.lines().map_while(Result::ok) {
            if let Some(json) = line.strip_prefix("UPSC_READY ") {
                let port = serde_json::from_str::<serde_json::Value>(json)
                    .ok()
                    .and_then(|v| v.get("port").and_then(|p| p.as_u64()))
                    .and_then(|p| u16::try_from(p).ok());
                match port {
                    Some(port) => {
                        ready = true;
                        sidecar.set(BackendStatus { state: "ready", port: Some(port), token: Some(token.clone()), message: None });
                    }
                    None => sidecar.fail("The local server sent an invalid start-up message."),
                }
            } else if let Some(json) = line.strip_prefix("UPSC_FAILED ") {
                let msg = serde_json::from_str::<serde_json::Value>(json)
                    .ok()
                    .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(String::from))
                    .unwrap_or_else(|| "Unknown start-up error".into());
                sidecar.fail(msg);
            }
        }
        // stdout closed: the sidecar has exited.
        let st = sidecar.status.lock().unwrap().state;
        if !ready && st != "failed" {
            sidecar.fail("The local server stopped before it was ready.");
        } else if ready {
            sidecar.fail("The local server stopped unexpectedly. Please restart the app.");
        }
    });
}

/// Graceful stop: closing stdin tells the sidecar to stop PostgreSQL cleanly.
fn stop_sidecar(sidecar: &Sidecar) {
    drop(sidecar.stdin.lock().unwrap().take());
    if let Some(mut child) = sidecar.child.lock().unwrap().take() {
        let deadline = Instant::now() + Duration::from_secs(20);
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sidecar = Arc::new(Sidecar {
        status: Mutex::new(BackendStatus { state: "starting", port: None, token: None, message: None }),
        child: Mutex::new(None),
        stdin: Mutex::new(None),
    });

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(sidecar.clone())
        .invoke_handler(tauri::generate_handler![backend_status])
        .setup({
            let sidecar = sidecar.clone();
            move |_app| {
                start_sidecar(sidecar);
                Ok(())
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the app");

    app.run(move |_handle, event| {
        if let RunEvent::Exit = event {
            stop_sidecar(&sidecar);
        }
    });
}
