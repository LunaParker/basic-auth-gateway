use std::cell::RefCell;
use std::collections::BTreeMap;

use super::{CredentialStore, StoreError};
use crate::secret::Secret;

/// In-memory store for tests; `failing()` makes every call return a backend error.
#[derive(Default)]
pub struct MemoryStore {
    items: RefCell<BTreeMap<String, Secret>>,
    fail: bool,
}

impl MemoryStore {
    pub fn failing() -> Self {
        MemoryStore {
            fail: true,
            ..Default::default()
        }
    }

    fn check(&self) -> Result<(), StoreError> {
        if self.fail {
            Err(StoreError::Backend(
                "memory store is set to fail".to_string(),
            ))
        } else {
            Ok(())
        }
    }
}

impl CredentialStore for MemoryStore {
    fn kind(&self) -> &'static str {
        "memory"
    }

    fn get(&self, profile: &str) -> Result<Secret, StoreError> {
        self.check()?;
        self.items
            .borrow()
            .get(profile)
            .cloned()
            .ok_or(StoreError::NotFound)
    }

    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError> {
        self.check()?;
        self.items
            .borrow_mut()
            .insert(profile.to_string(), password.clone());
        Ok(())
    }

    fn delete(&self, profile: &str) -> Result<(), StoreError> {
        self.check()?;
        self.items.borrow_mut().remove(profile);
        Ok(())
    }

    fn exists(&self, profile: &str) -> Result<bool, StoreError> {
        self.check()?;
        Ok(self.items.borrow().contains_key(profile))
    }

    fn list(&self) -> Result<Vec<String>, StoreError> {
        self.check()?;
        Ok(self.items.borrow().keys().cloned().collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn secret(value: &str) -> Secret {
        Secret::new(value.to_string())
    }

    #[test]
    fn stores_and_returns_passwords() {
        let store = MemoryStore::default();
        assert!(!store.exists("b").unwrap());
        store.set("b", &secret("one")).unwrap();
        store.set("a", &secret("two")).unwrap();
        store.set("b", &secret("three")).unwrap();
        assert!(store.exists("b").unwrap());
        assert_eq!(store.get("b").unwrap().expose(), "three");
        assert_eq!(
            store.list().unwrap(),
            vec!["a".to_string(), "b".to_string()]
        );
    }

    #[test]
    fn missing_items() {
        let store = MemoryStore::default();
        assert_eq!(store.get("x"), Err(StoreError::NotFound));
        assert_eq!(store.delete("x"), Ok(()));
    }

    #[test]
    fn failing_store_fails_every_call() {
        let store = MemoryStore::failing();
        assert!(matches!(store.get("x"), Err(StoreError::Backend(_))));
        assert!(matches!(
            store.set("x", &secret("pw")),
            Err(StoreError::Backend(_))
        ));
        assert!(matches!(store.delete("x"), Err(StoreError::Backend(_))));
        assert!(matches!(store.exists("x"), Err(StoreError::Backend(_))));
        assert!(matches!(store.list(), Err(StoreError::Backend(_))));
    }
}
