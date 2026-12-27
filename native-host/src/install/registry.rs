use std::io;
use std::ptr;

use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, WIN32_ERROR};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegDeleteTreeW, RegGetValueW, RegSetKeyValueW,
};

use super::apply::Registry;
use crate::winutil::wide;

/// HKEY_CURRENT_USER, where per-user native messaging hosts are registered.
pub struct WindowsRegistry;

fn check(status: WIN32_ERROR) -> io::Result<()> {
    if status == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(status as i32))
    }
}

impl Registry for WindowsRegistry {
    fn set_default(&mut self, key: &str, value: &str) -> io::Result<()> {
        let key = wide(key);
        let value = wide(value);
        let bytes =
            u32::try_from(value.len() * 2).map_err(|_| io::Error::other("value too long"))?;
        // SAFETY: both buffers are NUL-terminated and outlive the call; a null name means the default value.
        check(unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                ptr::null(),
                REG_SZ,
                value.as_ptr().cast(),
                bytes,
            )
        })
    }

    fn get_default(&self, key: &str) -> io::Result<Option<String>> {
        let key = wide(key);
        let mut size = 0u32;
        // SAFETY: a null data pointer asks only for the size.
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                ptr::null(),
                RRF_RT_REG_SZ,
                ptr::null_mut(),
                ptr::null_mut(),
                &mut size,
            )
        };
        if status == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        check(status)?;
        let mut buffer = vec![0u16; (size as usize).div_ceil(2)];
        // SAFETY: `buffer` holds `size` bytes.
        check(unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                ptr::null(),
                RRF_RT_REG_SZ,
                ptr::null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut size,
            )
        })?;
        let len = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
        Ok(Some(String::from_utf16_lossy(&buffer[..len])))
    }

    fn delete(&mut self, key: &str) -> io::Result<()> {
        let key = wide(key);
        // SAFETY: `key` is NUL-terminated.
        match unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, key.as_ptr()) } {
            ERROR_SUCCESS | ERROR_FILE_NOT_FOUND => Ok(()),
            status => check(status),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::install::apply::{install, uninstall};
    use crate::install::{Browser, windows_layout};

    #[test]
    #[ignore = "writes to HKEY_CURRENT_USER"]
    fn set_get_delete_round_trip() {
        let key = format!(r"Software\basic-auth-gateway-test\{}", std::process::id());
        let mut registry = WindowsRegistry;
        registry.set_default(&key, r"C:\x\manifest.json").unwrap();
        assert_eq!(
            registry.get_default(&key).unwrap().as_deref(),
            Some(r"C:\x\manifest.json")
        );
        registry.delete(&key).unwrap();
        assert_eq!(registry.get_default(&key).unwrap(), None);
        registry.delete(&key).unwrap();
        registry
            .delete(r"Software\basic-auth-gateway-test")
            .unwrap();
    }

    #[test]
    #[ignore = "registers a real host for Brave under HKCU"]
    fn real_install_and_uninstall() {
        // Only on throwaway CI machines: it replaces and then removes the real registration.
        if std::env::var_os("CI").is_none() {
            eprintln!("skipped: set CI=1 to run against the real registry");
            return;
        }
        let base = tempfile::tempdir().unwrap();
        let layout = windows_layout(base.path());
        fs::create_dir_all(&layout.targets[0].marker).unwrap();
        let exe = base.path().join("download.exe");
        fs::write(&exe, "v1").unwrap();
        let mut registry = WindowsRegistry;
        let id = "abcdefghijklmnopabcdefghijklmnop";
        assert_eq!(
            install(&layout, &exe, id, &mut registry, |_| Ok(()))
                .unwrap()
                .registered,
            [Browser::Brave]
        );
        let crate::install::Registration::RegistryKey(key) = &layout.targets[0].registration else {
            panic!("expected a registry key");
        };
        let shared = layout.shared_manifest.clone().unwrap();
        assert_eq!(
            registry.get_default(key).unwrap(),
            Some(shared.to_string_lossy().into_owned())
        );
        assert_eq!(
            uninstall(&layout, &mut registry).unwrap().unregistered,
            [Browser::Brave]
        );
        assert_eq!(registry.get_default(key).unwrap(), None);
    }
}
