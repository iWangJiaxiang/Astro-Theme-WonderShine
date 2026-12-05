"""Interact with the installed release WebView through Android accessibility."""
import re
import subprocess
import time
from xml.etree import ElementTree

def adb(*args):
    return subprocess.check_output(["adb", *args], text=True).strip()

def control(*labels, role=None, tap=False):
    deadline = time.monotonic() + 60
    last = []
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/studio-upgrade.xml")
            tree = ElementTree.fromstring(adb("shell", "cat", "/sdcard/studio-upgrade.xml"))
        except (subprocess.CalledProcessError, ElementTree.ParseError):
            time.sleep(1)
            continue
        last = []
        for node in tree.iter("node"):
            names = [node.get(key, "") for key in ("text", "content-desc", "hint")]
            last.extend(filter(None, names))
            if role and role != node.get("class"):
                continue
            if labels and not any(label in name for label in labels for name in names):
                continue
            if node.get("enabled") != "true":
                continue
            if tap:
                x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                adb("shell", "input", "tap", str((x + right) // 2), str((y + bottom) // 2))
            return
        time.sleep(1)
    raise RuntimeError(f"Missing {labels or role} in fixture UI: {last[-35:]}")

def start_profile(app, remote):
    adb("shell", "wm", "size", "850x2350")
    adb("shell", "wm", "density", "160")
    adb("shell", "monkey", "-p", app, "1")
    control(role="android.widget.EditText", tap=True)
    adb("shell", "input", "text", remote)
    control("Connection & commit settings", "连接与提交设置", tap=True)
    control("Branch", "分支", tap=True)
    adb("shell", "input", "text", "main")
    control("Connection & commit settings", "连接与提交设置", tap=True)
    control("Download and start writing", "下载并开始创作", tap=True)
    # The first offline connection allocates the profile ID; seed that exact checkout.
    control("Initial workspace download failed", "首次下载 Git 工作区失败")
    roots = ["/data/user/0/" + app, "/storage/emulated/0/Android/data/" + app]
    records = []
    for root in roots:
        if subprocess.run(["adb", "shell", "test", "-d", root]).returncode != 0:
            continue
        for path in adb("shell", "find", root, "-type", "d", "-name", "workspaces").splitlines():
            if path.startswith(root + "/"):
                records.extend(path + "/" + item for item in adb("shell", "ls", path).split()
                               if re.fullmatch(r"[a-f0-9-]{36}", item))
    if len(records) != 1:
        raise RuntimeError(f"Expected one workspace allocated by the installed release, found {records}")
    return records[0] + "/repo"

def open_draft():
    control("Posts", "文章", tap=True)
    control("Upgrade check", tap=True)
    control("Local draft.", "Upgrade check")
