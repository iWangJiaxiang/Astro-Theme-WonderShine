//! Remote CI harness. Production builds have no test CA or caller-selected root.
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    io::{self, Write},
    path::PathBuf,
};
use studio_mobile_git::{Job, Profile};

#[derive(Deserialize)]
#[serde(untagged)]
enum Request {
    Markdown { root: PathBuf, validation: bool, paths: Option<Vec<String>> },
    Media { root: PathBuf },
    Git {
        profile: Profile,
        job: Job,
        password: Option<String>,
        #[serde(rename = "localPath")]
        local_path: Option<PathBuf>,
    },
}
fn report(message: Value) {
    println!("{message}");
    io::stdout().flush().unwrap();
}
fn main() {
    let base = PathBuf::from(std::env::args_os().nth(1).expect("fixture AppData"));
    let ca = PathBuf::from(std::env::args_os().nth(2).expect("fixture CA"));
    let request: Request = serde_json::from_reader(io::stdin()).unwrap();
    let (profile, job, password, local_path) = match request {
        Request::Markdown { root, validation, paths } => {
            match studio_mobile_git::workspace_markdown(&root, validation, paths, |_| true) {
                Ok(value) => report(json!({"value":value})),
                Err(error) => report(json!({"error":error})),
            }
            return;
        }
        Request::Media { root } => {
            match studio_mobile_git::list_media(&root) {
                Ok(value) => report(json!({"value":value})),
                Err(error) => report(json!({"error":error})),
            }
            return;
        }
        Request::Git { profile, job, password, local_path } => (profile, job, password, local_path),
    };
    studio_mobile_git::initialize().unwrap();
    unsafe {
        git2::opts::set_ssl_cert_file(ca.as_path()).unwrap();
    }
    if let Some(root) = local_path {
        match studio_mobile_git::inspect_local(&root, &profile) {
            Ok(value) => report(json!({"value":value})),
            Err(error) => report(json!({"error":error})),
        }
        return;
    }
    match studio_mobile_git::execute(
        &base,
        &profile,
        job,
        password.as_deref().unwrap_or(""),
        &|phase, n, total| {
            report(json!({"progress":{"phase":phase,"loaded":n,"total":total}}));
        },
    ) {
        Ok(value) => report(json!({"value":value})),
        Err(error) => report(json!({"error":error})),
    }
}
