use core_foundation::data::CFData;
use security_framework::base::Error as KeychainError;
use security_framework::item::{
    ItemAddOptions, ItemAddValue, ItemClass, ItemSearchOptions, Limit, Reference, SearchResult,
};
use security_framework::passwords::{PasswordOptions, generic_password};
use zeroize::Zeroize;

use super::{CredentialStore, SERVICE, StoreError};
use crate::secret::Secret;

const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

/// Generic passwords in the login keychain; their ACL trusts the binary that created them.
pub struct KeychainStore;

fn store_error(err: KeychainError) -> StoreError {
    if err.code() == ERR_SEC_ITEM_NOT_FOUND {
        StoreError::NotFound
    } else {
        StoreError::Backend(format!("keychain error {}: {err}", err.code()))
    }
}

fn search_options(account: Option<&str>) -> ItemSearchOptions {
    let mut options = ItemSearchOptions::new();
    options
        .class(ItemClass::generic_password())
        .service(SERVICE)
        .limit(Limit::All);
    if let Some(account) = account {
        options.account(account);
    }
    options
}

/// Attribute-only search: it never reads secret data, so it never prompts.
fn search(account: Option<&str>) -> Result<Vec<SearchResult>, StoreError> {
    found(search_options(account).load_attributes(true))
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
        let bytes = generic_password(PasswordOptions::new_generic_password(SERVICE, profile))
            .map_err(store_error)?;
        String::from_utf8(bytes).map(Secret::new).map_err(|err| {
            err.into_bytes().zeroize();
            StoreError::Backend("stored password is not UTF-8".to_string())
        })
    }

    /// Replaces the item: an update would keep the old one's access list, and every program on it.
    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
        self.delete(profile)?;
        ItemAddOptions::new(ItemAddValue::Data {
            class: ItemClass::generic_password(),
            data: CFData::from_buffer(password.expose().as_bytes()),
        })
        .set_service(SERVICE)
        .set_account_name(profile)
        .set_label(SERVICE)
        .add()
        .map_err(store_error)
    }

    /// Deletes by reference: SecItemDelete refuses an item that another build of the host created.
    fn delete(&self, profile: &str) -> Result<(), StoreError> {
        for result in found(search_options(Some(profile)).load_refs(true))? {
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

    /// An item only its creator may use, as every upgrade finds them. `OTHER_BUILD` is another build of the host.
    #[test]
    #[ignore = "touches the real login keychain: set OTHER_BUILD to a different build of the host"]
    fn set_and_delete_work_on_an_item_another_build_created() {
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
