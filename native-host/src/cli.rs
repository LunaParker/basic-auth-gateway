use crate::handler::valid_profile_id;
use crate::install::{DEFAULT_EXTENSION_ID, valid_extension_id};

#[derive(Debug, PartialEq, Eq)]
pub enum Command {
    Messaging,
    Install {
        extension_id: String,
    },
    Uninstall {
        purge: bool,
    },
    Set {
        profile: String,
        from_stdin: bool,
    },
    Status,
    /// macOS: stores every password again, so only this build can read them.
    Renew,
    Version,
    Help,
}

pub const USAGE: &str = "\
usage: basic-auth-gateway <command>

  install [--extension-id <id>]  copy this binary to its stable path and register it
                                 with Brave, Chrome and Edge
  uninstall [--purge]            remove the registrations and the binary; --purge also
                                 deletes every stored password
  set <profile> [--stdin]        store a profile's password (asked twice, or one line
                                 read from stdin)
  status                         show registrations, the binary, the version and which
                                 profiles have a password
  renew                          macOS: store every password again, so that older builds of
                                 this program can't read them; install does this
  version                        print the version

The browser starts the host itself, passing its extension origin first.";

pub fn parse(args: &[String]) -> Result<Command, String> {
    let mut args = args.iter().map(String::as_str);
    let command = match args.next() {
        None | Some("help" | "--help" | "-h") => return Ok(Command::Help),
        Some(origin) if origin.starts_with("chrome-extension://") => return Ok(Command::Messaging),
        Some("version" | "--version" | "-V") => Command::Version,
        Some("status") => Command::Status,
        Some("renew") => Command::Renew,
        Some("install") => Command::Install {
            extension_id: DEFAULT_EXTENSION_ID.to_string(),
        },
        Some("uninstall") => Command::Uninstall { purge: false },
        Some("set") => {
            let profile = args.next().ok_or("set needs a profile id")?;
            if !valid_profile_id(profile) {
                return Err(format!(
                    "{profile:?} is not a profile id (1-64 characters of a-z, 0-9 and -)"
                ));
            }
            Command::Set {
                profile: profile.to_string(),
                from_stdin: false,
            }
        }
        Some(other) => return Err(format!("unknown command {other:?}")),
    };
    apply_options(command, args)
}

fn apply_options<'a>(
    mut command: Command,
    mut args: impl Iterator<Item = &'a str>,
) -> Result<Command, String> {
    while let Some(arg) = args.next() {
        match (&mut command, arg) {
            (Command::Install { extension_id }, "--extension-id") => {
                let id = args.next().ok_or("--extension-id needs a value")?;
                if !valid_extension_id(id) {
                    return Err(format!("{id:?} is not an extension id (32 letters a-p)"));
                }
                *extension_id = id.to_string();
            }
            (Command::Uninstall { purge }, "--purge") => *purge = true,
            (Command::Set { from_stdin, .. }, "--stdin") => *from_stdin = true,
            _ => return Err(format!("unexpected argument {arg:?}")),
        }
    }
    Ok(command)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_strs(args: &[&str]) -> Result<Command, String> {
        parse(&args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn origin_first_means_messaging() {
        let windows = ["chrome-extension://abc/", "--parent-window=0"];
        assert_eq!(parse_strs(&windows), Ok(Command::Messaging));
        assert_eq!(
            parse_strs(&["chrome-extension://abc/"]),
            Ok(Command::Messaging)
        );
    }

    #[test]
    fn help_and_version() {
        for args in [&[][..], &["help"], &["--help"], &["-h"]] {
            assert_eq!(parse_strs(args), Ok(Command::Help));
        }
        assert_eq!(parse_strs(&["version"]), Ok(Command::Version));
        assert_eq!(parse_strs(&["--version"]), Ok(Command::Version));
    }

    #[test]
    fn renew_takes_no_options() {
        assert_eq!(parse_strs(&["renew"]), Ok(Command::Renew));
        assert!(parse_strs(&["renew", "--all"]).is_err());
    }

    #[test]
    fn install_uses_the_default_id_unless_overridden() {
        let default = Command::Install {
            extension_id: DEFAULT_EXTENSION_ID.to_string(),
        };
        assert_eq!(parse_strs(&["install"]), Ok(default));
        let id = "abcdefghijklmnopabcdefghijklmnop";
        let custom = Command::Install {
            extension_id: id.to_string(),
        };
        assert_eq!(parse_strs(&["install", "--extension-id", id]), Ok(custom));
        assert!(parse_strs(&["install", "--extension-id"]).is_err());
        assert!(parse_strs(&["install", "--extension-id", "nope"]).is_err());
    }

    #[test]
    fn uninstall_and_status() {
        assert_eq!(
            parse_strs(&["uninstall"]),
            Ok(Command::Uninstall { purge: false })
        );
        assert_eq!(
            parse_strs(&["uninstall", "--purge"]),
            Ok(Command::Uninstall { purge: true })
        );
        assert_eq!(parse_strs(&["status"]), Ok(Command::Status));
        assert!(parse_strs(&["status", "--purge"]).is_err());
    }

    #[test]
    fn set_needs_a_valid_profile() {
        let plain = Command::Set {
            profile: "team-dev".to_string(),
            from_stdin: false,
        };
        assert_eq!(parse_strs(&["set", "team-dev"]), Ok(plain));
        let piped = Command::Set {
            profile: "team-dev".to_string(),
            from_stdin: true,
        };
        assert_eq!(parse_strs(&["set", "team-dev", "--stdin"]), Ok(piped));
        assert!(parse_strs(&["set"]).is_err());
        assert!(parse_strs(&["set", "Team Dev"]).is_err());
    }

    #[test]
    fn unknown_commands_are_errors() {
        assert!(parse_strs(&["steal"]).is_err());
    }
}
