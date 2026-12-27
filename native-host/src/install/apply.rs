use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::{Browser, Layout, Registration, Target, manifest_json};

/// Registry access, behind a trait so tests can use a map.
pub trait Registry {
    fn set_default(&mut self, key: &str, value: &str) -> io::Result<()>;
    fn get_default(&self, key: &str) -> io::Result<Option<String>>;
    /// Succeeds when the key is already gone.
    fn delete(&mut self, key: &str) -> io::Result<()>;
}

/// Stand-in on macOS, where registration is file-based.
pub struct NoRegistry;

impl Registry for NoRegistry {
    fn set_default(&mut self, _key: &str, _value: &str) -> io::Result<()> {
        Err(io::Error::from(io::ErrorKind::Unsupported))
    }

    fn get_default(&self, _key: &str) -> io::Result<Option<String>> {
        Ok(None)
    }

    fn delete(&mut self, _key: &str) -> io::Result<()> {
        Ok(())
    }
}

pub type Protect = fn(&Path) -> io::Result<()>;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct InstallReport {
    pub registered: Vec<Browser>,
    pub not_installed: Vec<Browser>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct UninstallReport {
    pub unregistered: Vec<Browser>,
    /// Paths that could not be removed, such as a running binary on Windows.
    pub leftovers: Vec<PathBuf>,
}

/// `protect` prepares the binary before it replaces the old one and before any browser is told of it.
pub fn install(
    layout: &Layout,
    current_exe: &Path,
    extension_id: &str,
    registry: &mut dyn Registry,
    protect: Protect,
) -> io::Result<InstallReport> {
    fs::create_dir_all(&layout.install_dir)?;
    if same_file(current_exe, &layout.binary) {
        protect(&layout.binary)?;
    } else {
        replace_binary(current_exe, &layout.binary, protect)?;
    }
    let manifest = manifest_json(&layout.binary, extension_id);
    if let Some(shared) = &layout.shared_manifest {
        fs::write(shared, &manifest)?;
    }
    let (installed, absent): (Vec<_>, Vec<_>) =
        layout.targets.iter().partition(|target| target.installed());
    for target in &installed {
        match &target.registration {
            Registration::ManifestFile(path) => {
                if let Some(parent) = path.parent() {
                    fs::create_dir_all(parent)?;
                }
                fs::write(path, &manifest)?;
            }
            Registration::RegistryKey(key) => {
                let shared = layout.shared_manifest.as_ref().ok_or_else(|| {
                    io::Error::other("registry registration needs a shared manifest")
                })?;
                registry.set_default(key, &shared.to_string_lossy())?;
            }
        }
        if let Some(former) = &target.former {
            unregister(former, registry)?;
        }
    }
    Ok(InstallReport {
        registered: browsers(&installed),
        not_installed: browsers(&absent),
    })
}

pub fn uninstall(layout: &Layout, registry: &mut dyn Registry) -> io::Result<UninstallReport> {
    // Browsers can share a place, so note who is registered before removing anything.
    let found: Vec<_> = layout
        .targets
        .iter()
        .filter(|target| in_place(&target.registration, registry))
        .collect();
    let installed: Vec<_> = found.iter().copied().filter(|t| t.installed()).collect();
    let mut report = UninstallReport {
        unregistered: browsers(if installed.is_empty() {
            &found
        } else {
            &installed
        }),
        ..Default::default()
    };
    for target in &layout.targets {
        unregister(&target.registration, registry)?;
        if let Some(former) = &target.former {
            unregister(former, registry)?;
        }
    }
    let mut paths = vec![
        layout.binary.clone(),
        aside_path(&layout.binary),
        staged_path(&layout.binary),
    ];
    paths.extend(layout.shared_manifest.clone());
    for path in paths {
        if remove_if_present(&path).is_err() {
            report.leftovers.push(path);
        }
    }
    // Succeeds only once the directory is empty.
    let _ = fs::remove_dir(&layout.install_dir);
    Ok(report)
}

/// Installed browsers whose registration is in place.
pub fn registered(layout: &Layout, registry: &dyn Registry) -> Vec<Browser> {
    layout
        .targets
        .iter()
        .filter(|target| target.installed() && in_place(&target.registration, registry))
        .map(|target| target.browser)
        .collect()
}

fn browsers(targets: &[&Target]) -> Vec<Browser> {
    targets.iter().map(|target| target.browser).collect()
}

fn in_place(registration: &Registration, registry: &dyn Registry) -> bool {
    match registration {
        Registration::ManifestFile(path) => path.is_file(),
        Registration::RegistryKey(key) => matches!(registry.get_default(key), Ok(Some(_))),
    }
}

fn unregister(registration: &Registration, registry: &mut dyn Registry) -> io::Result<()> {
    match registration {
        Registration::ManifestFile(path) => remove_if_present(path).map(|_| ()),
        Registration::RegistryKey(key) => registry.delete(key),
    }
}

pub fn same_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

fn remove_if_present(path: &Path) -> io::Result<bool> {
    match fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err),
    }
}

fn aside_path(binary: &Path) -> PathBuf {
    let mut name = binary.file_name().unwrap_or_default().to_os_string();
    name.push(".old");
    binary.with_file_name(name)
}

fn staged_path(binary: &Path) -> PathBuf {
    binary.with_extension("new")
}

/// Stages a copy and renames it into place, restoring the old binary if the swap fails.
fn replace_binary(source: &Path, binary: &Path, protect: Protect) -> io::Result<()> {
    let staged = staged_path(binary);
    if let Err(err) = fs::copy(source, &staged).and_then(|_| protect(&staged)) {
        let _ = fs::remove_file(&staged);
        return Err(err);
    }
    let aside = aside_path(binary);
    let _ = fs::remove_file(&aside);
    let moved = binary.exists();
    let swapped = (|| {
        if moved {
            fs::rename(binary, &aside)?;
        }
        fs::rename(&staged, binary)
    })();
    if let Err(err) = swapped {
        if moved && !binary.exists() {
            let _ = fs::rename(&aside, binary);
        }
        let _ = fs::remove_file(&staged);
        return Err(err);
    }
    let _ = fs::remove_file(&aside);
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use serde_json::Value;

    use super::*;
    use crate::install::{HOST_NAME, macos_layout, windows_layout};

    const ID: &str = "abcdefghijklmnopabcdefghijklmnop";

    /// Installs without signing: these binaries are text.
    fn install_plain(
        layout: &Layout,
        exe: &Path,
        id: &str,
        registry: &mut dyn Registry,
    ) -> io::Result<InstallReport> {
        install(layout, exe, id, registry, |_| Ok(()))
    }

    #[derive(Default)]
    struct FakeRegistry(HashMap<String, String>);

    impl Registry for FakeRegistry {
        fn set_default(&mut self, key: &str, value: &str) -> io::Result<()> {
            self.0.insert(key.to_string(), value.to_string());
            Ok(())
        }

        fn get_default(&self, key: &str) -> io::Result<Option<String>> {
            Ok(self.0.get(key).cloned())
        }

        fn delete(&mut self, key: &str) -> io::Result<()> {
            self.0.remove(key);
            Ok(())
        }
    }

    fn fake_exe(dir: &Path, contents: &str) -> PathBuf {
        let path = dir.join(format!("download-{contents}"));
        fs::write(&path, contents).unwrap();
        path
    }

    fn manifest_path(layout: &Layout, index: usize) -> PathBuf {
        match &layout.targets[index].registration {
            Registration::ManifestFile(path) => path.clone(),
            Registration::RegistryKey(_) => panic!("expected a manifest file"),
        }
    }

    /// Any file or folder at the marker counts as an installed browser.
    fn mark_installed(layout: &Layout, browser: Browser) {
        let target = layout.targets.iter().find(|t| t.browser == browser);
        fs::create_dir_all(&target.unwrap().marker).unwrap();
    }

    fn dir_names(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn macos_install_registers_only_present_browsers() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        mark_installed(&layout, Browser::Brave);
        mark_installed(&layout, Browser::Chrome);
        let report =
            install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        assert_eq!(report.registered, [Browser::Brave, Browser::Chrome]);
        assert_eq!(report.not_installed, [Browser::Edge]);
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v1");
        let manifest: Value =
            serde_json::from_str(&fs::read_to_string(manifest_path(&layout, 0)).unwrap()).unwrap();
        assert_eq!(manifest["name"], HOST_NAME);
        assert_eq!(manifest["path"], layout.binary.to_string_lossy().as_ref());
        assert!(!manifest_path(&layout, 2).exists());
        assert_eq!(
            registered(&layout, &NoRegistry),
            [Browser::Brave, Browser::Chrome]
        );
    }

    #[test]
    fn brave_without_chrome_is_registered_where_brave_looks() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        mark_installed(&layout, Browser::Brave);
        let exe = fake_exe(home.path(), "v1");
        // Twice: the first install creates Chrome's folder, which must not make Chrome look installed.
        for _ in 0..2 {
            let report = install_plain(&layout, &exe, ID, &mut NoRegistry).unwrap();
            assert_eq!(report.registered, [Browser::Brave]);
            assert_eq!(report.not_installed, [Browser::Chrome, Browser::Edge]);
        }
        let manifest = home.path().join(format!(
            "Library/Application Support/Google/Chrome/NativeMessagingHosts/{HOST_NAME}.json"
        ));
        assert!(manifest.is_file());
        assert_eq!(registered(&layout, &NoRegistry), [Browser::Brave]);
        let report = uninstall(&layout, &mut NoRegistry).unwrap();
        assert_eq!(report.unregistered, [Browser::Brave]);
        assert!(!manifest.exists());
    }

    #[test]
    fn install_and_uninstall_clear_the_place_v0_1_0_registered_brave() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        mark_installed(&layout, Browser::Brave);
        let old = home.path().join(format!(
            "Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts/{HOST_NAME}.json"
        ));
        let leave_old = || {
            fs::create_dir_all(old.parent().unwrap()).unwrap();
            fs::write(&old, "{}").unwrap();
        };
        leave_old();
        assert!(registered(&layout, &NoRegistry).is_empty());
        install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        assert!(!old.exists());
        leave_old();
        uninstall(&layout, &mut NoRegistry).unwrap();
        assert!(!old.exists());

        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        mark_installed(&layout, Browser::Brave);
        let old = format!(r"Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\{HOST_NAME}");
        let mut registry = FakeRegistry::default();
        registry.set_default(&old, "old.json").unwrap();
        assert!(registered(&layout, &registry).is_empty());
        install_plain(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
        assert!(!registry.0.contains_key(&old));
        registry.set_default(&old, "old.json").unwrap();
        uninstall(&layout, &mut registry).unwrap();
        assert!(registry.0.is_empty());
    }

    #[test]
    fn uninstall_reports_a_registration_left_by_a_browser_since_removed() {
        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        mark_installed(&layout, Browser::Edge);
        let mut registry = FakeRegistry::default();
        install_plain(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
        fs::remove_dir(&layout.targets[2].marker).unwrap();
        let report = uninstall(&layout, &mut registry).unwrap();
        assert_eq!(report.unregistered, [Browser::Edge]);
        assert!(registry.0.is_empty());
    }

    #[test]
    fn reinstall_replaces_the_binary_and_leaves_no_temporary_files() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        install_plain(&layout, &fake_exe(home.path(), "v2"), ID, &mut NoRegistry).unwrap();
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v2");
        assert_eq!(dir_names(&layout.install_dir), ["basic-auth-gateway"]);
    }

    #[test]
    fn a_binary_that_cannot_be_protected_changes_nothing() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        mark_installed(&layout, Browser::Brave);
        let refuse = |_: &Path| Err(io::Error::other("cannot sign"));
        let exe = fake_exe(home.path(), "v1");
        assert!(install(&layout, &exe, ID, &mut NoRegistry, refuse).is_err());
        assert!(registered(&layout, &NoRegistry).is_empty());
        assert!(!layout.binary.exists());

        install_plain(&layout, &exe, ID, &mut NoRegistry).unwrap();
        let newer = fake_exe(home.path(), "v2");
        assert!(install(&layout, &newer, ID, &mut NoRegistry, refuse).is_err());
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v1");
        assert_eq!(dir_names(&layout.install_dir), ["basic-auth-gateway"]);
    }

    #[test]
    fn installing_from_the_installed_copy_skips_the_copy() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        install_plain(&layout, &layout.binary, ID, &mut NoRegistry).unwrap();
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v1");
    }

    #[test]
    fn windows_install_writes_one_manifest_and_a_key_per_present_browser() {
        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        mark_installed(&layout, Browser::Brave);
        let mut registry = FakeRegistry::default();
        let report =
            install_plain(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
        assert_eq!(report.registered, [Browser::Brave]);
        let shared = layout.shared_manifest.clone().unwrap();
        assert!(shared.is_file());
        let key = format!(r"Software\Google\Chrome\NativeMessagingHosts\{HOST_NAME}");
        assert_eq!(
            registry.0.get(&key),
            Some(&shared.to_string_lossy().into_owned())
        );
        assert_eq!(registry.0.len(), 1);
        assert_eq!(registered(&layout, &registry), [Browser::Brave]);
    }

    #[test]
    fn uninstall_removes_what_install_created() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        mark_installed(&layout, Browser::Brave);
        install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        let report = uninstall(&layout, &mut NoRegistry).unwrap();
        assert_eq!(report.unregistered, [Browser::Brave]);
        assert!(report.leftovers.is_empty());
        assert!(!manifest_path(&layout, 0).exists());
        assert!(!layout.install_dir.exists());

        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        mark_installed(&layout, Browser::Edge);
        let mut registry = FakeRegistry::default();
        install_plain(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
        let report = uninstall(&layout, &mut registry).unwrap();
        assert_eq!(report.unregistered, [Browser::Edge]);
        assert!(registry.0.is_empty());
        assert!(!layout.install_dir.exists());
    }

    #[test]
    fn uninstall_with_nothing_installed_is_a_no_op() {
        let home = tempfile::tempdir().unwrap();
        let report = uninstall(&macos_layout(home.path()), &mut NoRegistry).unwrap();
        assert_eq!(report, UninstallReport::default());
    }

    #[test]
    fn uninstall_removes_a_stray_staged_file() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        install_plain(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        fs::write(layout.binary.with_extension("new"), "partial").unwrap();
        let report = uninstall(&layout, &mut NoRegistry).unwrap();
        assert!(report.leftovers.is_empty());
        assert!(!layout.install_dir.exists());
    }
}
