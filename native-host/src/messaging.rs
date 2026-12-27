use std::io::{self, Read, Write};
use std::process::ExitCode;

use zeroize::Zeroize;

use crate::handler::{self, ErrorCode, Reply};
use crate::protocol::{self, ProtocolError};
use crate::store::{self, CredentialStore};

/// Serves the browser over stdin and stdout with the platform store.
pub fn run_stdio() -> ExitCode {
    #[cfg(target_os = "macos")]
    if !store::test_store_requested()
        && let Err(reason) = crate::caller::check()
    {
        return refuse(
            &mut io::stdin().lock(),
            &mut io::stdout().lock(),
            &mut io::stderr().lock(),
            &reason,
        );
    }
    let store = store::open();
    run(
        &mut io::stdin().lock(),
        &mut io::stdout().lock(),
        &mut io::stderr().lock(),
        store.as_ref(),
    )
}

/// Tells an untrusted caller so, once, without opening the store.
#[cfg(target_os = "macos")]
fn refuse(
    input: &mut impl Read,
    output: &mut impl Write,
    log: &mut impl Write,
    reason: &str,
) -> ExitCode {
    let _ = writeln!(log, "basic-auth-gateway: {reason}");
    if let Ok(Some(mut frame)) = protocol::read_frame(input) {
        frame.zeroize();
        let reply = Reply::Error(ErrorCode::UntrustedCaller).to_bytes();
        let _ = protocol::write_frame(output, &reply);
    }
    ExitCode::FAILURE
}

/// Answers frames until EOF; `output` receives protocol frames and nothing else.
pub fn run(
    input: &mut impl Read,
    output: &mut impl Write,
    log: &mut impl Write,
    store: &dyn CredentialStore,
) -> ExitCode {
    loop {
        match protocol::read_frame(input) {
            Ok(None) => return ExitCode::SUCCESS,
            Ok(Some(mut frame)) => {
                let reply = handler::handle(&frame, store, log);
                frame.zeroize();
                let mut bytes = reply.to_bytes();
                let written = protocol::write_frame(output, &bytes);
                bytes.zeroize();
                if let Err(err) = written {
                    let _ = writeln!(log, "basic-auth-gateway: cannot write a reply: {err}");
                    return ExitCode::FAILURE;
                }
            }
            Err(err) => {
                let _ = writeln!(log, "basic-auth-gateway: {err}");
                if matches!(err, ProtocolError::TooLarge(_)) {
                    let reply = Reply::Error(ErrorCode::TooLarge).to_bytes();
                    let _ = protocol::write_frame(output, &reply);
                }
                return ExitCode::FAILURE;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use serde_json::{Value, json};

    use super::*;
    use crate::store::memory::MemoryStore;

    fn frames(messages: &[Value]) -> Vec<u8> {
        let mut input = Vec::new();
        for message in messages {
            protocol::write_frame(&mut input, message.to_string().as_bytes()).unwrap();
        }
        input
    }

    fn replies(output: &[u8]) -> Vec<Value> {
        let mut cursor = Cursor::new(output);
        let mut out = Vec::new();
        while let Some(frame) = protocol::read_frame(&mut cursor).unwrap() {
            out.push(serde_json::from_slice(&frame).unwrap());
        }
        out
    }

    #[test]
    fn answers_each_frame_until_eof() {
        let store = MemoryStore::default();
        let input = frames(&[
            json!({"op": "hello"}),
            json!({"op": "set", "profile": "p", "password": "pw"}),
            json!({"op": "get", "profile": "p"}),
        ]);
        let (mut output, mut log) = (Vec::new(), Vec::new());
        let code = run(&mut Cursor::new(input), &mut output, &mut log, &store);
        assert_eq!(code, ExitCode::SUCCESS);
        let replies = replies(&output);
        assert_eq!(replies.len(), 3);
        assert_eq!(replies[0]["protocol"], 1);
        assert_eq!(replies[1], json!({"ok": true}));
        assert_eq!(replies[2], json!({"ok": true, "password": "pw"}));
        assert!(log.is_empty());
    }

    #[test]
    fn oversized_message_gets_too_large_and_exit_failure() {
        let mut input = (protocol::MAX_INCOMING + 1).to_ne_bytes().to_vec();
        input.extend(std::iter::repeat_n(b' ', 16));
        let (mut output, mut log) = (Vec::new(), Vec::new());
        let code = run(
            &mut Cursor::new(input),
            &mut output,
            &mut log,
            &MemoryStore::default(),
        );
        assert_eq!(code, ExitCode::FAILURE);
        assert_eq!(
            replies(&output),
            vec![json!({"ok": false, "error": "too_large"})]
        );
    }

    #[test]
    fn truncated_input_exits_with_failure_and_no_reply() {
        let mut input = 10u32.to_ne_bytes().to_vec();
        input.push(b'{');
        let (mut output, mut log) = (Vec::new(), Vec::new());
        let code = run(
            &mut Cursor::new(input),
            &mut output,
            &mut log,
            &MemoryStore::default(),
        );
        assert_eq!(code, ExitCode::FAILURE);
        assert!(output.is_empty());
        assert!(
            String::from_utf8(log)
                .unwrap()
                .contains("middle of a message")
        );
    }
}
