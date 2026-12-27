# Security policy

## Reporting a vulnerability

Please don't open a public issue. Email luna@lunaparker.dev instead.

Say which version, operating system and browser you used, and how to reproduce it. Use made-up hosts and passwords, never real ones. One person maintains this project, so there's no bounty and no promised response time, but every report gets read.

## Supported versions

Only the latest release gets fixes. `basic-auth-gateway version` prints the helper program's version, and the browser's extensions page shows the extension's.

## What to report

- A web page, another extension or someone on the network getting a stored password.
- A login being sent to a host that no profile covers, or to a covered host for a request that a different site started on its own.
- A password showing up in a log, an export, the options page or the extension's storage.
- On macOS, a program other than Brave, Chrome or Edge getting an answer from the helper program.
- A way to publish or serve a release that this repository's release workflow didn't build.

## Known limits

These are how the extension works, or limits of the system under it. The README's [security model](README.md#security-model) has the details.

- Malware already running as you can get the passwords, for example by driving a real browser or replacing the helper program.
- On macOS, the helper program's protections rely on System Integrity Protection, which is on unless you turned it off.
- On Windows, any program running as you can read Credential Manager.
- Once the browser has accepted a login for a site, it can send it again by itself until you quit the browser.
- A covered host that you reach by clicking through a certificate warning still gets the password.
