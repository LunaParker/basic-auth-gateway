use std::process::ExitCode;

use basic_auth_gateway::{cli, commands};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::parse(&args) {
        Ok(command) => commands::run(command),
        Err(message) => {
            eprintln!("basic-auth-gateway: {message}\n\n{}", cli::USAGE);
            ExitCode::from(2)
        }
    }
}
