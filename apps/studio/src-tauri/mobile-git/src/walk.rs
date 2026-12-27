use super::Result;
use std::{fs, io::ErrorKind, path::Path};

const MAX_VISITED: usize = 20_000;

// Return true if the visit limit or the caller's item limit was reached.
pub(super) fn walk_files(
    root: &Path,
    roots: &[&str],
    include_generated: bool,
    error: &'static str,
    mut visit: impl FnMut(String, fs::Metadata) -> bool,
) -> Result<bool> {
    let mut truncated = false;
    for &start in roots {
        let mut visited = 0;
        let mut pending = vec![start.to_owned()];
        'entries: while let Some(path) = pending.pop() {
            if path != start {
                visited += 1;
                if visited > MAX_VISITED {
                    truncated = true;
                    break;
                }
                let name = path.rsplit('/').next().unwrap_or_default();
                if name.starts_with('.') || (!include_generated && matches!(name, "node_modules" | "dist" | "processed_images")) {
                    continue;
                }
            }

            // A directory may have been replaced since we discovered it.
            // Check every component again before descending or recording a file.
            let mut current = root.to_owned();
            let mut info = fs::symlink_metadata(root).map_err(|_| error)?;
            if !info.is_dir() {
                return Err(error);
            }
            for part in path.split('/') {
                if part.contains('\\') {
                    if include_generated { return Err(error); }
                    continue 'entries;
                }
                current.push(part);
                info = match fs::symlink_metadata(&current) {
                    Ok(entry) if entry.is_symlink() => continue 'entries,
                    Ok(entry) => entry,
                    Err(error) if error.kind() == ErrorKind::NotFound => continue 'entries,
                    Err(_) => return Err(error),
                };
            }
            if info.is_dir() {
                let mut names = Vec::new();
                for entry in fs::read_dir(current).map_err(|_| error)? {
                    let name = entry.map_err(|_| error)?.file_name();
                    if let Some(name) = name.to_str() {
                        names.push(name.to_owned());
                    } else if include_generated {
                        return Err(error);
                    }
                }
                // JS sorts names by UTF-16 code units. Push in reverse so the
                // stack preserves the same depth-first order and cutoff.
                names.sort_unstable_by(|left, right| left.encode_utf16().cmp(right.encode_utf16()));
                for name in names.into_iter().take(MAX_VISITED + 1 - visited).rev() {
                    pending.push(format!("{path}/{name}"));
                }
            } else if info.is_file() && !visit(path, info) {
                return Ok(true);
            }
        }
    }
    Ok(truncated)
}
