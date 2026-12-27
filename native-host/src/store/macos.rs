use std::ffi::{CStr, OsStr};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use core_foundation::data::CFData;
use security_framework::base::Error as KeychainError;
use security_framework::item::{
    ItemAddOptions, ItemAddValue, ItemClass, ItemSearchOptions, Limit, Location, Reference,
    SearchResult,
};
use security_framework::os::macos::keychain::SecKeychain;
use zeroize::Zeroize;

use super::{CredentialStore, SERVICE, StoreError};
use crate::secret::Secret;

const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;
const ERR_SEC_DUPLICATE_ITEM: i32 = -25299;

/// Generic passwords in the login keychain; their ACL trusts the binary that created them.
pub struct KeychainStore;

/// The account's own home, from the user database: whoever starts this process chooses HOME.
fn account_home() -> Option<PathBuf> {
    let mut entry = std::mem::MaybeUninit::<libc::passwd>::uninit();
    let mut buffer = vec![0 as libc::c_char; 4096];
    let mut found = std::ptr::null_mut();
    // SAFETY: the pointers and length describe live buffers; `found` is null unless `entry` was filled.
    let status = unsafe {
        libc::getpwuid_r(
            libc::getuid(),
            entry.as_mut_ptr(),
            buffer.as_mut_ptr(),
            buffer.len(),
            &mut found,
        )
    };
    if status != 0 || found.is_null() {
        return None;
    }
    // SAFETY: `found` points at the filled `entry`, whose strings live in `buffer`.
    let dir = unsafe { CStr::from_ptr((*found).pw_dir) };
    Some(Path::new(OsStr::from_bytes(dir.to_bytes())).to_path_buf())
}

/// The login keychain by path. The default and the search list are settings that any program can change,
/// so using them could put a password in a keychain someone else can open.
fn login_keychain() -> Result<SecKeychain, StoreError> {
    let home = account_home()
        .ok_or_else(|| StoreError::Backend("this account has no home folder".to_string()))?;
    keychain_at(&home.join("Library/Keychains/login.keychain-db"))
}

/// Refuses a missing file: macOS opens it without complaint and then saves to the default keychain.
fn keychain_at(path: &Path) -> Result<SecKeychain, StoreError> {
    if !path.is_file() {
        return Err(StoreError::Backend(format!(
            "there is no login keychain at {}",
            path.display()
        )));
    }
    SecKeychain::open(path).map_err(store_error)
}

fn store_error(err: KeychainError) -> StoreError {
    if err.code() == ERR_SEC_ITEM_NOT_FOUND {
        StoreError::NotFound
    } else {
        StoreError::Backend(format!("keychain error {}: {err}", err.code()))
    }
}

fn search_options(account: Option<&str>) -> Result<ItemSearchOptions, StoreError> {
    let mut options = ItemSearchOptions::new();
    options
        .keychains(&[login_keychain()?])
        .class(ItemClass::generic_password())
        .service(SERVICE)
        .limit(Limit::All);
    if let Some(account) = account {
        options.account(account);
    }
    Ok(options)
}

/// Attribute-only search: it never reads secret data, so it never prompts.
fn search(account: Option<&str>) -> Result<Vec<SearchResult>, StoreError> {
    found(search_options(account)?.load_attributes(true))
}

fn found(options: &ItemSearchOptions) -> Result<Vec<SearchResult>, StoreError> {
    match options.search() {
        Ok(results) => Ok(results),
        Err(err) if err.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(Vec::new()),
        Err(err) => Err(store_error(err)),
    }
}

impl CredentialStore for KeychainStore {
    fn kind(&self) -> &'static str {
        "macos-keychain"
    }

    fn get(&self, profile: &str) -> Result<Secret, StoreError> {
        let mut options = search_options(Some(profile))?;
        let bytes = match options.load_data(true).limit(1).search() {
            Ok(results) => results.into_iter().find_map(|result| match result {
                SearchResult::Data(bytes) => Some(bytes),
                _ => None,
            }),
            Err(err) => return Err(store_error(err)),
        };
        String::from_utf8(bytes.ok_or(StoreError::NotFound)?)
            .map(Secret::new)
            .map_err(|err| {
                err.into_bytes().zeroize();
                StoreError::Backend("stored password is not UTF-8".to_string())
            })
    }

    /// Replaces the item: an update would keep the old one's access list, and every program on it.
    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
        let keychain = login_keychain()?;
        let add = || {
            ItemAddOptions::new(ItemAddValue::Data {
                class: ItemClass::generic_password(),
                data: CFData::from_buffer(password.expose().as_bytes()),
            })
            .set_service(SERVICE)
            .set_account_name(profile)
            .set_label(SERVICE)
            .set_location(Location::FileKeychain(keychain.clone()))
            .add()
        };
        self.delete(profile)?;
        let added = match add() {
            // Another program put an item in the gap; it goes too.
            Err(err) if err.code() == ERR_SEC_DUPLICATE_ITEM => {
                self.delete(profile)?;
                add()
            }
            added => added,
        };
        added.map_err(|err| {
            StoreError::Backend(format!(
                "keychain error {}: {err}; no password is stored for {profile} now",
                err.code()
            ))
        })?;
        if self.exists(profile)? {
            return Ok(());
        }
        Err(StoreError::Backend(format!(
            "macOS did not save the password for {profile} in the login keychain"
        )))
    }

    /// Deletes by reference: SecItemDelete refuses an item that another build of the host created.
    fn delete(&self, profile: &str) -> Result<(), StoreError> {
        for result in found(search_options(Some(profile))?.load_refs(true))? {
            if let SearchResult::Ref(Reference::KeychainItem(item)) = result {
                item.delete();
            }
        }
        // That call reports nothing, so look.
        if self.exists(profile)? {
            return Err(StoreError::Backend(
                "macOS did not delete the Keychain item".to_string(),
            ));
        }
        Ok(())
    }

    fn exists(&self, profile: &str) -> Result<bool, StoreError> {
        Ok(!search(Some(profile))?.is_empty())
    }

    fn list(&self) -> Result<Vec<String>, StoreError> {
        let mut ids: Vec<String> = search(None)?
            .iter()
            .filter_map(|result| result.simplify_dict()?.remove("acct"))
            .collect();
        ids.sort();
        ids.dedup();
        Ok(ids)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "touches the real login keychain"]
    fn set_replaces_an_item_another_program_created() {
        let _quiet = SecKeychain::disable_user_interaction().unwrap();
        let id = format!("bag-test-other-{}", std::process::id());
        // -A lets every program read the item, as one planted to capture a password would.
        let made = std::process::Command::new("/usr/bin/security")
            .args(["add-generic-password", "-A", "-s", SERVICE, "-a", &id])
            .args(["-w", "planted"])
            .status()
            .unwrap();
        assert!(made.success());
        let created = |id: &str| {
            let mut found = search(Some(id)).unwrap();
            assert_eq!(found.len(), 1);
            found.remove(0).simplify_dict().unwrap().remove("cdat")
        };
        let before = created(&id);
        std::thread::sleep(std::time::Duration::from_millis(1100));
        let store = KeychainStore;
        store.set(&id, &Secret::new("mine".to_string())).unwrap();
        let after = created(&id);
        let password = store.get(&id);
        store.delete(&id).unwrap();
        assert_eq!(password.unwrap().expose(), "mine");
        assert_ne!(before, after, "the planted item was updated, not replaced");
    }

    #[test]
    fn a_missing_login_keychain_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        for path in [
            dir.path().join("login.keychain-db"),
            dir.path().to_path_buf(),
        ] {
            assert!(matches!(keychain_at(&path), Err(StoreError::Backend(_))));
        }
    }

    #[test]
    fn the_keychain_is_the_accounts_own_whatever_home_says() {
        let home = account_home().unwrap();
        assert!(home.is_absolute());
        assert!(home.join("Library").is_dir());
    }

    /// Another program chooses HOME and the default keychain, so neither may decide where a password goes.
    #[test]
    #[ignore = "touches the real login keychain"]
    fn a_false_home_does_not_move_the_keychain() {
        let home = tempfile::tempdir().unwrap();
        let output = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--ignored", "--exact"])
            .arg("store::macos::tests::round_trip_in_the_login_keychain")
            .env("HOME", home.path())
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&output.stdout);
        assert!(output.status.success(), "{text}");
        assert!(text.contains("1 passed"), "{text}");
    }

    /// An item only its creator may use, as every upgrade finds them. `OTHER_BUILD` is another build of the host.
    #[test]
    #[ignore = "touches the real login keychain: set OTHER_BUILD to a different build of the host"]
    fn set_and_delete_work_on_an_item_another_build_created() {
        let _quiet = SecKeychain::disable_user_interaction().unwrap();
        let other = std::env::var("OTHER_BUILD").unwrap();
        let store = KeychainStore;
        for replace in [true, false] {
            let id = format!("bag-test-build-{}-{replace}", std::process::id());
            let mut saved = std::process::Command::new(&other)
                .args(["set", &id, "--stdin"])
                .stdin(std::process::Stdio::piped())
                .spawn()
                .unwrap();
            std::io::Write::write_all(saved.stdin.as_mut().unwrap(), b"old\n").unwrap();
            assert!(saved.wait().unwrap().success());
            if replace {
                store.set(&id, &Secret::new("new".to_string())).unwrap();
                assert_eq!(store.get(&id).unwrap().expose(), "new");
            }
            store.delete(&id).unwrap();
            assert!(!store.exists(&id).unwrap());
        }
    }

    #[test]
    #[ignore = "touches the real login keychain"]
    fn round_trip_in_the_login_keychain() {
        let _quiet = SecKeychain::disable_user_interaction().unwrap();
        let store = KeychainStore;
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
