#!/usr/bin/env python3
"""Point the release build of the Expo-generated Android project at the Dari upload key.

Run after `expo prebuild`. The keystore path and passwords come from the environment at
build time (DARI_UPLOAD_STORE_FILE, DARI_UPLOAD_STORE_PASSWORD, DARI_UPLOAD_KEY_ALIAS,
DARI_UPLOAD_KEY_PASSWORD) — nothing secret is written into the project.
"""
import pathlib
import sys

gradle = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "apps/mobile/android/app/build.gradle")
text = gradle.read_text()

if "signingConfigs.release" in text:
    print("release signing already configured")
    sys.exit(0)

anchor = "    signingConfigs {\n"
release_config = """    signingConfigs {
        release {
            storeFile file(System.getenv('DARI_UPLOAD_STORE_FILE'))
            storePassword System.getenv('DARI_UPLOAD_STORE_PASSWORD')
            keyAlias System.getenv('DARI_UPLOAD_KEY_ALIAS')
            keyPassword System.getenv('DARI_UPLOAD_KEY_PASSWORD')
        }
"""
assert text.count(anchor) == 1, "signingConfigs block not found: Expo template changed"
text = text.replace(anchor, release_config)

head, sep, tail = text.partition("        release {\n            // Caution!")
assert sep, "release build type not found: Expo template changed"
tail = tail.replace("signingConfig signingConfigs.debug", "signingConfig signingConfigs.release", 1)
gradle.write_text(head + sep + tail)
print(f"release signing → upload key ({gradle})")
