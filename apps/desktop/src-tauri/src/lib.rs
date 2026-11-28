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
use tauri::{Manager, RunEvent, State, WindowEvent};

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

/// How the sidecar is launched. Development runs the TypeScript sources with tsx
/// (Node from PATH); the installed app runs its own bundled Node and server (D-119):
/// <resources>/node/node.exe <resources>/server/server.mjs
fn sidecar_command(token: &str, resources: Option<std::path::PathBuf>) -> Result<Command, String> {
    if cfg!(debug_assertions) {
        let server_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("server");
        let mut cmd = Command::new("node");
        cmd.args(["--import", "tsx", "src/main.ts", "--port", "0", "--token", token]);
        cmd.current_dir(server_dir);
        Ok(cmd)
    } else {
        let res = resources.ok_or("Could not find the app's resource folder.")?.join("resources");
        let node = res.join("node").join("node.exe");
        let server = res.join("server");
        if !node.exists() || !server.join("server.mjs").exists() {
            return Err(format!("The app's files are incomplete ({} is missing). Please reinstall the app — your data is kept.", if node.exists() { "server.mjs" } else { "node.exe" }));
        }
        let mut cmd = Command::new(&node);
        cmd.arg(server.join("server.mjs"))
            .args(["--port", "0", "--token", token])
            .env("UPSC_MIGRATIONS_DIR", server.join("migrations"))
            .env("UPSC_IMPORT_DIR", server.join("import"))
            .env("NODE_ENV", "production")
            .current_dir(&server);
        Ok(cmd)
    }
}

fn start_sidecar(sidecar: Arc<Sidecar>, resources: Option<std::path::PathBuf>) {
    let token = uuid::Uuid::new_v4().simple().to_string();
    let mut cmd = match sidecar_command(&token, resources) {
        Ok(c) => c,
        Err(e) => return sidecar.fail(e),
    };
    cmd.env("UPSC_WATCH_STDIN", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(if cfg!(debug_assertions) { Stdio::inherit() } else { Stdio::null() });
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return sidecar.fail(format!("Could not start the local server: {e}")),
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
            move |app| {
                start_sidecar(sidecar, app.path().resource_dir().ok());
                Ok(())
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the app");

    // Stop the sidecar as soon as the main window is gone, not only on RunEvent::Exit:
    // in the packaged app Exit was not reached after the window closed, leaving the
    // server and PostgreSQL running (found in the Phase 11 install test).
    // stop_sidecar is idempotent (it takes the child), so later events are no-ops.
    app.run(move |handle, event| match event {
        RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if label == "main" => {
            stop_sidecar(&sidecar);
            handle.exit(0);
        }
        RunEvent::ExitRequested { .. } | RunEvent::Exit => stop_sidecar(&sidecar),
        _ => {}
    });
}
