use std::io::Write;

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::secret::Secret;
use crate::store::{CredentialStore, StoreError};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const PROTOCOL: u32 = 1;
const KNOWN_OPS: [&str; 5] = ["hello", "has", "get", "set", "delete"];

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    Hello,
    Has { profile: String },
    Get { profile: String },
    Set { profile: String, password: Secret },
    Delete { profile: String },
}

impl Request {
    fn profile(&self) -> Option<&str> {
        match self {
            Request::Hello => None,
            Request::Has { profile }
            | Request::Get { profile }
            | Request::Delete { profile }
            | Request::Set { profile, .. } => Some(profile),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    BadRequest,
    UnknownOp,
    TooLarge,
    NotFound,
    StoreError,
    /// macOS: something other than a browser started the host.
    UntrustedCaller,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Reply {
    Hello { store: &'static str },
    Has { set: bool },
    Password(Secret),
    Done,
    Error(ErrorCode),
}

impl Reply {
    /// Wire JSON; the caller zeroizes it after writing because it may hold a password.
    pub fn to_bytes(&self) -> Vec<u8> {
        #[derive(Serialize)]
        struct PasswordReply<'a> {
            ok: bool,
            password: &'a str,
        }
        let value = match self {
            Reply::Password(secret) => {
                let reply = PasswordReply {
                    ok: true,
                    password: secret.expose(),
                };
                return serde_json::to_vec(&reply).expect("reply serialises");
            }
            Reply::Hello { store } => {
                json!({"ok": true, "version": VERSION, "protocol": PROTOCOL, "store": store})
            }
            Reply::Has { set } => json!({"ok": true, "set": set}),
            Reply::Done => json!({"ok": true}),
            Reply::Error(code) => json!({"ok": false, "error": code}),
        };
        serde_json::to_vec(&value).expect("reply serialises")
    }
}

/// Profile ids are 1 to 64 characters of `a-z`, `0-9` and `-`.
pub fn valid_profile_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Answers one request; store failures go to `log`, which never sees the password.
pub fn handle(frame: &[u8], store: &dyn CredentialStore, log: &mut dyn Write) -> Reply {
    let request = match serde_json::from_slice::<Request>(frame) {
        Ok(request) => request,
        Err(_) => return Reply::Error(classify(frame)),
    };
    if request.profile().is_some_and(|id| !valid_profile_id(id)) {
        return Reply::Error(ErrorCode::BadRequest);
    }
    let result = match request {
        Request::Hello => Ok(Reply::Hello {
            store: store.kind(),
        }),
        Request::Has { profile } => store.exists(&profile).map(|set| Reply::Has { set }),
        Request::Get { profile } => store.get(&profile).map(Reply::Password),
        Request::Set { password, .. } if password.is_empty() => {
            return Reply::Error(ErrorCode::BadRequest);
        }
        Request::Set { profile, password } => store.set(&profile, &password).map(|()| Reply::Done),
        Request::Delete { profile } => store.delete(&profile).map(|()| Reply::Done),
    };
    result.unwrap_or_else(|err| match err {
        StoreError::NotFound => Reply::Error(ErrorCode::NotFound),
        StoreError::Backend(message) => {
            let _ = writeln!(log, "basic-auth-gateway: store error: {message}");
            Reply::Error(ErrorCode::StoreError)
        }
    })
}

fn classify(frame: &[u8]) -> ErrorCode {
    #[derive(Deserialize)]
    struct OpOnly {
        op: String,
    }
    match serde_json::from_slice::<OpOnly>(frame) {
        Ok(OpOnly { op }) if !KNOWN_OPS.contains(&op.as_str()) => ErrorCode::UnknownOp,
        _ => ErrorCode::BadRequest,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;
    use crate::store::memory::MemoryStore;

    const SENTINEL: &str = "s3ntinel-PASSWORD-9f2c";

    fn run(store: &MemoryStore, frame: &str) -> (Reply, String) {
        let mut log = Vec::new();
        let reply = handle(frame.as_bytes(), store, &mut log);
        (reply, String::from_utf8(log).unwrap())
    }

    fn wire(reply: &Reply) -> Value {
        serde_json::from_slice(&reply.to_bytes()).unwrap()
    }

    #[test]
    fn hello_reports_version_protocol_and_store() {
        let (reply, _) = run(&MemoryStore::default(), r#"{"op":"hello"}"#);
        assert_eq!(
            wire(&reply),
            json!({"ok": true, "version": VERSION, "protocol": 1, "store": "memory"})
        );
    }

    #[test]
    fn set_has_get_delete_round_trip() {
        let store = MemoryStore::default();
        assert_eq!(
            run(&store, r#"{"op":"has","profile":"team-dev"}"#).0,
            Reply::Has { set: false }
        );
        let set = r#"{"op":"set","profile":"team-dev","password":"pw1"}"#;
        assert_eq!(run(&store, set).0, Reply::Done);
        assert_eq!(
            run(&store, r#"{"op":"has","profile":"team-dev"}"#).0,
            Reply::Has { set: true }
        );
        let (reply, _) = run(&store, r#"{"op":"get","profile":"team-dev"}"#);
        assert_eq!(wire(&reply), json!({"ok": true, "password": "pw1"}));
        assert_eq!(
            run(&store, r#"{"op":"delete","profile":"team-dev"}"#).0,
            Reply::Done
        );
        let (reply, _) = run(&store, r#"{"op":"get","profile":"team-dev"}"#);
        assert_eq!(reply, Reply::Error(ErrorCode::NotFound));
    }

    #[test]
    fn deleting_a_missing_item_succeeds() {
        let (reply, _) = run(
            &MemoryStore::default(),
            r#"{"op":"delete","profile":"none"}"#,
        );
        assert_eq!(reply, Reply::Done);
    }

    #[test]
    fn error_codes_on_the_wire() {
        for (code, text) in [
            (ErrorCode::BadRequest, "bad_request"),
            (ErrorCode::UnknownOp, "unknown_op"),
            (ErrorCode::TooLarge, "too_large"),
            (ErrorCode::NotFound, "not_found"),
            (ErrorCode::StoreError, "store_error"),
        ] {
            assert_eq!(
                wire(&Reply::Error(code)),
                json!({"ok": false, "error": text})
            );
        }
    }

    #[test]
    fn rejects_bad_profile_ids() {
        let store = MemoryStore::default();
        let long = "a".repeat(65);
        for id in ["", "Team", "a b", "../x", "é", long.as_str()] {
            let frame = json!({"op": "get", "profile": id}).to_string();
            assert_eq!(
                run(&store, &frame).0,
                Reply::Error(ErrorCode::BadRequest),
                "{id:?}"
            );
        }
        assert!(valid_profile_id(&"a".repeat(64)));
        assert!(valid_profile_id("team-dev-2"));
    }

    #[test]
    fn classifies_malformed_requests() {
        let store = MemoryStore::default();
        for frame in [
            "not json",
            "[]",
            r#"{"profile":"x"}"#,
            r#"{"op":7}"#,
            r#"{"op":"get"}"#,
            r#"{"op":"set","profile":"x"}"#,
            r#"{"op":"set","profile":"x","password":""}"#,
        ] {
            assert_eq!(
                run(&store, frame).0,
                Reply::Error(ErrorCode::BadRequest),
                "{frame}"
            );
        }
        assert_eq!(
            run(&store, r#"{"op":"steal"}"#).0,
            Reply::Error(ErrorCode::UnknownOp)
        );
    }

    #[test]
    fn store_failures_become_store_error_and_are_logged() {
        let (reply, log) = run(&MemoryStore::failing(), r#"{"op":"get","profile":"x"}"#);
        assert_eq!(reply, Reply::Error(ErrorCode::StoreError));
        assert!(log.contains("store error"));
    }

    #[test]
    fn the_password_never_leaks_outside_a_get_reply() {
        let frames = [
            json!({"op": "set", "profile": "team-dev", "password": SENTINEL}),
            json!({"op": "has", "profile": "team-dev"}),
            json!({"op": "delete", "profile": "team-dev"}),
            json!({"op": "set", "profile": "Bad Id", "password": SENTINEL}),
            json!({"op": "set", "profile": "team-dev", "password": SENTINEL, "extra": [SENTINEL]}),
            json!({"op": "nope", "password": SENTINEL}),
            json!({"op": "set", "profile": "team-dev", "password": [SENTINEL]}),
        ];
        for store in [MemoryStore::default(), MemoryStore::failing()] {
            for frame in &frames {
                let (reply, log) = run(&store, &frame.to_string());
                assert!(!log.contains(SENTINEL), "log leaked for {frame}");
                assert!(
                    !format!("{reply:?}").contains(SENTINEL),
                    "Debug leaked for {frame}"
                );
                let bytes = String::from_utf8(reply.to_bytes()).unwrap();
                assert!(!bytes.contains(SENTINEL), "reply leaked for {frame}");
            }
        }
        let store = MemoryStore::default();
        run(
            &store,
            &json!({"op": "set", "profile": "team-dev", "password": SENTINEL}).to_string(),
        );
        let (reply, log) = run(&store, r#"{"op":"get","profile":"team-dev"}"#);
        assert_eq!(format!("{reply:?}"), "Password(***)");
        assert!(!log.contains(SENTINEL));
    }
}
