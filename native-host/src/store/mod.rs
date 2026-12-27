use std::fmt;

use crate::secret::Secret;

#[cfg(target_os = "macos")]
pub mod macos;
pub mod memory;
#[cfg(windows)]
pub mod windows;

/// Service name shared by every stored item; the account is the profile id.
pub const SERVICE: &str = "basic-auth-gateway";

#[derive(Debug, PartialEq, Eq)]
pub enum StoreError {
    NotFound,
    /// Message from the OS store; never includes the password.
    Backend(String),
}

impl fmt::Display for StoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            StoreError::NotFound => f.write_str("no password stored for this profile"),
            StoreError::Backend(message) => f.write_str(message),
        }
    }
}

impl std::error::Error for StoreError {}

pub trait CredentialStore {
    /// Name reported by `hello`, such as `macos-keychain`.
    fn kind(&self) -> &'static str;
    fn get(&self, profile: &str) -> Result<Secret, StoreError>;
    fn set(&self, profile: &str, password: &Secret) -> Result<(), StoreError>;
    /// Succeeds when nothing was stored.
    fn delete(&self, profile: &str) -> Result<(), StoreError>;
    /// Checks for an item without reading its secret, so it never prompts.
    fn exists(&self, profile: &str) -> Result<bool, StoreError>;
    /// Profile ids that have a stored item, sorted.
    fn list(&self) -> Result<Vec<String>, StoreError>;
}

#[cfg(debug_assertions)]
const TEST_STORE_VAR: &str = "BASIC_AUTH_GATEWAY_TEST_STORE";

/// The OS store; debug builds use memory when `BASIC_AUTH_GATEWAY_TEST_STORE=memory`.
pub fn open() -> Box<dyn CredentialStore> {
    if test_store_requested() {
        return Box::new(memory::MemoryStore::default());
    }
    platform()
}

/// Never true in a release build.
pub fn test_store_requested() -> bool {
    #[cfg(debug_assertions)]
    return std::env::var(TEST_STORE_VAR).as_deref() == Ok("memory");
    #[cfg(not(debug_assertions))]
    false
}

#[cfg(target_os = "macos")]
fn platform() -> Box<dyn CredentialStore> {
    Box::new(macos::KeychainStore)
}

#[cfg(windows)]
fn platform() -> Box<dyn CredentialStore> {
    Box::new(windows::CredentialManagerStore)
}

#[cfg(not(any(target_os = "macos", windows)))]
compile_error!("basic-auth-gateway supports macOS and Windows only");
