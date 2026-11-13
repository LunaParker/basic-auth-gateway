use std::process::ExitCode;

use basic_auth_gateway::handler::VERSION;
use basic_auth_gateway::messaging;

fn main() -> ExitCode {
    let first = std::env::args().nth(1);
    if first
        .as_deref()
        .is_some_and(|arg| arg.starts_with("chrome-extension://"))
    {
        return messaging::run_stdio();
    }
    eprintln!(
        "basic-auth-gateway {VERSION}: the browser starts this host; CLI commands are not built yet."
    );
    ExitCode::from(2)
}
