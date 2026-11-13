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
