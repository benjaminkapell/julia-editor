// BTA Studio: starts the local server (node server.mjs) if it isn't running,
// shows it in a native window, and stops it again when the app quits.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{net::TcpStream, process::{Child, Command}, sync::Mutex, thread, time::Duration};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const ROOT: &str = env!("BROLL_ROOT");
const NODE: &str = env!("BROLL_NODE");
const URL: &str = "http://localhost:4858";

struct Server(Mutex<Option<Child>>);

fn up() -> bool {
    TcpStream::connect_timeout(&"127.0.0.1:4858".parse().unwrap(), Duration::from_millis(200)).is_ok()
}

fn start() -> Option<Child> {
    if up() { return None; }
    let home = std::env::var("HOME").unwrap_or_default();
    let node_dir = std::path::Path::new(NODE).parent().map(|p| p.display().to_string()).unwrap_or_default();
    let path = format!("{node_dir}:{home}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin");
    let log = std::fs::File::create(format!("{ROOT}/server.log")).ok();
    let mut cmd = Command::new(NODE);
    cmd.arg("server.mjs").current_dir(ROOT).env("PATH", path);
    if let Some(l) = log {
        if let Ok(l2) = l.try_clone() { cmd.stdout(l2); }
        cmd.stderr(l);
    }
    cmd.spawn().ok()
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let child = start();
            app.manage(Server(Mutex::new(child)));
            for _ in 0..150 { if up() { break; } thread::sleep(Duration::from_millis(100)); }
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(URL.parse().unwrap()))
                .title("BTA Studio")
                .inner_size(1380.0, 900.0)
                .min_inner_size(900.0, 640.0)
                .disable_drag_drop_handler() // let the page receive dropped files
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to start BTA Studio")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(s) = app.try_state::<Server>() {
                    if let Some(mut c) = s.0.lock().unwrap().take() { let _ = c.kill(); }
                }
            }
        });
}
