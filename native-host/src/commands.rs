use std::env;
use std::fmt::Write as _;
use std::io::{self, BufRead};
use std::process::{Command as Process, ExitCode};

use crate::cli::{Command, USAGE};
use crate::handler::{PROTOCOL, VERSION};
use crate::install::{self, Browser, Layout, apply};
use crate::messaging;
use crate::secret::Secret;
use crate::store::{self, CredentialStore};

pub fn run(command: Command) -> ExitCode {
    let result = match command {
        Command::Messaging => return messaging::run_stdio(),
        Command::Help => {
            println!("{USAGE}");
            Ok(())
        }
        Command::Version => {
            println!("basic-auth-gateway {VERSION} (protocol {PROTOCOL})");
            Ok(())
        }
        Command::Install { extension_id } => install_cmd(&extension_id),
        Command::Uninstall { purge } => uninstall_cmd(purge),
        Command::Set {
            profile,
            from_stdin,
        } => set_cmd(&profile, from_stdin),
        Command::Status => status_cmd(),
        Command::Renew => renew_cmd(),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("basic-auth-gateway: {message}");
            ExitCode::FAILURE
        }
    }
}

fn registry() -> Box<dyn apply::Registry> {
    #[cfg(windows)]
    let registry = install::registry::WindowsRegistry;
    #[cfg(not(windows))]
    let registry = apply::NoRegistry;
    Box::new(registry)
}

fn names(browsers: &[Browser]) -> String {
    browsers
        .iter()
        .map(|browser| browser.name())
        .collect::<Vec<_>>()
        .join(", ")
}

fn install_cmd(extension_id: &str) -> Result<(), String> {
    let layout = install::current_layout().map_err(|err| err.to_string())?;
    let exe = env::current_exe().map_err(|err| format!("cannot find this binary: {err}"))?;
    #[cfg(target_os = "macos")]
    let protect = install::signing::harden;
    #[cfg(not(target_os = "macos"))]
    let protect = |_: &std::path::Path| Ok(());
    let report = apply::install(&layout, &exe, extension_id, registry().as_mut(), protect)
        .map_err(|err| format!("install failed: {err}"))?;
    println!("Installed {}", layout.binary.display());
    println!("Allowed extension: {extension_id}");
    if !report.not_installed.is_empty() {
        println!(
            "Not installed for this user: {}",
            names(&report.not_installed)
        );
    }
    if report.registered.is_empty() {
        return Err("no supported browser was found for this user".to_string());
    }
    println!("Registered with: {}", names(&report.registered));
    if cfg!(target_os = "macos") {
        renew_as_the_installed_copy(&layout);
    }
    Ok(())
}

/// Runs `renew` through the installed copy, the binary the Keychain has to trust.
fn renew_as_the_installed_copy(layout: &Layout) {
    if store::open().list().is_ok_and(|ids| ids.is_empty()) {
        return;
    }
    println!(
        "Renewing the stored passwords. If macOS asks for Keychain access, choose Allow, once for each."
    );
    let done = Process::new(&layout.binary).arg("renew").status();
    if !done.is_ok_and(|status| status.success()) {
        eprintln!(
            "If you refused a Keychain prompt, \"{}\" renew asks again.",
            layout.binary.display()
        );
    }
}

fn renew_cmd() -> Result<(), String> {
    if !cfg!(target_os = "macos") {
        println!("Nothing to renew: only the macOS Keychain ties a password to a build.");
        return Ok(());
    }
    let failed = renew_all(store::open().as_ref())?;
    for (id, err) in &failed {
        eprintln!("Not renewed: {id} ({err})");
    }
    if failed.is_empty() {
        println!("Renewed the stored passwords.");
        return Ok(());
    }
    Err(
        "set the passwords above again: older builds may still read them, or they may be gone"
            .to_string(),
    )
}

/// Reads and stores each password again; returns the ones that failed, with why.
fn renew_all(store: &dyn CredentialStore) -> Result<Vec<(String, String)>, String> {
    let mut failed = Vec::new();
    for id in store.list().map_err(|err| err.to_string())? {
        let renewed = store
            .get(&id)
            .and_then(|password| store.set(&id, &password));
        if let Err(err) = renewed {
            failed.push((id, err.to_string()));
        }
    }
    Ok(failed)
}

fn uninstall_cmd(purge: bool) -> Result<(), String> {
    let layout = install::current_layout().map_err(|err| err.to_string())?;
    let report = apply::uninstall(&layout, registry().as_mut())
        .map_err(|err| format!("uninstall failed: {err}"))?;
    if report.unregistered.is_empty() {
        println!("No browser registration was found.");
    } else {
        println!("Unregistered from: {}", names(&report.unregistered));
    }
    for path in &report.leftovers {
        println!(
            "Could not remove {}; delete it once the browser is closed.",
            path.display()
        );
    }
    if purge {
        let store = store::open();
        let ids = store.list().map_err(|err| err.to_string())?;
        for id in &ids {
            store
                .delete(id)
                .map_err(|err| format!("could not delete {id}: {err}"))?;
        }
        let deleted = if ids.is_empty() {
            "none".to_string()
        } else {
            ids.join(", ")
        };
        println!("Deleted stored passwords: {deleted}");
    }
    Ok(())
}

fn set_cmd(profile: &str, from_stdin: bool) -> Result<(), String> {
    let password = if from_stdin {
        read_line_password(&mut io::stdin().lock())?
    } else {
        prompt_password(profile)?
    };
    warn_if_not_the_installed_copy();
    store::open()
        .set(profile, &password)
        .map_err(|err| err.to_string())?;
    println!("Stored the password for {profile}.");
    Ok(())
}

fn prompt_password(profile: &str) -> Result<Secret, String> {
    let read = |prompt: String| rpassword::prompt_password(prompt).map_err(|err| err.to_string());
    let first = Secret::new(read(format!("Password for {profile}: "))?);
    let second = Secret::new(read("Again: ".to_string())?);
    if first.is_empty() {
        return Err("the password is empty".to_string());
    }
    if first != second {
        return Err("the passwords did not match".to_string());
    }
    Ok(first)
}

/// One line from `reader`, without its line ending.
pub fn read_line_password(reader: &mut impl BufRead) -> Result<Secret, String> {
    let mut line = String::new();
    let read = reader.read_line(&mut line);
    let len = line.trim_end_matches(['\r', '\n']).len();
    line.truncate(len);
    let secret = Secret::new(line);
    read.map_err(|err| format!("cannot read stdin: {err}"))?;
    if secret.is_empty() {
        return Err("no password on stdin".to_string());
    }
    Ok(secret)
}

/// The Keychain trusts the binary that wrote an item, so `set` should run as the installed copy.
fn warn_if_not_the_installed_copy() {
    if !cfg!(target_os = "macos") {
        return;
    }
    let (Ok(layout), Ok(exe)) = (install::current_layout(), env::current_exe()) else {
        return;
    };
    if layout.binary.is_file() && !apply::same_file(&exe, &layout.binary) {
        eprintln!(
            "Note: run set through the installed copy ({}) so the Keychain trusts the binary the browser starts.",
            layout.binary.display()
        );
    }
}

fn status_cmd() -> Result<(), String> {
    let layout = install::current_layout().map_err(|err| err.to_string())?;
    let registered = apply::registered(&layout, registry().as_ref());
    let store = store::open();
    let profiles = store.list().map_err(|err| err.to_string());
    print!(
        "{}",
        format_status(&layout, &registered, store.kind(), &profiles)
    );
    Ok(())
}

pub fn format_status(
    layout: &Layout,
    registered: &[Browser],
    store_kind: &str,
    profiles: &Result<Vec<String>, String>,
) -> String {
    let mut out = String::new();
    let _ = writeln!(
        out,
        "basic-auth-gateway {VERSION} (protocol {PROTOCOL}, {store_kind})"
    );
    let installed = if layout.binary.is_file() {
        "installed"
    } else {
        "not installed"
    };
    let _ = writeln!(out, "Binary: {} ({installed})", layout.binary.display());
    for target in &layout.targets {
        let state = if registered.contains(&target.browser) {
            "registered"
        } else if target.installed() {
            "not registered"
        } else {
            "not installed"
        };
        let _ = writeln!(out, "{}: {state}", target.browser.name());
    }
    let _ = match profiles {
        Ok(ids) if ids.is_empty() => writeln!(out, "Passwords stored for: none"),
        Ok(ids) => writeln!(out, "Passwords stored for: {}", ids.join(", ")),
        Err(err) => writeln!(out, "Passwords: cannot list ({err})"),
    };
    out
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::io::Cursor;

    use super::*;
    use crate::store::memory::MemoryStore;
    use crate::store::{CredentialStore, StoreError};

    #[test]
    fn status_lists_binary_browsers_and_profiles() {
        let home = tempfile::tempdir().unwrap();
        let layout = install::macos_layout(home.path());
        fs::create_dir_all(&layout.targets[1].marker).unwrap();
        let profiles = Ok(vec!["a".to_string(), "b".to_string()]);
        let text = format_status(&layout, &[Browser::Brave], "memory", &profiles);
        assert!(text.starts_with(&format!(
            "basic-auth-gateway {VERSION} (protocol 1, memory)\n"
        )));
        assert!(text.contains("(not installed)\n"));
        assert!(text.contains("Brave: registered\n"));
        assert!(text.contains("Chrome: not registered\n"));
        assert!(text.contains("Edge: not installed\n"));
        assert!(text.ends_with("Passwords stored for: a, b\n"));
        let none = format_status(&layout, &[], "memory", &Ok(Vec::new()));
        assert!(none.ends_with("Passwords stored for: none\n"));
    }

    /// Refuses to read one profile, as when the user denies its Keychain prompt.
    struct Denies(MemoryStore, &'static str);

    impl CredentialStore for Denies {
        fn kind(&self) -> &'static str {
            self.0.kind()
        }
        fn get(&self, profile: &str) -> Result<Secret, StoreError> {
            if profile == self.1 {
                return Err(StoreError::Backend("denied".to_string()));
            }
            self.0.get(profile)
        }
        fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
            assert_ne!(
                profile, self.1,
                "an item that wasn't read must not be replaced"
            );
            self.0.set(profile, password)
        }
        fn delete(&self, profile: &str) -> Result<(), StoreError> {
            self.0.delete(profile)
        }
        fn exists(&self, profile: &str) -> Result<bool, StoreError> {
            self.0.exists(profile)
        }
        fn list(&self) -> Result<Vec<String>, StoreError> {
            self.0.list()
        }
    }

    #[test]
    fn renew_stores_each_password_again_and_reports_the_ones_it_could_not_read() {
        let store = Denies(MemoryStore::default(), "b");
        for id in ["a", "b", "c"] {
            store.0.set(id, &Secret::new(format!("pw-{id}"))).unwrap();
        }
        let failed = renew_all(&store).unwrap();
        assert_eq!(failed, [("b".to_string(), "denied".to_string())]);
        for id in ["a", "b", "c"] {
            assert_eq!(store.0.get(id).unwrap().expose(), format!("pw-{id}"));
        }
    }

    #[test]
    fn stdin_password_drops_the_line_ending() {
        let read = |input: &str| read_line_password(&mut Cursor::new(input.to_string()));
        assert_eq!(read("pw\r\n").unwrap().expose(), "pw");
        assert_eq!(read("pw\n").unwrap().expose(), "pw");
        assert_eq!(read("pw").unwrap().expose(), "pw");
        assert!(read("").is_err());
        assert!(read("\n").is_err());
    }
}
