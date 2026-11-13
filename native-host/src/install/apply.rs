use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::{Browser, Layout, Registration, manifest_json};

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

pub fn install(
    layout: &Layout,
    current_exe: &Path,
    extension_id: &str,
    registry: &mut dyn Registry,
) -> io::Result<InstallReport> {
    fs::create_dir_all(&layout.install_dir)?;
    if !same_file(current_exe, &layout.binary) {
        replace_binary(current_exe, &layout.binary)?;
    }
    let manifest = manifest_json(&layout.binary, extension_id);
    if let Some(shared) = &layout.shared_manifest {
        fs::write(shared, &manifest)?;
    }
    let mut report = InstallReport::default();
    for target in &layout.targets {
        if !target.profile_dir.is_dir() {
            report.not_installed.push(target.browser);
            continue;
        }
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
        report.registered.push(target.browser);
    }
    Ok(report)
}

pub fn uninstall(layout: &Layout, registry: &mut dyn Registry) -> io::Result<UninstallReport> {
    let mut report = UninstallReport::default();
    for target in &layout.targets {
        let removed = match &target.registration {
            Registration::ManifestFile(path) => remove_if_present(path)?,
            Registration::RegistryKey(key) => {
                let present = registry.get_default(key)?.is_some();
                registry.delete(key)?;
                present
            }
        };
        if removed {
            report.unregistered.push(target.browser);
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

/// Browsers whose registration is in place.
pub fn registered(layout: &Layout, registry: &dyn Registry) -> Vec<Browser> {
    layout
        .targets
        .iter()
        .filter(|target| match &target.registration {
            Registration::ManifestFile(path) => path.is_file(),
            Registration::RegistryKey(key) => matches!(registry.get_default(key), Ok(Some(_))),
        })
        .map(|target| target.browser)
        .collect()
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
fn replace_binary(source: &Path, binary: &Path) -> io::Result<()> {
    let staged = staged_path(binary);
    if let Err(err) = fs::copy(source, &staged) {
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
        fs::create_dir_all(&layout.targets[0].profile_dir).unwrap();
        fs::create_dir_all(&layout.targets[1].profile_dir).unwrap();
        let report = install(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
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
    fn reinstall_replaces_the_binary_and_leaves_no_temporary_files() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        install(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        install(&layout, &fake_exe(home.path(), "v2"), ID, &mut NoRegistry).unwrap();
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v2");
        assert_eq!(dir_names(&layout.install_dir), ["basic-auth-gateway"]);
    }

    #[test]
    fn installing_from_the_installed_copy_skips_the_copy() {
        let home = tempfile::tempdir().unwrap();
        let layout = macos_layout(home.path());
        install(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        install(&layout, &layout.binary, ID, &mut NoRegistry).unwrap();
        assert_eq!(fs::read_to_string(&layout.binary).unwrap(), "v1");
    }

    #[test]
    fn windows_install_writes_one_manifest_and_a_key_per_present_browser() {
        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        fs::create_dir_all(&layout.targets[0].profile_dir).unwrap();
        let mut registry = FakeRegistry::default();
        let report = install(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
        assert_eq!(report.registered, [Browser::Brave]);
        let shared = layout.shared_manifest.clone().unwrap();
        assert!(shared.is_file());
        let key = format!(r"Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\{HOST_NAME}");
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
        fs::create_dir_all(&layout.targets[0].profile_dir).unwrap();
        install(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        let report = uninstall(&layout, &mut NoRegistry).unwrap();
        assert_eq!(report.unregistered, [Browser::Brave]);
        assert!(report.leftovers.is_empty());
        assert!(!manifest_path(&layout, 0).exists());
        assert!(!layout.install_dir.exists());

        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        fs::create_dir_all(&layout.targets[2].profile_dir).unwrap();
        let mut registry = FakeRegistry::default();
        install(&layout, &fake_exe(base.path(), "v1"), ID, &mut registry).unwrap();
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
        install(&layout, &fake_exe(home.path(), "v1"), ID, &mut NoRegistry).unwrap();
        fs::write(layout.binary.with_extension("new"), "partial").unwrap();
        let report = uninstall(&layout, &mut NoRegistry).unwrap();
        assert!(report.leftovers.is_empty());
        assert!(!layout.install_dir.exists());
    }
}
