//! Launches the built host the way a browser does and talks to it over stdio.
use std::io::Write;
use std::process::{Command, Output, Stdio};

use serde_json::{Value, json};

const ORIGIN: &str = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/";
const SENTINEL: &str = "s3ntinel-PASSWORD-9f2c";

fn launch(messages: &[Value]) -> Output {
    let mut host = Command::new(env!("CARGO_BIN_EXE_basic-auth-gateway"));
    host.env("BASIC_AUTH_GATEWAY_TEST_STORE", "memory");
    talk(&mut host, messages)
}

fn talk(host: &mut Command, messages: &[Value]) -> Output {
    let mut child = host
        .arg(ORIGIN)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("host starts");
    let mut stdin = child.stdin.take().unwrap();
    // A host that refuses its caller may exit before it has read everything.
    for message in messages {
        let body = message.to_string();
        let _ = stdin.write_all(&(body.len() as u32).to_ne_bytes());
        let _ = stdin.write_all(body.as_bytes());
    }
    drop(stdin);
    child.wait_with_output().unwrap()
}

/// Splits stdout into frames and fails on any stray byte.
fn frames(stdout: &[u8]) -> Vec<Value> {
    let mut rest = stdout;
    let mut out = Vec::new();
    while !rest.is_empty() {
        assert!(rest.len() >= 4, "stray bytes on stdout");
        let len = u32::from_ne_bytes(rest[..4].try_into().unwrap()) as usize;
        assert!(rest.len() >= 4 + len, "stray bytes on stdout");
        out.push(serde_json::from_slice(&rest[4..4 + len]).expect("frame is JSON"));
        rest = &rest[4 + len..];
    }
    out
}

#[test]
fn hello_over_stdio() {
    // Release builds ignore the memory-store switch, so they would hit the real store.
    if !cfg!(debug_assertions) {
        return;
    }
    let output = launch(&[json!({"op": "hello"})]);
    assert!(output.status.success());
    let expected = json!({
        "ok": true, "version": env!("CARGO_PKG_VERSION"), "protocol": 1, "store": "memory"
    });
    assert_eq!(frames(&output.stdout), vec![expected]);
}

#[test]
fn password_stays_off_stderr() {
    if !cfg!(debug_assertions) {
        return;
    }
    let output = launch(&[
        json!({"op": "set", "profile": "team-dev", "password": SENTINEL}),
        json!({"op": "get", "profile": "team-dev"}),
        json!({"op": "set", "profile": "Bad Id", "password": SENTINEL}),
        json!({"op": "delete", "profile": "team-dev"}),
    ]);
    assert!(output.status.success());
    let replies = frames(&output.stdout);
    assert_eq!(replies.len(), 4);
    assert_eq!(replies[1], json!({"ok": true, "password": SENTINEL}));
    assert_eq!(replies[2], json!({"ok": false, "error": "bad_request"}));
    assert!(!String::from_utf8_lossy(&output.stderr).contains(SENTINEL));
}

/// This test isn't a browser, so on macOS the real host must not even say hello to it.
#[cfg(target_os = "macos")]
#[test]
fn a_host_started_by_another_program_answers_nothing() {
    for message in [
        json!({"op": "hello"}),
        json!({"op": "has", "profile": "no-such-profile"}),
        json!({"op": "get", "profile": "no-such-profile"}),
    ] {
        let mut host = Command::new(env!("CARGO_BIN_EXE_basic-auth-gateway"));
        host.env_remove("BASIC_AUTH_GATEWAY_TEST_STORE");
        let output = talk(&mut host, &[message, json!({"op": "hello"})]);
        assert!(!output.status.success());
        assert_eq!(
            frames(&output.stdout),
            vec![json!({"ok": false, "error": "untrusted_caller"})]
        );
        assert!(String::from_utf8_lossy(&output.stderr).contains("not a browser"));
    }
}
