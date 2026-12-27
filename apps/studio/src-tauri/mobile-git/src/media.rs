use super::{media_path, relative, Result};
use serde_json::{json, Value};
use std::{
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

const READ: &str = "无法读取媒体目录";
const MAX_IMAGES: usize = 5_000;

fn millis(time: std::io::Result<SystemTime>) -> Option<u64> {
    time.ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

// The listing and the per-image stat must generate the same thumbnail key,
// including on filesystems where creation time isn't available.
pub fn media_times(info: &fs::Metadata) -> (u64, u64) {
    let modified = millis(info.modified()).unwrap_or(0);
    let created = millis(info.created()).unwrap_or(modified);
    (modified, created)
}

// Only return discovery metadata. Every preview or edit must still open its
// source through the checked filesystem, even if the listing is cached.
pub fn list_media(root: &Path) -> Result<Value> {
    let mut items = Vec::new();
    let roots = ["public", "content", "src/assets/equipments"];
    let truncated = super::walk::walk_files(root, &roots, false, READ, |path, info| {
        if !relative(&path) || !media_path(&path) {
            return true;
        }
        if items.len() == MAX_IMAGES {
            return false;
        }
        let (modified, created) = media_times(&info);
        #[cfg(unix)]
        let inode = std::os::unix::fs::MetadataExt::ino(&info);
        #[cfg(not(unix))]
        let inode = 0_u64;
        items.push(json!({
            "path": path, "size": info.len(), "ino": inode, "mtimeMs": modified,
            "ctimeMs": created,
        }));
        true
    })?;
    Ok(json!({ "items": items, "truncated": truncated }))
}

#[test]
fn media_scan_matches_the_repository_order_and_skips_unavailable_sources() {
    let folder = tempfile::tempdir().unwrap();
    let root = folder.path();
    for path in [
        "public/cover.jpg", "public/cover/icon.PNG", "public/.hidden.jpg",
        "content/post/icon.gif", "content/dist/output.png", "content/post/index.md",
        "src/assets/equipments/watch.avif", "src/assets/equipments/unsupported.gif",
    ] {
        let file = root.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, b"data").unwrap();
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(root.join("content/post"), root.join("public/link")).unwrap();
    let listing = list_media(root).unwrap();
    let items = listing["items"].as_array().unwrap();
    let paths: Vec<_> = items.iter().map(|item| item["path"].as_str().unwrap()).collect();
    assert_eq!(paths, ["public/cover/icon.PNG", "public/cover.jpg", "content/post/icon.gif", "src/assets/equipments/watch.avif"]);
    assert!(items.iter().all(|item| item["size"] == 4));
    assert_eq!(listing["truncated"], false);
}
