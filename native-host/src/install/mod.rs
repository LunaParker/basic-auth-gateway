//! Native messaging host registration for Brave, Chrome and Edge.
use std::io;
use std::path::{Path, PathBuf};

use serde_json::json;

pub mod apply;
#[cfg(windows)]
pub mod registry;

pub const HOST_NAME: &str = "dev.lunaparker.basic_auth_gateway";
/// The Chrome Web Store item's ID; the store's public key in `extension/manifest.json` gives unpacked builds the same one.
pub const DEFAULT_EXTENSION_ID: &str = "djheidmbcimneicefamggggpkchbepnn";
const DESCRIPTION: &str = "Answers HTTP basic-auth challenges from the OS credential store";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Browser {
    Brave,
    Chrome,
    Edge,
}

impl Browser {
    pub fn name(self) -> &'static str {
        match self {
            Browser::Brave => "Brave",
            Browser::Chrome => "Chrome",
            Browser::Edge => "Edge",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Registration {
    /// macOS: the manifest file the browser reads.
    ManifestFile(PathBuf),
    /// Windows: an HKCU subkey whose default value is the manifest path.
    RegistryKey(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Target {
    pub browser: Browser,
    /// Exists only when the browser is installed for this user.
    pub profile_dir: PathBuf,
    pub registration: Registration,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Layout {
    pub install_dir: PathBuf,
    pub binary: PathBuf,
    /// Windows keeps one manifest beside the binary for the registry keys to name.
    pub shared_manifest: Option<PathBuf>,
    pub targets: Vec<Target>,
}

fn manifest_file_name() -> String {
    format!("{HOST_NAME}.json")
}

pub fn macos_layout(home: &Path) -> Layout {
    let support = home.join("Library/Application Support");
    let install_dir = support.join("basic-auth-gateway");
    let targets = [
        (Browser::Brave, "BraveSoftware/Brave-Browser"),
        (Browser::Chrome, "Google/Chrome"),
        (Browser::Edge, "Microsoft Edge"),
    ]
    .into_iter()
    .map(|(browser, dir)| {
        let profile_dir = support.join(dir);
        let manifest = profile_dir
            .join("NativeMessagingHosts")
            .join(manifest_file_name());
        Target {
            browser,
            profile_dir,
            registration: Registration::ManifestFile(manifest),
        }
    })
    .collect();
    Layout {
        binary: install_dir.join("basic-auth-gateway"),
        shared_manifest: None,
        install_dir,
        targets,
    }
}

pub fn windows_layout(local_app_data: &Path) -> Layout {
    let install_dir = local_app_data.join("Programs").join("basic-auth-gateway");
    let targets = [
        (Browser::Brave, "BraveSoftware", "Brave-Browser"),
        (Browser::Chrome, "Google", "Chrome"),
        (Browser::Edge, "Microsoft", "Edge"),
    ]
    .into_iter()
    .map(|(browser, vendor, product)| Target {
        browser,
        profile_dir: local_app_data.join(vendor).join(product),
        registration: Registration::RegistryKey(format!(
            r"Software\{vendor}\{product}\NativeMessagingHosts\{HOST_NAME}"
        )),
    })
    .collect();
    Layout {
        binary: install_dir.join("basic-auth-gateway.exe"),
        shared_manifest: Some(install_dir.join(manifest_file_name())),
        install_dir,
        targets,
    }
}

/// Layout for the current user on this OS.
pub fn current_layout() -> io::Result<Layout> {
    #[cfg(target_os = "macos")]
    let layout = {
        let home = std::env::var_os("HOME").ok_or_else(|| io::Error::other("HOME is not set"))?;
        macos_layout(Path::new(&home))
    };
    #[cfg(windows)]
    let layout = {
        let base = std::env::var_os("LOCALAPPDATA")
            .ok_or_else(|| io::Error::other("LOCALAPPDATA is not set"))?;
        windows_layout(Path::new(&base))
    };
    Ok(layout)
}

pub fn manifest_json(binary: &Path, extension_id: &str) -> String {
    let manifest = json!({
        "name": HOST_NAME,
        "description": DESCRIPTION,
        "path": binary.to_string_lossy(),
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{extension_id}/")],
    });
    let mut text = serde_json::to_string_pretty(&manifest).expect("manifest serialises");
    text.push('\n');
    text
}

/// Chromium extension ids are 32 letters from `a` to `p`.
pub fn valid_extension_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b))
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;

    #[test]
    fn macos_paths() {
        let layout = macos_layout(Path::new("/Users/u"));
        let support = PathBuf::from("/Users/u/Library/Application Support");
        assert_eq!(
            layout.binary,
            support.join("basic-auth-gateway/basic-auth-gateway")
        );
        assert_eq!(layout.shared_manifest, None);
        let brave = &layout.targets[0];
        assert_eq!(brave.browser, Browser::Brave);
        assert_eq!(
            brave.profile_dir,
            support.join("BraveSoftware/Brave-Browser")
        );
        assert_eq!(
            brave.registration,
            Registration::ManifestFile(support.join(
                "BraveSoftware/Brave-Browser/NativeMessagingHosts/dev.lunaparker.basic_auth_gateway.json"
            ))
        );
        let names: Vec<_> = layout.targets.iter().map(|t| t.browser).collect();
        assert_eq!(names, [Browser::Brave, Browser::Chrome, Browser::Edge]);
        assert_eq!(
            layout.targets[2].profile_dir,
            support.join("Microsoft Edge")
        );
    }

    #[test]
    fn windows_paths_and_keys() {
        let base = PathBuf::from("LocalAppData");
        let layout = windows_layout(&base);
        let dir = base.join("Programs").join("basic-auth-gateway");
        assert_eq!(layout.binary, dir.join("basic-auth-gateway.exe"));
        assert_eq!(
            layout.shared_manifest,
            Some(dir.join("dev.lunaparker.basic_auth_gateway.json"))
        );
        let keys: Vec<_> = layout
            .targets
            .iter()
            .map(|t| t.registration.clone())
            .collect();
        assert_eq!(
            keys,
            [
                r"Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\dev.lunaparker.basic_auth_gateway",
                r"Software\Google\Chrome\NativeMessagingHosts\dev.lunaparker.basic_auth_gateway",
                r"Software\Microsoft\Edge\NativeMessagingHosts\dev.lunaparker.basic_auth_gateway",
            ]
            .map(|key| Registration::RegistryKey(key.to_string()))
        );
        assert_eq!(
            layout.targets[0].profile_dir,
            base.join("BraveSoftware").join("Brave-Browser")
        );
    }

    #[test]
    fn manifest_names_the_binary_and_only_our_extension() {
        let id = "abcdefghijklmnopabcdefghijklmnop";
        let text = manifest_json(Path::new("/opt/bag/basic-auth-gateway"), id);
        let manifest: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(manifest["name"], HOST_NAME);
        assert_eq!(manifest["type"], "stdio");
        assert_eq!(manifest["path"], "/opt/bag/basic-auth-gateway");
        assert_eq!(
            manifest["allowed_origins"],
            json!([format!("chrome-extension://{id}/")])
        );
        assert!(text.ends_with('\n'));
    }

    #[test]
    fn extension_id_shape() {
        assert!(valid_extension_id(DEFAULT_EXTENSION_ID));
        assert!(valid_extension_id("abcdefghijklmnopabcdefghijklmnop"));
        assert!(!valid_extension_id("abcdefghijklmnopabcdefghijklmnoq"));
        assert!(!valid_extension_id("abc"));
    }
}
