# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People on a small team who share one HTTP Basic Auth login for their DEV and staging sites, on macOS or Windows, in Brave, Chrome or Edge. Each person sets it up once (installs the native host, loads the extension, imports the team's preset or adds a profile by hand, enters the shared password) and returns only when the shared password rotates or a host needs adding.

## Product Purpose

Opens allowlisted DEV and staging sites without the browser's login prompt, including tabs driven by browser automation that stalls on that prompt, while the password stays in the operating system's credential store. Success is that nobody sees the prompt on a covered site, and that a wrong or missing password is obvious and quick to fix.

## Positioning

The password never lives in the extension: a native host keeps it in the macOS Keychain or Windows Credential Manager and hands it over only for allowlisted https hosts, and only this extension can start the host.

## Operating Context

The options page is opened rarely, usually after the toolbar badge shows a problem or when the password changes, so it must explain itself every time. Setup involves a terminal (`basic-auth-gateway install`), a preset file shared by the team, and the browser's own permission prompt for host access.

## Capabilities and Constraints

- Profiles come from preset files or the options page's Add profile dialog: a username plus host rules (`*.example.com` or exact hosts). Both follow the same rules; presets and exports never carry passwords.
- Passwords are write-only from the page: it shows whether one is set, never the value.
- Host access is requested per host through the browser's permission prompt.
- Extension pages allow no remote scripts or fonts (MV3 content security policy); the page uses the system font stack.
- No organisation names or hostnames appear in the public repository.

## Product Principles

1. Never show or log the password.
2. Make the current state obvious: is the host connected, is a password set, what was the last refusal.
3. Every trust decision, such as granting host access or changing which hosts a profile covers, is shown before it is made.
4. Plain words for a page people visit rarely.

## Accessibility & Inclusion

Keyboard operable, readable in light and dark themes, status changes announced.
