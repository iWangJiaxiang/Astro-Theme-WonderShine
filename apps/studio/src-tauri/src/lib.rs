#[cfg(all(desktop, not(feature = "mac-app-store")))]
mod desktop_update;
mod cnb_account;
mod native_review;
mod native_workspace_stat;
#[cfg(mobile)]
mod mobile_git;
#[cfg(all(debug_assertions, feature = "native-smoke", target_os = "macos"))]
mod native_smoke;

#[cfg(desktop)]
#[tauri::command]
fn open_blog_folder(app: tauri::AppHandle, webview: tauri::Webview, path: String) -> Result<(), &'static str> {
    use tauri_plugin_fs::FsExt;
    use tauri_plugin_opener::OpenerExt;

    let root = std::path::Path::new(&path);
    if webview.label() != "main" || !root.is_absolute() || !app.fs_scope().is_allowed(root)
        || root.is_symlink() || !root.is_dir() || !root.join(".git").is_dir()
        || !root.join("config.toml").is_file() {
        return Err("Invalid workspace");
    }
    app.opener().open_path(path, None::<&str>).map_err(|_| "Cannot open workspace")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().on_page_load(|webview, payload| {
        native_review::on_page_load(webview, payload);
        #[cfg(all(debug_assertions, feature = "native-smoke", target_os = "macos"))]
        native_smoke::on_page_load(webview, payload);
    });
    // WebKit may expose only the first device language. Use the localization
    // Apple selected for this app, including any per-app language override.
    #[cfg(target_vendor = "apple")]
    let builder = {
        let bundle = objc2_foundation::NSBundle::mainBundle();
        let language = bundle.preferredLocalizations().firstObject();
        match language {
            Some(language) => {
                let tag = serde_json::json!(language.to_string());
                builder.append_invoke_initialization_script(format!(
                    "\nwindow.__STUDIO_APP_LANGUAGE__ = {tag};"
                ))
            }
            None => builder,
        }
    };
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));
    #[cfg(all(debug_assertions, feature = "native-smoke", target_os = "macos"))]
    let builder = builder.setup(native_smoke::setup);
    let context = tauri::generate_context!();
    #[cfg(all(debug_assertions, feature = "native-smoke", target_os = "macos"))]
    let context = native_smoke::configure(context);
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_studio_apk::init());
    #[cfg(all(desktop, not(feature = "mac-app-store")))]
    let builder = builder.manage(desktop_update::Downloaded::default())
        .plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![cnb_account::cnb_account_get, native_review::native_review_owner, native_workspace_stat::native_workspace_stat, mobile_git::mobile_git]);
    #[cfg(all(desktop, feature = "mac-app-store"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        open_blog_folder,
        cnb_account::cnb_account_get,
        native_review::native_review_owner,
        native_workspace_stat::native_workspace_stat,
    ]);
    #[cfg(all(desktop, not(feature = "mac-app-store")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        open_blog_folder,
        cnb_account::cnb_account_get,
        native_review::native_review_owner,
        native_workspace_stat::native_workspace_stat,
        desktop_update::download_studio_update,
        desktop_update::install_studio_update,
    ]);
    let builder = builder
        .manage(native_review::ReviewOwnership::default())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_keyring_store::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_persisted_scope::init());
    builder
        .run(context)
        .expect("Failed to start Creator Studio");
}
