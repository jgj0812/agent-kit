pub mod profiles;

use profiles::{validate_server_url, ProfileStore, ServerProfile};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize)]
pub struct ProbeResult {
    pub ok: bool,
    pub paired: bool,
    pub name: Option<String>,
    pub version: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MeResponse {
    #[serde(default)]
    paired: bool,
    name: Option<String>,
    version: Option<String>,
}

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("앱 데이터 폴더를 찾을 수 없습니다: {e}"))?;
    Ok(dir.join("profiles.json"))
}

#[tauri::command]
fn list_profiles(app: AppHandle) -> Result<ProfileStore, String> {
    Ok(ProfileStore::load(&store_path(&app)?))
}

#[tauri::command]
fn save_profile(
    app: AppHandle,
    id: Option<String>,
    name: String,
    url: String,
) -> Result<ProfileStore, String> {
    let path = store_path(&app)?;
    let mut store = ProfileStore::load(&path);
    store.upsert(id, &name, &url)?;
    store.save(&path)?;
    Ok(store)
}

#[tauri::command]
fn delete_profile(app: AppHandle, id: String) -> Result<ProfileStore, String> {
    let path = store_path(&app)?;
    let mut store = ProfileStore::load(&path);
    store.remove(&id);
    store.save(&path)?;
    Ok(store)
}

#[tauri::command]
fn set_active_profile(app: AppHandle, id: String) -> Result<ServerProfile, String> {
    let path = store_path(&app)?;
    let mut store = ProfileStore::load(&path);
    let profile = store.activate(&id)?;
    store.save(&path)?;
    Ok(profile)
}

#[tauri::command]
fn set_preferences(
    app: AppHandle,
    auto_connect: bool,
    alerts_enabled: bool,
) -> Result<ProfileStore, String> {
    let path = store_path(&app)?;
    let mut store = ProfileStore::load(&path);
    store.auto_connect = auto_connect;
    store.alerts_enabled = alerts_enabled;
    store.save(&path)?;
    Ok(store)
}

#[tauri::command]
async fn probe_server(url: String) -> ProbeResult {
    let clean = match validate_server_url(&url) {
        Ok(u) => u,
        Err(e) => {
            return ProbeResult {
                ok: false,
                paired: false,
                name: None,
                version: None,
                error: Some(e),
            }
        }
    };
    let client = match reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return ProbeResult {
                ok: false,
                paired: false,
                name: None,
                version: None,
                error: Some(format!("연결 클라이언트 오류: {e}")),
            }
        }
    };
    match client.get(format!("{clean}/api/me")).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<MeResponse>().await {
            Ok(me) => ProbeResult {
                ok: true,
                paired: me.paired,
                name: me.name,
                version: me.version,
                error: None,
            },
            Err(e) => ProbeResult {
                ok: false,
                paired: false,
                name: None,
                version: None,
                error: Some(format!("AI공방 서버 응답 형식 오류: {e}")),
            },
        },
        Ok(resp) => ProbeResult {
            ok: false,
            paired: false,
            name: None,
            version: None,
            error: Some(format!("서버 응답 오류 ({})", resp.status().as_u16())),
        },
        Err(e) => ProbeResult {
            ok: false,
            paired: false,
            name: None,
            version: None,
            error: Some(format!("서버에 연결할 수 없습니다: {e:?}")),
        },
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().invoke_handler(tauri::generate_handler![
        list_profiles,
        save_profile,
        delete_profile,
        set_active_profile,
        set_preferences,
        probe_server,
    ]);

    #[cfg(desktop)]
    let builder = {
        let launcher_url = if cfg!(windows) {
            "http://tauri.localhost/#launcher"
        } else {
            "tauri://localhost/#launcher"
        };
        builder
            .setup(move |app| {
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
                let launcher = MenuItem::with_id(app, "launcher", "서버 선택", true, Some("CmdOrCtrl+Shift+L"))?;
                let reload = MenuItem::with_id(app, "reload", "새로고침", true, Some("F5"))?;
                let sep = PredefinedMenuItem::separator(app)?;
                let quit = MenuItem::with_id(app, "quit", "끝내기", true, Some("CmdOrCtrl+Q"))?;
                let sub = Submenu::with_items(app, "AI공방", true, &[&launcher, &reload, &sep, &quit])?;
                let menu = Menu::with_items(app, &[&sub])?;
                app.set_menu(menu)?;
                Ok(())
            })
            .on_page_load(move |webview, payload| {
                if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                    let js = format!(
                        "if(!window.__agbKeyBound){{window.__agbKeyBound=true;window.addEventListener('keydown',function(e){{if((e.ctrlKey||e.metaKey)&&e.shiftKey&&(e.code==='KeyL'||(e.key&&e.key.toLowerCase()==='l'))){{e.preventDefault();e.stopImmediatePropagation();location.href='{launcher_url}';}}}},true);}}"
                    );
                    let _ = webview.eval(&js);
                }
            })
            .on_menu_event(move |app, event| match event.id().as_ref() {
                "launcher" => {
                    if let Some(win) = app.get_webview_window("main") {
                        if let Ok(url) = launcher_url.parse() {
                            let _ = win.navigate(url);
                        }
                    }
                }
                "reload" => {
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.eval("location.reload()");
                    }
                }
                "quit" => app.exit(0),
                _ => {}
            })
    };

    builder
        .run(tauri::generate_context!())
        .expect("AI공방 앱 실행 중 오류가 발생했습니다");
}
