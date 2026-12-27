use super::{managed, walk::walk_files, Result};
use serde_json::{json, Value};
use std::{
    fs,
    io::{ErrorKind, Read},
    path::{Component, Path},
};

const READ: &str = "无法读取工作区内容";
const LIMIT: &str = "文件超过编辑或预览限制";
const MAX_BYTES: u64 = 1024 * 1024;
const SECTIONS: &[&str] = &[
    "content/articles", "content/pages", "content/collections", "content/threads", "content/topics",
];

// Discovery and reads are separate requests. Recheck each component against
// the current filesystem, including when a folder has changed since the scan.
fn read_markdown(root: &Path, path: &str, allowed: &impl Fn(&Path) -> bool) -> Result<Option<String>> {
    if !path.starts_with("content/") || !path.ends_with(".md") || path.contains(['\\', '\0']) {
        return Err(READ);
    }
    let mut file = root.to_owned();
    let mut info = fs::symlink_metadata(root).map_err(|_| READ)?;
    if !info.is_dir() {
        return Err(READ);
    }
    for part in path.split('/') {
        let mut components = Path::new(part).components();
        if part.starts_with('.') || !matches!(components.next(), Some(Component::Normal(_))) || components.next().is_some() {
            return Err(READ);
        }
        file.push(part);
        info = match fs::symlink_metadata(&file) {
            Ok(info) if info.is_symlink() => return Err("不允许读写符号链接"),
            Ok(info) => info,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(READ),
        };
    }
    if !info.is_file() || !allowed(&file) {
        return Err(READ);
    }
    if info.len() > MAX_BYTES {
        return Err(LIMIT);
    }
    let mut text = String::new();
    let source = fs::File::open(file).map_err(|_| READ)?;
    source.take(MAX_BYTES + 1).read_to_string(&mut text).map_err(|_| READ)?;
    if text.len() as u64 > MAX_BYTES {
        return Err(LIMIT);
    }
    Ok(Some(text))
}

pub fn workspace_markdown(
    root: &Path, validation: bool, paths: Option<Vec<String>>, allowed: impl Fn(&Path) -> bool,
) -> Result<Value> {
    if let Some(paths) = paths {
        if paths.len() > 64 {
            return Err(READ);
        }
        // Return a contiguous prefix. Each file is at most 1 MiB and the
        // accumulated text stays below 2 MiB even for very large posts.
        let mut bytes = 0;
        let mut texts = Vec::new();
        for path in paths {
            let text = read_markdown(root, &path, &allowed)?;
            bytes += text.as_ref().map_or(0, String::len);
            texts.push(text);
            if bytes >= MAX_BYTES as usize {
                break;
            }
        }
        return Ok(json!(texts));
    }
    let mut paths = Vec::new();
    let roots = if validation { &["content"][..] } else { SECTIONS };
    let truncated = walk_files(root, roots, validation, READ, |path, _| {
        if path.ends_with(".md") && (validation || managed(&path)) {
            paths.push(path);
        }
        true
    })?;
    if truncated {
        return Err("仓库文件过多，请缩小工作区");
    }
    Ok(json!(paths))
}

#[test]
fn summaries_keep_section_order_and_validation_also_checks_custom_content() {
    let folder = tempfile::tempdir().unwrap();
    let root = folder.path();
    for path in ["pages/hello.md", "threads/one.md", "articles/post.md", "custom/dist/note.md", ".hidden/test.md"] {
        let file = root.join("content").join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, "正文").unwrap();
    }
    let summary = workspace_markdown(root, false, None, |_| true).unwrap();
    assert_eq!(summary, json!(["content/articles/post.md", "content/pages/hello.md", "content/threads/one.md"]));
    let validation = workspace_markdown(root, true, None, |_| true).unwrap();
    assert_eq!(validation.as_array().unwrap().len(), 4);
    assert_eq!(read_markdown(root, "content/articles/post.md", &|_| true).unwrap().as_deref(), Some("正文"));
    assert!(read_markdown(root, "content/articles/post.md", &|_| false).is_err());
    assert!(read_markdown(root, "content/../secret.md", &|_| true).is_err());
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(root.join("content/pages"), root.join("content/redirect")).unwrap();
        assert!(read_markdown(root, "content/redirect/hello.md", &|_| true).is_err());
    }
    fs::write(root.join("content/pages/large.md"), vec![0; MAX_BYTES as usize + 1]).unwrap();
    assert_eq!(read_markdown(root, "content/pages/large.md", &|_| true), Err(LIMIT));
}
