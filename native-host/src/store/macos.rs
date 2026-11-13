use security_framework::base::Error as KeychainError;
use security_framework::item::{ItemClass, ItemSearchOptions, Limit, SearchResult};
use security_framework::passwords::{
    PasswordOptions, delete_generic_password, generic_password, set_generic_password,
};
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

/// Attribute-only search: it never reads secret data, so it never prompts.
fn search(account: Option<&str>) -> Result<Vec<SearchResult>, StoreError> {
    let mut options = ItemSearchOptions::new();
    options
        .class(ItemClass::generic_password())
        .service(SERVICE)
        .load_attributes(true)
        .limit(Limit::All);
    if let Some(account) = account {
        options.account(account);
    }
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

    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
        set_generic_password(SERVICE, profile, password.expose().as_bytes()).map_err(store_error)
    }

    fn delete(&self, profile: &str) -> Result<(), StoreError> {
        match delete_generic_password(SERVICE, profile) {
            Ok(()) => Ok(()),
            Err(err) if err.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(()),
            Err(err) => Err(store_error(err)),
        }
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
