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
fn check_folder_grant(app: &tauri::AppHandle, root: &std::path::Path) -> Result<(), &'static str> {
    use tauri_plugin_fs::FsExt;

    // A recent-list entry or permission to open one file is insufficient.
    let scope = app.fs_scope();
    if !root.is_absolute()
        || !scope.is_allowed(root)
        || !scope.is_allowed(root.join(".git/HEAD"))
        || !scope.is_allowed(root.join("config.toml"))
    {
        return Err("请选择已有的本地 Git 仓库");
    }
    Ok(())
}

fn workspace_root(
    app: &tauri::AppHandle, workspace_id: String, local_path: Option<std::path::PathBuf>,
) -> Result<std::path::PathBuf, &'static str> {
    use tauri::Manager;
    let base = app.path().app_data_dir().map_err(|_| "工作区设置无效")?;
    match local_path {
        #[cfg(desktop)]
        Some(root) => {
            check_folder_grant(app, &root)?;
            Ok(root)
        }
        #[cfg(mobile)]
        Some(_) => Err("工作区设置无效"),
        None => {
            let root = base.join("workspaces").join(workspace_id).join("repo");
            if !native_workspace_stat::metadata(&base, &root)?.is_some_and(|info| info.is_dir()) {
                return Err("工作区设置无效");
            }
            Ok(root)
        }
    }
}

#[tauri::command]
async fn native_workspace_media(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    ownership: tauri::State<'_, native_review::ReviewOwnership>,
    workspace_id: String,
    local_path: Option<std::path::PathBuf>,
) -> Result<serde_json::Value, &'static str> {
    if webview.label() != "main" || !ownership.owns_workspace(&workspace_id) {
        return Err("工作区设置无效");
    }
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace_root(&app, workspace_id, local_path)?;
        studio_mobile_git::list_media(&root)
    })
    .await
    .map_err(|_| "无法读取媒体目录")?
}

#[tauri::command]
async fn native_workspace_markdown(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    ownership: tauri::State<'_, native_review::ReviewOwnership>,
    workspace_id: String,
    local_path: Option<std::path::PathBuf>,
    validation: bool,
    paths: Option<Vec<String>>,
) -> Result<serde_json::Value, &'static str> {
    if webview.label() != "main" || !ownership.owns_workspace(&workspace_id) {
        return Err("工作区设置无效");
    }
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_fs::FsExt;
        // Only paths selected in the OS picker have a dynamic folder grant.
        // For managed checkouts workspace_root checks the fixed AppData tree.
        let grant = local_path.as_ref().map(|_| app.fs_scope());
        let root = workspace_root(&app, workspace_id, local_path)?;
        studio_mobile_git::workspace_markdown(&root, validation, paths, |path| {
            grant.as_ref().is_none_or(|scope| scope.is_allowed(path))
        })
    })
    .await
    .map_err(|_| "无法读取工作区内容")?
}

// Desktop only needs the offline inspection. Keep the mobile command, including
// its network, credential and mutation parameters, out of the desktop WebView.
#[cfg(desktop)]
#[tauri::command]
async fn native_workspace_status(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    ownership: tauri::State<'_, native_review::ReviewOwnership>,
    profile: studio_mobile_git::Profile,
    local_path: Option<std::path::PathBuf>,
) -> Result<serde_json::Value, serde_json::Value> {
    use tauri::Manager;

    if webview.label() != "main" || !ownership.owns_workspace(profile.workspace_id()) {
        return Err("工作区设置无效".into());
    }
    let base = app.path().app_data_dir().map_err(|_| "工作区设置无效")?;
    tauri::async_runtime::spawn_blocking(move || {
        studio_mobile_git::initialize()?;
        if let Some(root) = local_path {
            check_folder_grant(&app, &root)?;
            return studio_mobile_git::inspect_local(&root, &profile).map_err(Into::into);
        }
        let inspect = studio_mobile_git::Job::Inspect { paths: None, writable: false };
        studio_mobile_git::execute(&base, &profile, inspect, "", &|_, _, _| {})
    })
    .await
    .map_err(|_| "无法读取 Git 工作区")?
}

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
    let builder = builder.invoke_handler(tauri::generate_handler![
        cnb_account::cnb_account_get,
        native_review::native_review_owner,
        native_workspace_stat::native_workspace_stat,
        native_workspace_media,
        native_workspace_markdown,
        mobile_git::mobile_git,
    ]);
    #[cfg(all(desktop, feature = "mac-app-store"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        open_blog_folder,
        native_workspace_status,
        native_workspace_media,
        native_workspace_markdown,
        cnb_account::cnb_account_get,
        native_review::native_review_owner,
        native_workspace_stat::native_workspace_stat,
    ]);
    #[cfg(all(desktop, not(feature = "mac-app-store")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        open_blog_folder,
        native_workspace_status,
        native_workspace_media,
        native_workspace_markdown,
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
