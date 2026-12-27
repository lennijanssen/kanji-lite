"""Builds the Android app (an .apk file) from the web/ folder plus the small wrapper in android/.

NOT YET RUN: this Mac has no Android SDK, so this script has not been tested.

What it needs:
  * the Android SDK with one "build-tools" version and one "platforms/android-NN" installed
    (Android Studio installs both), found via ANDROID_HOME or ~/Library/Android/sdk
  * a Java JDK (javac, keytool) on the PATH

Run:  python3 android/build_apk.py
Result: android/build/KanjiLite.apk  (copy it to the phone and open it to install)
"""
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "build"
KEYSTORE = HERE / "debug.keystore"
KEY_PASS = "android"  # standard throwaway password for a debug signing key
MIN_SDK = "24"
TARGET_SDK = "34"


def run(*cmd) -> None:
    print("  $", " ".join(str(c) for c in cmd))
    subprocess.run([str(c) for c in cmd], check=True)


def find_sdk() -> Path:
    candidates = [os.environ.get("ANDROID_HOME"), os.environ.get("ANDROID_SDK_ROOT"),
                  Path.home() / "Library/Android/sdk"]
    for c in candidates:
        if c and (Path(c) / "build-tools").is_dir():
            return Path(c)
    sys.exit("Android SDK not found. Install Android Studio, or set ANDROID_HOME.")


def newest(folder: Path) -> Path:
    def version(p: Path):
        return [int(x) if x.isdigit() else 0 for x in p.name.replace("android-", "").split(".")]
    items = [p for p in folder.iterdir() if p.is_dir()]
    if not items:
        sys.exit(f"Nothing installed in {folder}.")
    return sorted(items, key=version)[-1]


def main() -> None:
    sdk = find_sdk()
    tools = newest(sdk / "build-tools")
    android_jar = newest(sdk / "platforms") / "android.jar"
    print(f"SDK: {sdk}\nbuild-tools: {tools.name}\nplatform: {android_jar.parent.name}")

    shutil.rmtree(OUT, ignore_errors=True)
    (OUT / "classes").mkdir(parents=True)

    print("1/6 Copy the web app and the icon into the package")
    shutil.copytree(ROOT / "web", OUT / "assets" / "web")
    shutil.copytree(HERE / "res", OUT / "res")
    (OUT / "res" / "mipmap").mkdir()
    shutil.copy(ROOT / "web" / "icons" / "icon-192.png", OUT / "res" / "mipmap" / "ic_launcher.png")

    print("2/6 Compile resources and create the package")
    run(tools / "aapt2", "compile", "--dir", OUT / "res", "-o", OUT / "res.zip")
    run(tools / "aapt2", "link", "-o", OUT / "unsigned.apk", "-I", android_jar,
        "--manifest", HERE / "AndroidManifest.xml", "-A", OUT / "assets",
        "--min-sdk-version", MIN_SDK, "--target-sdk-version", TARGET_SDK,
        "--version-code", "1", "--version-name", "1.0", OUT / "res.zip")

    print("3/6 Compile the Java wrapper")
    sources = sorted((HERE / "src").rglob("*.java"))
    run("javac", "--release", "11", "-cp", android_jar, "-d", OUT / "classes", *sources)

    print("4/6 Convert it to Android's format (dex)")
    classes = sorted((OUT / "classes").rglob("*.class"))
    run(tools / "d8", "--lib", android_jar, "--min-api", MIN_SDK, "--output", OUT, *classes)
    with zipfile.ZipFile(OUT / "unsigned.apk", "a", zipfile.ZIP_DEFLATED) as apk:
        apk.write(OUT / "classes.dex", "classes.dex")

    print("5/6 Align")
    run(tools / "zipalign", "-f", "4", OUT / "unsigned.apk", OUT / "aligned.apk")

    print("6/6 Sign (with a local debug key, fine for installing on your own phone)")
    if not KEYSTORE.exists():
        run("keytool", "-genkeypair", "-keystore", KEYSTORE, "-storepass", KEY_PASS,
            "-keypass", KEY_PASS, "-alias", "debug", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "10000", "-dname", "CN=Kanji Lite Debug")
    run(tools / "apksigner", "sign", "--ks", KEYSTORE, "--ks-pass", f"pass:{KEY_PASS}",
        "--key-pass", f"pass:{KEY_PASS}", "--out", OUT / "KanjiLite.apk", OUT / "aligned.apk")

    print(f"\nDone: {OUT / 'KanjiLite.apk'}")


if __name__ == "__main__":
    main()
