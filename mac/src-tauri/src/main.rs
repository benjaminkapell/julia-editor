// Julia Editor: starts the local server (node server.mjs, port 4988) if it isn't running,
// shows it in a native window, and stops it again when the app quits.
// Lives in ~/julia-editor (or $JULIA_EDITOR_ROOT); Node is found in Homebrew's usual places.
// Separate from Ben's BTA Editor (port 4898, ~/bens-bta-editor): own app id, own server.
// When the server exits with code 75, it starts it again.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{net::TcpStream, path::Path, process::{Child, Command}, sync::{Arc, Mutex}, thread, time::Duration};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const URL: &str = "http://localhost:4988";
const RESTART: i32 = 75;

struct Server(Arc<Mutex<Option<Child>>>);

fn up() -> bool {
    TcpStream::connect_timeout(&"127.0.0.1:4988".parse().unwrap(), Duration::from_millis(200)).is_ok()
}

fn home() -> String { std::env::var("HOME").unwrap_or_default() }

fn root() -> String {
    if let Ok(r) = std::env::var("JULIA_EDITOR_ROOT") { return r; }
    let r = format!("{}/julia-editor", home());
    if Path::new(&r).join("server.mjs").exists() { return r; }
    option_env!("BROLL_ROOT").map(String::from).unwrap_or(r)
}

fn node() -> String {
    let local = format!("{}/.local/bin/node", home());
    for c in ["/opt/homebrew/bin/node", "/usr/local/bin/node", local.as_str()] { if Path::new(c).exists() { return c.into(); } }
    if let Some(n) = option_env!("BROLL_NODE") { if Path::new(n).exists() { return n.into(); } }
    "node".into()
}

fn start() -> Option<Child> {
    if up() { return None; }
    let (root, node, h) = (root(), node(), home());
    if !Path::new(&root).join("server.mjs").exists() { return None; }
    let node_dir = Path::new(&node).parent().map(|p| p.display().to_string()).unwrap_or_default();
    let path = format!("{node_dir}:{h}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin");
    let log = std::fs::File::create(format!("{root}/server.log")).ok();
    let mut cmd = Command::new(&node);
    cmd.arg("server.mjs").current_dir(&root).env("PATH", path);
    if let Some(l) = log {
        if let Ok(l2) = l.try_clone() { cmd.stdout(l2); }
        cmd.stderr(l);
    }
    cmd.spawn().ok()
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let server = Arc::new(Mutex::new(start()));
            app.manage(Server(server.clone()));
            // supervisor: the server asks to be restarted (exit 75) after an update
            thread::spawn(move || loop {
                thread::sleep(Duration::from_millis(500));
                let mut g = server.lock().unwrap();
                let restart = match g.as_mut().map(|c| c.try_wait()) {
                    Some(Ok(Some(status))) => status.code() == Some(RESTART),
                    _ => false,
                };
                if restart { *g = None; thread::sleep(Duration::from_millis(300)); *g = start(); }
            });
            for _ in 0..150 { if up() { break; } thread::sleep(Duration::from_millis(100)); }
            // not installed (or the server can't start): a page that says what to do
            let url = if up() { WebviewUrl::External(URL.parse().unwrap()) } else { WebviewUrl::App("missing.html".into()) };
            WebviewWindowBuilder::new(app, "main", url)
                .title("Julia Editor")
                .inner_size(1380.0, 900.0)
                .min_inner_size(900.0, 640.0)
                .disable_drag_drop_handler() // let the page receive dropped files
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to start Julia Editor")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(s) = app.try_state::<Server>() {
                    if let Some(mut c) = s.0.lock().unwrap().take() { let _ = c.kill(); }
                }
            }
        });
}
