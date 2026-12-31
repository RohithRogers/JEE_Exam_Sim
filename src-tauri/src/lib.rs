use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn data_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let portable = dir.join("JEEQuestionsData");
            if fs::create_dir_all(&portable).is_ok() {
                return Ok(portable);
            }
        }
    }
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

fn safe_name(name: &str) -> Result<(), String> {
    let valid = !name.is_empty()
        && name.len() <= 120
        && !name.contains("..")
        && !name.contains('/')
        && !name.contains('\\')
        && name
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '.' || character == '-' || character == '_');
    if valid {
        Ok(())
    } else {
        Err("Invalid data file name".to_string())
    }
}

#[tauri::command]
fn data_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_root(&app)?.to_string_lossy().to_string())
}

#[tauri::command]
fn read_data_file(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    safe_name(&name)?;
    let path = data_root(&app)?.join(name);
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
fn write_data_file(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
    safe_name(&name)?;
    let path = data_root(&app)?.join(name);
    fs::write(path, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn list_data_files(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let root = data_root(&app)?;
    let mut names = Vec::new();
    let entries = fs::read_dir(root).map_err(|error| error.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|extension| extension.to_str()) == Some("json") {
            if let Some(name) = path.file_name().and_then(|name| name.to_str()) {
                names.push(name.to_string());
            }
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
fn delete_data_file(app: tauri::AppHandle, name: String) -> Result<(), String> {
    safe_name(&name)?;
    let path = data_root(&app)?.join(name);
    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            data_dir,
            read_data_file,
            write_data_file,
            list_data_files,
            delete_data_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running JEE Main Simulator");
}
