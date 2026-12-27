//! macOS: another program must not be able to load its code into the installed host, which the Keychain trusts.
#![cfg(target_os = "macos")]
use std::fs;
use std::path::Path;
use std::process::Command;

use basic_auth_gateway::install::signing;

const MARK: &str = "injected-code-ran";

/// `version` output of `host` with a library forced into it.
fn version_with_injection(host: &Path, library: &Path) -> String {
    let output = Command::new(host)
        .arg("version")
        .env("DYLD_INSERT_LIBRARIES", library)
        .output()
        .unwrap();
    assert!(output.status.success());
    String::from_utf8(output.stdout).unwrap()
}

/// macOS enforces the hardened runtime only while System Integrity Protection is on.
fn protection_is_on() -> bool {
    let output = Command::new("/usr/bin/csrutil")
        .arg("status")
        .output()
        .unwrap();
    String::from_utf8_lossy(&output.stdout).contains("status: enabled")
}

#[test]
fn a_hardened_copy_ignores_injected_libraries() {
    let dir = tempfile::tempdir().unwrap();
    let source = dir.path().join("inject.c");
    let library = dir.path().join("inject.dylib");
    fs::write(
        &source,
        format!("#include <unistd.h>\n__attribute__((constructor)) static void go(void) {{ write(1, \"{MARK}\\n\", {}); }}\n", MARK.len() + 1),
    )
    .unwrap();
    let built = Command::new("cc")
        .arg("-dynamiclib")
        .arg("-o")
        .args([&library, &source])
        .status()
        .unwrap();
    assert!(built.success());
    let host = dir.path().join("host");
    fs::copy(env!("CARGO_BIN_EXE_basic-auth-gateway"), &host).unwrap();
    // Without this the test could pass because the library is broken.
    assert!(version_with_injection(&host, &library).contains(MARK));

    signing::harden(&host).unwrap();
    let version = version_with_injection(&host, &library);
    assert_eq!(version.contains(MARK), !protection_is_on(), "{version}");
    assert!(version.contains("basic-auth-gateway "));
}

#[test]
fn hardening_the_same_build_twice_gives_the_same_identity() {
    let dir = tempfile::tempdir().unwrap();
    let identity = |name: &str| {
        let host = dir.path().join(name);
        fs::copy(env!("CARGO_BIN_EXE_basic-auth-gateway"), &host).unwrap();
        signing::harden(&host).unwrap();
        signing::harden(&host).unwrap();
        let output = Command::new("/usr/bin/codesign")
            .args(["-dvvv"])
            .arg(&host)
            .output()
            .unwrap();
        String::from_utf8(output.stderr)
            .unwrap()
            .lines()
            .find(|line| line.starts_with("CDHash="))
            .unwrap()
            .to_string()
    };
    // The Keychain knows a build by this hash, so a reinstall must not change it.
    assert_eq!(identity("first"), identity("second"));
}

#[test]
fn a_file_that_cannot_be_signed_is_an_error() {
    assert!(signing::harden(Path::new("/nonexistent/host")).is_err());
}
