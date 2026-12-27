//! Native messaging host that stores and returns basic-auth passwords by profile id.
#[cfg(target_os = "macos")]
pub mod caller;
pub mod cli;
pub mod commands;
pub mod handler;
pub mod install;
pub mod messaging;
pub mod protocol;
pub mod secret;
pub mod store;
#[cfg(windows)]
pub mod winutil;
