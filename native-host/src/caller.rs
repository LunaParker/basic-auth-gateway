//! macOS: the host answers only a browser. Without this, any program running as the user could start it
//! and be handed a password that the Keychain would have asked about.
use std::ffi::{c_int, c_uint, c_void};
use std::os::unix::process::parent_id;

use security_framework::os::macos::code_signing::{
    Flags, GuestAttributes, SecCode, SecRequirement,
};

/// Signing teams and app identifiers of the browsers that look for this host where `install` puts it.
/// Whole identifiers: a team signs other programs too, and some of those run any script they're given.
const BROWSERS: [(&str, &[&str]); 3] = [
    (
        "KL8N8XSYF4",
        &[
            "com.brave.Browser",
            "com.brave.Browser.beta",
            "com.brave.Browser.nightly",
            "com.brave.Browser.origin",
        ],
    ),
    ("EQHXZ8M8AV", &["com.google.Chrome"]),
    ("UBF8T346G9", &["com.microsoft.edgemac"]),
];

// From XNU's bsd/sys/codesign.h.
const CS_OPS_STATUS: c_uint = 0;
const CS_OPS_IDENTITY: c_uint = 11;
const CS_OPS_TEAMID: c_uint = 14;
const CS_OPS_VALIDATION_CATEGORY: c_uint = 17;
const CS_VALID: u32 = 1;
const CATEGORY_DEVELOPER_ID: u32 = 6;

unsafe extern "C" {
    fn csops(pid: c_int, ops: c_uint, addr: *mut c_void, size: usize) -> c_int;
}

/// What the kernel recorded about a process's signature when it started.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Signature {
    valid: bool,
    category: u32,
    team: String,
    identifier: String,
}

/// Ok when a browser started this process; Err says why not, for stderr.
pub fn check() -> Result<(), String> {
    let parent = parent_id();
    if is_browser(parent) {
        return Ok(());
    }
    Err(format!(
        "not answering: process {parent}, which started this host, is not a browser it knows"
    ))
}

fn is_browser(pid: u32) -> bool {
    let Ok(pid) = c_int::try_from(pid) else {
        return false;
    };
    match kernel_signature(pid) {
        Some(signature) => is_browser_signature(&signature),
        None => passes_requirement(pid),
    }
}

fn is_browser_signature(signature: &Signature) -> bool {
    signature.valid
        && signature.category == CATEGORY_DEVELOPER_ID
        && BROWSERS.iter().any(|(team, identifiers)| {
            signature.team == *team && identifiers.contains(&signature.identifier.as_str())
        })
}

/// The kernel's record outlives an update that replaces the app on disk while the browser runs.
/// None when this macOS can't say how a process was signed, or the process is gone.
fn kernel_signature(pid: c_int) -> Option<Signature> {
    let category = read_u32(pid, CS_OPS_VALIDATION_CATEGORY)?;
    Some(Signature {
        valid: read_u32(pid, CS_OPS_STATUS)? & CS_VALID != 0,
        category,
        // Unsigned and ad hoc programs have no team.
        team: read_text(pid, CS_OPS_TEAMID).unwrap_or_default(),
        identifier: read_text(pid, CS_OPS_IDENTITY).unwrap_or_default(),
    })
}

fn read<const N: usize>(pid: c_int, op: c_uint) -> Option<[u8; N]> {
    let mut buffer = [0u8; N];
    // SAFETY: the kernel writes at most N bytes into `buffer`.
    let status = unsafe { csops(pid, op, buffer.as_mut_ptr().cast(), N) };
    (status == 0).then_some(buffer)
}

fn read_u32(pid: c_int, op: c_uint) -> Option<u32> {
    read::<4>(pid, op).map(u32::from_ne_bytes)
}

/// Text answers start with an 8-byte header and end with a NUL.
fn read_text(pid: c_int, op: c_uint) -> Option<String> {
    let buffer = read::<512>(pid, op)?;
    let text = buffer[8..].split(|&byte| byte == 0).next()?;
    String::from_utf8(text.to_vec()).ok()
}

/// The same rule through Security.framework, for a macOS whose kernel lacks the category.
fn passes_requirement(pid: c_int) -> bool {
    let mut attributes = GuestAttributes::new();
    attributes.set_pid(pid);
    let Ok(code) = SecCode::copy_guest_with_attribues(None, &attributes, Flags::NONE) else {
        return false;
    };
    let Ok(requirement) = requirement_text().parse::<SecRequirement>() else {
        return false;
    };
    code.check_validity(Flags::NONE, &requirement).is_ok()
}

fn requirement_text() -> String {
    let browsers: Vec<String> = BROWSERS
        .iter()
        .flat_map(|(team, identifiers)| {
            identifiers.iter().map(move |identifier| {
                format!(
                    "(certificate leaf[subject.OU] = \"{team}\" and identifier \"{identifier}\")"
                )
            })
        })
        .collect();
    // The two fields mark Apple's Developer ID certificates.
    format!(
        "anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists \
         and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and ({})",
        browsers.join(" or ")
    )
}

#[cfg(test)]
mod tests {
    use std::process::{Child, Command};

    use super::*;

    fn signed(team: &str, identifier: &str) -> Signature {
        Signature {
            valid: true,
            category: CATEGORY_DEVELOPER_ID,
            team: team.to_string(),
            identifier: identifier.to_string(),
        }
    }

    fn sleeper() -> Child {
        Command::new("/bin/sleep").arg("5").spawn().unwrap()
    }

    #[test]
    fn brave_chrome_and_edge_are_browsers() {
        for (team, identifier) in [
            ("KL8N8XSYF4", "com.brave.Browser"),
            ("KL8N8XSYF4", "com.brave.Browser.nightly"),
            ("EQHXZ8M8AV", "com.google.Chrome"),
            ("UBF8T346G9", "com.microsoft.edgemac"),
        ] {
            assert!(
                is_browser_signature(&signed(team, identifier)),
                "{identifier}"
            );
        }
    }

    #[test]
    fn a_name_without_its_team_or_a_team_without_its_browser_is_not_enough() {
        for (team, identifier) in [
            ("", "com.brave.Browser"),
            ("AAAAAAAAAA", "com.google.Chrome"),
            ("EQHXZ8M8AV", "com.brave.Browser"),
            ("EQHXZ8M8AV", "com.google.Chrome.helper"),
            ("UBF8T346G9", "com.microsoft.VSCode"),
        ] {
            assert!(
                !is_browser_signature(&signed(team, identifier)),
                "{identifier}"
            );
        }
    }

    #[test]
    fn a_signature_that_claims_to_be_brave_needs_developer_id_and_to_be_valid() {
        let brave = signed("KL8N8XSYF4", "com.brave.Browser");
        // 10 is ad hoc: anyone can sign that way and choose the names inside.
        assert!(!is_browser_signature(&Signature {
            category: 10,
            ..brave.clone()
        }));
        assert!(!is_browser_signature(&Signature {
            valid: false,
            ..brave
        }));
    }

    #[test]
    fn this_test_and_an_apple_tool_are_not_browsers_either_way_it_is_checked() {
        let mut child = sleeper();
        for pid in [std::process::id(), child.id(), 1] {
            assert!(!is_browser(pid), "{pid}");
            assert!(!passes_requirement(pid as c_int), "{pid}");
        }
        child.kill().unwrap();
        child.wait().unwrap();
        assert!(!is_browser(child.id()), "a process that has gone");
        assert!(!is_browser(u32::MAX));
    }

    #[test]
    fn the_kernel_describes_a_running_apple_tool() {
        let mut child = sleeper();
        let signature = kernel_signature(child.id() as c_int);
        child.kill().unwrap();
        child.wait().unwrap();
        let signature = signature.expect("this macOS reports validation categories");
        assert!(signature.valid);
        assert_eq!(signature.identifier, "com.apple.sleep");
        assert_eq!(signature.team, "");
    }

    #[test]
    fn the_requirement_text_parses() {
        assert!(requirement_text().parse::<SecRequirement>().is_ok());
    }

    #[test]
    #[ignore = "needs a running browser: set BROWSER_PID"]
    fn a_running_browser_passes_both_checks() {
        let pid: u32 = std::env::var("BROWSER_PID").unwrap().parse().unwrap();
        println!("{:?}", kernel_signature(pid as c_int));
        assert!(is_browser(pid));
        assert!(passes_requirement(pid as c_int));
    }
}
