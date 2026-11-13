use std::ptr;

use windows_sys::Win32::Foundation::{ERROR_NOT_FOUND, GetLastError};
use windows_sys::Win32::Security::Credentials::{
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredEnumerateW,
    CredFree, CredReadW, CredWriteW,
};
use zeroize::Zeroize;

use super::{CredentialStore, SERVICE, StoreError};
use crate::secret::Secret;
use crate::winutil::{from_wide_ptr, wide};

/// Generic credentials named `basic-auth-gateway:<profile>`, kept on this machine only.
pub struct CredentialManagerStore;

fn target(profile: &str) -> Vec<u16> {
    wide(&format!("{SERVICE}:{profile}"))
}

fn last_error(call: &str) -> StoreError {
    // SAFETY: GetLastError only reads this thread's last-error value.
    let code = unsafe { GetLastError() };
    if code == ERROR_NOT_FOUND {
        StoreError::NotFound
    } else {
        StoreError::Backend(format!("{call} failed with Windows error {code}"))
    }
}

/// # Safety
/// `cred` must point to a credential returned by CredReadW or CredEnumerateW.
unsafe fn take_blob(cred: *const CREDENTIALW) -> Vec<u8> {
    // SAFETY: the caller passes a live credential; its blob is ours to wipe until CredFree.
    unsafe {
        let size = (*cred).CredentialBlobSize as usize;
        let blob = (*cred).CredentialBlob;
        if blob.is_null() || size == 0 {
            return Vec::new();
        }
        let slice = std::slice::from_raw_parts_mut(blob, size);
        let copy = slice.to_vec();
        slice.zeroize();
        copy
    }
}

fn read_blob(profile: &str) -> Result<Vec<u8>, StoreError> {
    let target = target(profile);
    let mut cred: *mut CREDENTIALW = ptr::null_mut();
    // SAFETY: `target` is NUL-terminated; on success `cred` is freed below.
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred) } == 0 {
        return Err(last_error("CredReadW"));
    }
    // SAFETY: CredReadW succeeded, so `cred` stays valid until CredFree.
    unsafe {
        let bytes = take_blob(cred);
        CredFree(cred.cast());
        Ok(bytes)
    }
}

impl CredentialStore for CredentialManagerStore {
    fn kind(&self) -> &'static str {
        "windows-credential-manager"
    }

    fn get(&self, profile: &str) -> Result<Secret, StoreError> {
        String::from_utf8(read_blob(profile)?)
            .map(Secret::new)
            .map_err(|err| {
                err.into_bytes().zeroize();
                StoreError::Backend("stored password is not UTF-8".to_string())
            })
    }

    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
        let mut target = target(profile);
        let mut user = wide(profile);
        let blob = password.expose().as_bytes();
        let size = u32::try_from(blob.len())
            .map_err(|_| StoreError::Backend("password too long".to_string()))?;
        let cred = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            UserName: user.as_mut_ptr(),
            CredentialBlobSize: size,
            CredentialBlob: blob.as_ptr().cast_mut(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // SAFETY: every pointer in `cred` outlives the call, and CredWriteW copies the data.
        if unsafe { CredWriteW(&cred, 0) } == 0 {
            return Err(last_error("CredWriteW"));
        }
        Ok(())
    }

    fn delete(&self, profile: &str) -> Result<(), StoreError> {
        let target = target(profile);
        // SAFETY: `target` is NUL-terminated.
        if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
            return match last_error("CredDeleteW") {
                StoreError::NotFound => Ok(()),
                err => Err(err),
            };
        }
        Ok(())
    }

    fn exists(&self, profile: &str) -> Result<bool, StoreError> {
        match read_blob(profile) {
            Ok(mut bytes) => {
                bytes.zeroize();
                Ok(true)
            }
            Err(StoreError::NotFound) => Ok(false),
            Err(err) => Err(err),
        }
    }

    fn list(&self) -> Result<Vec<String>, StoreError> {
        let filter = wide(&format!("{SERVICE}:*"));
        let prefix = format!("{SERVICE}:");
        let mut count = 0u32;
        let mut creds: *mut *mut CREDENTIALW = ptr::null_mut();
        // SAFETY: `filter` is NUL-terminated; on success `creds` is freed below.
        if unsafe { CredEnumerateW(filter.as_ptr(), 0, &mut count, &mut creds) } == 0 {
            return match last_error("CredEnumerateW") {
                StoreError::NotFound => Ok(Vec::new()),
                err => Err(err),
            };
        }
        let mut ids = Vec::new();
        // SAFETY: CredEnumerateW returned `count` live credentials, valid until CredFree.
        unsafe {
            for i in 0..count as usize {
                let cred = *creds.add(i);
                take_blob(cred).zeroize();
                let name = from_wide_ptr((*cred).TargetName);
                if let Some(id) = name.strip_prefix(&prefix) {
                    ids.push(id.to_string());
                }
            }
            CredFree(creds.cast());
        }
        ids.sort();
        Ok(ids)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "touches the real Credential Manager"]
    fn round_trip_in_credential_manager() {
        let store = CredentialManagerStore;
        let id = format!("bag-test-{}", std::process::id());
        store.delete(&id).unwrap();
        assert!(!store.exists(&id).unwrap());
        store.set(&id, &Secret::new("first".to_string())).unwrap();
        store.set(&id, &Secret::new("second".to_string())).unwrap();
        assert!(store.exists(&id).unwrap());
        assert!(store.list().unwrap().contains(&id));
        assert_eq!(store.get(&id).unwrap().expose(), "second");
        store.delete(&id).unwrap();
        assert_eq!(store.get(&id), Err(StoreError::NotFound));
    }
}
