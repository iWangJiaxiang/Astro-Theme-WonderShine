"""Package the universal Studio app for Mac TestFlight or a credentials-free CI check."""
import base64
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import subprocess
import tempfile

source = Path("apps/studio/src-tauri")
config = json.loads((source / "tauri.conf.json").read_text())
app = source / "target/universal-apple-darwin/release/bundle/macos" / (config["productName"] + ".app")
contents = app / "Contents"
output = Path("temp/studio-macos")
package = output / "Studio.pkg"
distribution = os.environ["STUDIO_RELEASE"] == "true"


def security(*arguments):
    # Neither the arguments (passwords) nor the output (identities) belong in CI logs.
    result = subprocess.run(["security", *arguments], capture_output=True)
    if result.returncode:
        raise SystemExit(f"security {arguments[0]} failed (exit {result.returncode})")
    return result.stdout


def import_identity(keychain, secret, tool, prefixes):
    password = secrets.token_hex(32)
    security("create-keychain", "-p", password, keychain)
    security("unlock-keychain", "-p", password, keychain)
    certificate = keychain.with_suffix(".p12")
    certificate.write_bytes(base64.b64decode(os.environ[secret]))
    security("import", certificate, "-k", keychain, "-P", os.environ[f"{secret}_PASSWORD"],
             "-T", f"/usr/bin/{tool}")
    security("set-key-partition-list", "-S", "apple-tool:,apple:", "-s", "-k", password, keychain)
    identities = security("find-identity", "-v", keychain).decode()
    team = os.environ["APPLE_DEVELOPMENT_TEAM"]
    for fingerprint, name in re.findall(r'([0-9A-F]{40}) "([^"]+)"', identities):
        if name.startswith(prefixes) and name.endswith(f"({team})"):
            return fingerprint, name
    raise SystemExit(f"Missing valid {prefixes} identity for the configured team in {secret}")


def embed_profile(entitlements, signing_identity):
    profile_path = contents / "embedded.provisionprofile"
    profile_path.write_bytes(base64.b64decode(os.environ["MACOS_PROVISION_PROFILE"]))
    profile = plistlib.loads(security("cms", "-D", "-i", profile_path))
    team = os.environ["APPLE_DEVELOPMENT_TEAM"]
    allowed = profile["Entitlements"]
    app_id = allowed.get("com.apple.application-identifier")
    app_ids = [f'{prefix}.{config["identifier"]}' for prefix in profile["ApplicationIdentifierPrefix"]]
    if team not in profile["TeamIdentifier"] or app_id not in app_ids:
        raise SystemExit("Mac provisioning profile does not match the Studio App ID and team")
    if profile["ExpirationDate"] <= datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None):
        raise SystemExit("Mac provisioning profile has expired")
    if "ProvisionedDevices" in profile or profile.get("ProvisionsAllDevices") or allowed.get("com.apple.security.get-task-allow"):
        raise SystemExit("Expected a Mac App Store distribution profile")
    if not any(hashlib.sha1(cert).hexdigest().upper() == signing_identity for cert in profile["DeveloperCertificates"]):
        raise SystemExit("The Mac profile must include the Apple Distribution certificate from IOS_CERTIFICATE")
    entitlements["com.apple.application-identifier"] = app_id
    entitlements["com.apple.developer.team-identifier"] = team
    if allowed.get("beta-reports-active"):
        entitlements["beta-reports-active"] = True


def build_package(directory, app_keychain, installer_keychain):
    entitlements = {
        "com.apple.security.app-sandbox": True,
        "com.apple.security.network.client": True,
        "com.apple.security.files.user-selected.read-write": True,
        "com.apple.security.files.bookmarks.app-scope": True,
    }
    signing_identity = "-"
    installer_options = []
    signing_options = []
    if distribution:
        # A combined installer P12 may also contain the same application private key.
        signing_identity, _ = import_identity(app_keychain, "IOS_CERTIFICATE", "codesign", "Apple Distribution:")
        embed_profile(entitlements, signing_identity)
        _, installer = import_identity(
            installer_keychain, "MACOS_INSTALLER_CERTIFICATE", "productbuild",
            ("3rd Party Mac Developer Installer:", "Mac Installer Distribution:"),
        )
        signing_options = ["--keychain", app_keychain]
        installer_options = ["--keychain", installer_keychain, "--sign", installer]

    permissions = directory / "Entitlements.plist"
    permissions.write_bytes(plistlib.dumps(entitlements))
    subprocess.run(["codesign", "--force", "--options", "runtime", "--entitlements", permissions,
                    *signing_options, "--sign", signing_identity, app], check=True)
    subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
    result = subprocess.run(["productbuild", "--component", app, "/Applications", *installer_options, package],
                            stdout=subprocess.DEVNULL)
    if result.returncode:
        raise SystemExit(f"productbuild failed (exit {result.returncode})")
    if distribution:
        subprocess.run(["pkgutil", "--check-signature", package], check=True, stdout=subprocess.DEVNULL)


info_path = contents / "Info.plist"
info = plistlib.loads(info_path.read_bytes())
expected_build = os.environ["STUDIO_MACOS_BUILD_NUMBER"] if distribution else config["bundle"]["macOS"]["bundleVersion"]
metadata = {
    "CFBundleIdentifier": config["identifier"],
    "CFBundleShortVersionString": os.environ["STUDIO_VERSION"],
    "CFBundleVersion": expected_build,
}
for field, expected in metadata.items():
    if info.get(field) != expected:
        raise SystemExit(f"Unexpected {field} in the Mac application")
if not info.get("LSApplicationCategoryType"):
    raise SystemExit("Missing Mac App Store category")
if info.get("ITSAppUsesNonExemptEncryption") is not False:
    raise SystemExit("Mac application must declare ITSAppUsesNonExemptEncryption as boolean false")
executable = contents / "MacOS" / info["CFBundleExecutable"]
architectures = subprocess.check_output(["xcrun", "lipo", "-archs", executable], text=True).split()
if not {"arm64", "x86_64"}.issubset(architectures):
    raise SystemExit(f"Expected a universal Mac executable, found {architectures}")

output.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as temporary:
    directory = Path(temporary)
    app_keychain = directory / "application.keychain-db"
    installer_keychain = directory / "installer.keychain-db"
    try:
        build_package(directory, app_keychain, installer_keychain)
    finally:
        for keychain in (app_keychain, installer_keychain):
            if keychain.exists():
                security("delete-keychain", keychain)

(output / "metadata.json").write_text(json.dumps(metadata))
print(f"Verified universal macOS package for Studio {info['CFBundleShortVersionString']} ({expected_build})")
