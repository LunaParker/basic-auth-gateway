use std::io;
use std::path::Path;
use std::process::Command;

/// Signs the installed copy with Apple's hardened runtime, which stops another program loading its code
/// into the one process the Keychain trusts. Ad hoc: it proves nothing about who built it.
pub fn harden(binary: &Path) -> io::Result<()> {
    // A fixed identifier, so the same build always gets the hash that its Keychain items name.
    let output = Command::new("/usr/bin/codesign")
        .args(["--force", "--sign", "-", "--options", "runtime"])
        .args(["--identifier", super::HOST_NAME])
        .arg(binary)
        .output()?;
    if output.status.success() {
        return Ok(());
    }
    Err(io::Error::other(format!(
        "codesign failed: {}",
        String::from_utf8_lossy(&output.stderr).trim()
    )))
}
