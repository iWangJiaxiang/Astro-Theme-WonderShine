"""Exercise a public Studio installer and the candidate on a disposable hosted runner."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import tempfile
import time

def run(*args):
    return subprocess.check_output(args, encoding="utf-8").strip()

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Requires an isolated hosted runner")
platform = os.environ["STUDIO_PLATFORM"]
baseline = os.environ["UPGRADE_FROM"]
version = os.environ["STUDIO_VERSION"]
reinstall = baseline == version == "1.0.0"
require(re.fullmatch(r"\d+\.\d+\.\d+", baseline) and
        (reinstall or tuple(map(int, baseline.split("."))) < tuple(map(int, version.split(".")))),
        "Expected an older stable Studio version or the initial 1.0.0 reinstall")
ext = {"linux-x64": ".deb", "windows-x64": ".exe", "macos-arm64": ".dmg", "android": ".apk"}[platform]
artifacts = Path("temp/studio-artifacts")
candidate, = artifacts.glob("*" + ext)
manifest = json.loads((artifacts / (platform + ".json")).read_text())
require(manifest["version"] == version and manifest["source"] == os.environ["STUDIO_SOURCE"], "Candidate identity mismatch")
record, = [f for f in manifest["files"] if f["name"] == candidate.name]
require(hashlib.sha256(candidate.read_bytes()).hexdigest() == record["sha256"], "Candidate digest mismatch")

def launch(binary, stage):
    args = [str(binary)]
    if platform == "linux-x64":
        args = ["xvfb-run", "-a", *args]
    environment = dict(os.environ)
    if platform == "windows-x64":
        environment["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = "--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1"
    with subprocess.Popen(args, env=environment, start_new_session=os.name == "posix") as app:
        try:
            time.sleep(6)
            require(app.poll() is None, "Installed Studio exited during startup")
            if platform == "windows-x64":
                run("node", "apps/studio/tests/native/windows-upgrade-workspace.mjs", stage, relative.parts[1])
        finally:
            if os.name == "posix":
                import signal
                try:
                    os.killpg(app.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
            else:
                app.terminate()

def install(file, expected, directory):
    if platform == "linux-x64":
        require(run("dpkg-deb", "-f", file, "Version") == expected, "Wrong deb version")
        run("sudo", "apt-get", "install", "--reinstall", "-y", str(file.resolve()))
        binary, = [Path(p) for p in run("dpkg", "-L", run("dpkg-deb", "-f", file, "Package")).splitlines() if p.startswith("/usr/bin/")]
    elif platform == "macos-arm64":
        mount = directory / "volume"
        run("hdiutil", "attach", file, "-readonly", "-nobrowse", "-mountpoint", mount)
        try:
            bundle, = mount.glob("*.app")
            target = directory / bundle.name
            if target.exists():
                shutil.rmtree(target)
            run("ditto", bundle, target)
        finally:
            run("hdiutil", "detach", mount)
        info = plistlib.loads((target / "Contents/Info.plist").read_bytes())
        require(info["CFBundleShortVersionString"] == expected and info["CFBundleIdentifier"] == app_id, "Wrong app bundle")
        binary = target / "Contents/MacOS" / info["CFBundleExecutable"]
    else:
        target = directory / "installed"
        run(file.resolve(), "/S", "/D=" + str(target))
        binary, = [f for f in target.glob("*.exe") if "uninstall" not in f.name.lower()]
        os.environ["STUDIO_TEST_BINARY"] = str(binary)
        recorded = run("powershell", "-NoProfile", "-Command", "(Get-Item -LiteralPath $env:STUDIO_TEST_BINARY).VersionInfo.ProductVersion")
        require(recorded.split("+")[0] in [expected, expected + ".0"], "Wrong installed executable version")
    return binary

app_id = "wang.jiaxiang.wondershine-studio"
relative = Path("workspaces/00000000-0000-4000-8000-000000000001/repo")
with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as temporary:
    root = Path(temporary)
    tag = "studio-v" + baseline
    release = json.loads(run("gh", "api", "repos/" + os.environ["GITHUB_REPOSITORY"] + "/releases/tags/" + tag))
    if reinstall:
        require(release["id"] == 476489396, "Expected the original 1.0.0 release")
        require(os.environ["STUDIO_SOURCE"] != "8b856898467177ce66b5cb98381f6a7a5f0d4e7d", "Candidate is the original build")
    require(not release["draft"] and not release["prerelease"] and any(a["name"] == "studio-release.json" for a in release["assets"]), "Incomplete baseline release")
    expected_name = f"WonderShine-Studio-{platform}-{baseline}{ext}"
    asset, = [a for a in release["assets"] if a["name"] == expected_name or
              (a["name"].startswith(platform + "-") and a["name"].endswith(ext))]
    run("gh", "release", "download", tag, "--pattern", asset["name"], "--dir", root)
    old = root / asset["name"]
    require("sha256:" + hashlib.sha256(old.read_bytes()).hexdigest() == asset["digest"], "Public installer digest mismatch")
    mobile = platform == "android"
    if mobile:
        app = "wang.jiaxiang.wondershine_studio"
        run("adb", "root")
        run("adb", "wait-for-device")
        run("adb", "install", old)
        from android_upgrade_ui import control, open_draft, start_profile
        device = start_profile(app, "https://fixture.invalid/blog.git")
        repo = root / "repo"
    else:
        old_binary = install(old, baseline, root)
        data = {"linux-x64": Path.home() / ".local/share", "macos-arm64": Path.home() / "Library/Application Support",
                "windows-x64": Path(os.environ.get("APPDATA", "."))}[platform]
        repo = data / app_id / relative
    repo.mkdir(parents=True, exist_ok=False)
    run("git", "init", "-q", "-b", "main", repo)
    run("git", "-C", repo, "remote", "add", "origin", "https://fixture.invalid/blog.git")
    (repo / "config.toml").write_text('title="Upgrade check site"\nbase_url="https://fixture.invalid"\ndefault_language="en"\n')
    (repo / "data.toml").write_text("")
    for directory in ["public", "content/pages", "content/collections", "content/notes", "content/threads", "content/topics"]:
        (repo / directory).mkdir(parents=True)
    run("git", "-C", repo, "add", "config.toml", "data.toml")
    run("git", "-C", repo, "-c", "user.name=QA", "-c", "user.email=qa@example.invalid", "commit", "-q", "--allow-empty", "-m", "unpublished commit")
    commit = run("git", "-C", repo, "rev-parse", "HEAD")
    draft = repo / "content/articles/qa/index.md"
    draft.parent.mkdir(parents=True)
    draft.write_text('+++\ndraft=true\ntitle="Upgrade check"\n+++\nLocal draft.\n')
    if mobile:
        owner = run("adb", "shell", "stat", "-c", "%u:%g", "/data/user/0/" + app)
        run("adb", "shell", "mkdir", "-p", device)
        run("adb", "push", str(repo) + "/.", device)
        run("adb", "shell", "chown", "-R", owner, device)
        run("adb", "shell", "restorecon", "-R", device)
        control("Download and start writing", "下载并开始创作", tap=True)
        open_draft()
        run("adb", "shell", "am", "force-stop", app)
        run("adb", "install", "-r", candidate)
        if reinstall:
            installed = run("adb", "shell", "pm", "path", app).removeprefix("package:")
            require(run("adb", "shell", "sha256sum", installed).split()[0] == record["sha256"],
                    "The installed APK does not match the candidate")
        require("versionName=" + version in run("adb", "shell", "dumpsys", "package", app).split(), "Wrong installed APK")
        run("adb", "shell", "svc", "wifi", "disable")
        run("adb", "shell", "svc", "data", "disable")
        run("adb", "shell", "monkey", "-p", app, "1")
        time.sleep(6)
        require(run("adb", "shell", "pidof", app), "Offline launch failed")
        open_draft()
        repo = root / "restored"
        run("adb", "pull", device, repo)
        draft = repo / "content/articles/qa/index.md"
    else:
        launch(old_binary, "baseline")
        old_digest = hashlib.sha256(old_binary.read_bytes()).digest()
        new_binary = install(candidate, version, root)
        require(hashlib.sha256(new_binary.read_bytes()).digest() != old_digest, "The old executable was not replaced")
        launch(new_binary, "candidate")
    require(run("git", "-C", repo, "rev-parse", "HEAD") == commit, "Local commit changed")
    require(run("git", "-C", repo, "cat-file", "-t", commit) == "commit", "Commit object missing")
    require(draft.read_text() == '+++\ndraft=true\ntitle="Upgrade check"\n+++\nLocal draft.\n', "Local draft changed")
    print(f"{platform}: {baseline} -> {version}, installed app launched and retained draft and commit")
