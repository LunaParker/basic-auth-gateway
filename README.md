<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <img src="docs/wordmark-light.svg" width="426" alt="Basic Auth Gateway">
  </picture>
</p>

Some websites that are still being built, usually called DEV or staging sites, are locked behind a shared username and password. Each time you open one, the browser stops and shows a small sign-in box, and you have to type the login again.

Basic Auth Gateway signs in for you. You choose which sites it covers and give it the shared login once; after that, those sites open without the sign-in box. It's made for teams that share one login across many of these sites, and it also keeps automated browser tests from getting stuck at the box.

A small helper program keeps the password in your computer's own password store (Keychain on a Mac, Credential Manager on Windows), outside the browser, and hands it over only for the sites you've chosen.

![The extension's settings page: the helper program is connected, and one profile covers a team's DEV and staging sites.](store/screenshots/1-options.png)

Setting it up needs a terminal: you install the helper program, add the extension to your browser, then add your team's settings and the password. [Install](#install) has the steps. The rest of this page is the technical detail.

## How it works

![The DEV site answers with a 401 Basic challenge. The extension checks the request, asks the native host for the profile's password, the host reads it from the credential store, and the browser resends the request with an Authorization header.](docs/how-it-works.svg)

- The extension holds **profiles**: a username plus the hosts it covers, imported from a preset file or added on the options page.
- When an allowlisted https host sends a Basic Auth challenge, the extension asks the native host for that profile's password and answers once for that host in the request. If the server refuses it, the extension cancels instead of looping, so you get the server's 401 page and a `!` on the toolbar icon.
- It answers only requests you could have made yourself: ones no page started (a typed address, a bookmark, browser automation), ones from a page on a covered host whose profile isn't paused, and top-level GET navigations such as following a link from another site. Other sites' background requests, frames and form posts get the browser's normal behaviour.
- The native host stores passwords by profile id in the OS credential store. The browser lets only this extension's ID start it.

## Install

### 1. The native host

**Check the download first.** The host can read the passwords you store in it, so make sure the file is the real one before you run it. With the [GitHub CLI](https://cli.github.com), this confirms that this repository's release workflow built it from the code tagged with that version (put the release's own tag in place of `v0.1.2`):

```sh
gh attestation verify <the file you downloaded> --repo LunaParker/basic-auth-gateway --signer-workflow LunaParker/basic-auth-gateway/.github/workflows/release.yml --source-ref refs/tags/v0.1.2
```

Releases have attestations from the first one made after this repository became public. `SHA256SUMS` catches a damaged download, but it's served from the same place as the files, so it can't prove who made them.

**macOS.** Download the host for your Mac from the latest release: `basic-auth-gateway-macos-arm64` for Apple silicon, or `basic-auth-gateway-macos-x86_64` for Intel (About This Mac shows which chip you have), and `SHA256SUMS` beside it. The binary isn't signed with an Apple Developer ID, so macOS quarantines a copy downloaded in the browser and Gatekeeper won't run it. In Terminal, check the file, clear the quarantine, make it executable and install it:

```sh
cd ~/Downloads
shasum -a 256 -c SHA256SUMS --ignore-missing &&
xattr -c basic-auth-gateway-macos-arm64 &&
chmod +x basic-auth-gateway-macos-arm64 &&
./basic-auth-gateway-macos-arm64 install
```

On an Intel Mac, use the `x86_64` name. If the first line doesn't say `OK`, the rest doesn't run: delete the file.

Or build from source:

```sh
xcode-select --install    # once, if the command line tools aren't installed
brew install rustup
export PATH="$(brew --prefix rustup)/bin:$HOME/.cargo/bin:$PATH"   # add this line to ~/.zshrc too
rustup default stable
cargo install --git https://github.com/LunaParker/basic-auth-gateway basic-auth-gateway --locked
basic-auth-gateway install
```

**Windows.** Download `basic-auth-gateway.exe` and `SHA256SUMS` from the latest release. In PowerShell, check that `Get-FileHash basic-auth-gateway.exe` matches the file's line in `SHA256SUMS`, then run `.\basic-auth-gateway.exe install`. SmartScreen may warn ("More info → Run anyway"). If Smart App Control blocks it, install Rust from rustup.rs and use the `cargo install` line above (building on Windows also needs the Visual Studio C++ Build Tools, which rustup offers to install).

`install` copies the binary to a per-user folder (`~/Library/Application Support/basic-auth-gateway/` or `%LOCALAPPDATA%\Programs\basic-auth-gateway\`) and registers it with Brave, Chrome and Edge, whichever are installed. Brave looks for native hosts where Chrome does, so its registration goes in Chrome's place even when Chrome isn't installed. It needs no admin rights. `basic-auth-gateway status` shows what is registered. If you installed v0.1.0 for Brave without Chrome, run `install` from a newer release: v0.1.0 registered it where Brave doesn't look.

### 2. The extension

Install [Basic Auth Gateway from the Chrome Web Store](https://chromewebstore.google.com/detail/basic-auth-gateway/djheidmbcimneicefamggggpkchbepnn). It works in Brave, Chrome and Edge, and updates itself.

To work on the extension, load it from a clone instead:

1. Remove the store copy. Both have the ID `djheidmbcimneicefamggggpkchbepnn`, the only one the host allows, because the manifest carries the store's public key.
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`) and turn on Developer mode.
3. Choose **Load unpacked** and pick the `extension` folder. After a `git pull`, press the extension's reload button.

Load only a clone you trust: the host can't tell an unpacked build from the store's.

### 3. A profile and a password

1. The options page opens when you install the extension. Later, click its toolbar icon to open it.
2. Either choose **Import preset…** and import your team's preset, or choose **Add profile** and fill in a name, username and hosts yourself. Then allow access to the hosts when the browser asks.
3. Type the password into the dialog's password field or the profile's password field. It goes straight to the credential store; the page only ever shows whether one is set.

A profile's **Edit** button changes its name, username and hosts; its ID stays fixed because the password is stored under it. **Export** and **Export all** download profiles as a preset file, without any password.

A card that says **Needs access** belongs to a profile whose hosts the browser won't let the extension work on, for example after you move to another computer or turn off site access. The extension then never sees those sites ask for a login. Choose **Allow access** on the card.

A profile is **paused** while a password typed in the dialog is being saved, if that save fails, or when it is new to this browser but a password is already stored under its ID on this computer (left by an earlier profile, a reinstall or another browser). A new profile also starts paused when the credential store can't be checked. A paused profile answers nothing until you set its password, or choose **Use stored password** on its card.

From a terminal instead, run `set` through the installed copy so the macOS Keychain trusts the binary the browser starts:

```sh
"$HOME/Library/Application Support/basic-auth-gateway/basic-auth-gateway" set <profile>
<your password manager's CLI> | "$HOME/Library/Application Support/basic-auth-gateway/basic-auth-gateway" set <profile> --stdin
```

On Windows the installed copy is `%LOCALAPPDATA%\Programs\basic-auth-gateway\basic-auth-gateway.exe`. When the shared password rotates, set it again the same way.

**Updating the host on a Mac.** The Keychain ties each password to the build that saved it, so `install` saves them again for the new build. macOS asks for Keychain access once for each stored password; choose Allow. After that, older builds can't read them. If you refuse one, `install` says so, and running `renew` through the installed copy asks again. Only the login keychain is used: if v0.1.1 or older saved your passwords in a different default keychain, set them again and delete the old `basic-auth-gateway` items in Keychain Access.

## Presets

```json
{
  "format": "basic-auth-gateway/preset@1",
  "profiles": [
    {
      "id": "team-dev",
      "label": "Team DEV sites",
      "username": "reviewer",
      "hosts": ["*.dev.example.com", "staging.example.org"]
    }
  ]
}
```

- `id`: 1 to 64 characters of `a-z`, `0-9` and `-`. `username` may not contain `:`.
- `*.example.com` covers `example.com` and every subdomain at any depth. Anything else is one exact hostname. Use the punycode (`xn--`) form for international names.
- Import refuses `*`, single-label wildcards such as `*.ca`, unknown keys, a rule claimed by two profiles, and any key named `password`, so presets never carry secrets.
- Importing again replaces a profile's preset hosts and keeps the hosts you added yourself, in the Add or Edit dialog. Profiles missing from the file are kept.
- The preview says which new profiles will start [paused](#3-a-profile-and-a-password) because a password may already be stored under their ID.
- A preset file is at most 256 KiB, with at most 100 profiles, 200 hosts per profile and a 256-character username.
- The Add and Edit dialog applies the same rules as import, and refuses an ID that another profile already uses.
- **Wildcard only the domains your team runs.** Add hosts on domains someone else operates one at a time: a wildcard there would send the shared password to servers you don't control.

`examples/example.preset.json` includes an `httpbin` profile for trying the extension against `https://httpbin.org/basic-auth/user/passwd` (password `passwd`).

## The toolbar badge

The icon shows nothing while things work. A `!` means the last challenge failed, and the tooltip says why:

| Tooltip | What to do |
|---|---|
| Password refused by *host* | Set the current password for that profile. |
| No password set for *profile* | Set one on the options page. |
| Native host not installed | Download the host and run its `install` command: see [Install](#install). |
| Native host does not allow this extension | Reinstall the host; a fork passes `--extension-id`. |
| Native host needs updating | Install the host release that matches the extension. |
| Native host does not recognise this browser | On a Mac, use Brave, Chrome or Edge: the host answers no other program. On macOS 12 or older, restart the browser if it has just updated. |
| Native host timed out | On macOS, look for a Keychain prompt. If you just updated the host, choose Always Allow; otherwise refuse it. |
| *Profile* is paused | Open the options page and set its password, or use the one already stored. |

When the host can't answer, the browser shows its normal login prompt, so you can still sign in by hand. If the host and extension protocol versions don't match (the protocol number, not the release version), the extension stops using the host and the options page says so.

## Security model

To report a vulnerability, see [SECURITY.md](SECURITY.md).

- The password never reaches web pages: the extension has no content scripts and answers inside its service worker. It keeps no copy; the browser caches an accepted login per site for the session.
- Host permissions cover only your profiles' hosts, only over https. Access left over from a failed import or edit is removed when the browser next starts.
- Only Basic challenges are answered: proxy challenges never are, and Digest, NTLM and Negotiate get the browser's prompt. Each host in a request is answered at most once, even if the extension's background worker restarts in between. A request still open after an hour counts as new.
- Requests other sites start on their own (a script's fetch, an image, a frame, a form post) get no password, so a page you visit can't use your login on a covered site on its own. It can still send you to one with a top-level link, as any link can, so a DEV site's GET endpoints that change things stay reachable that way. Once the browser has accepted a login for a site, it may send it again without asking the extension: Chrome reuses an accepted login for that site's later requests, including ones other sites start, until you quit the browser.
- A profile whose stored password might reach hosts you didn't intend stays [paused](#3-a-profile-and-a-password) until you choose: after a failed save, when its ID already had a password stored, or when the credential store couldn't be checked.
- Only this extension's ID can start the native host. It writes protocol messages to stdout and never logs the password.
- **macOS:** two things stand between a password and other programs running as you. The Keychain item trusts only the host build that saved it, so another program, `security` in a shell included, gets a Keychain prompt. And the host answers only when Brave, Chrome or Edge started it, which it checks against the browser's code signature. `install` signs its copy with Apple's hardened runtime, so another program can't load code into it to borrow its access, and the host uses only your account's login keychain. All of this relies on System Integrity Protection, which is on unless you turned it off. Neither stops malware that's already running as you: it can drive a real browser, replace the host or the unpacked extension, or read what the browser itself sends. A Keychain prompt you didn't cause by running `install` or `renew` is one to refuse.
- **Windows:** Credential Manager has no per-app protection at all, so any program running as you can read the credential.
- A host reached by clicking through a certificate warning still gets the password: the extension answers any covered https host the browser lets you load.

## Uninstall

`basic-auth-gateway uninstall` removes the registrations and the installed binary. Add `--purge` to delete the stored passwords too. Then remove the extension from the browser.

## Forks

A fork with its own extension key has its own ID. Put the fork's public key in `extension/manifest.json`, then run `basic-auth-gateway install --extension-id <id>`.

## Development

```sh
cd native-host && cargo test   # the host
npm test                       # the extension (Node 22 or later, no dependencies)
scripts/package-extension.sh   # the Chrome Web Store zip, into dist/ (needs zip and jq)
```

`cargo test -- --ignored` also runs the tests that touch the real Keychain or Credential Manager. The manual checklist is in `docs/testing.md`.

A `v*` tag builds a release: the Windows host, the macOS hosts for Apple silicon and Intel, the Chrome Web Store zip and a `SHA256SUMS`. The tag must match the manifest's `version`, so bump it first. The release also uploads the three hosts, with a `SHA256SUMS` of their own, to `https://files.lunaparker.dev/basic-auth-gateway/<tag>/`, and refuses a tag that is already there. The upload needs the secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in the `release` environment, which only `v*` tags can use, from an R2 API token with Object Read & Write on the `lunaparker` bucket only.

Workflows pin every action to a commit SHA, and the repo refuses an unpinned one. `native-host/rust-toolchain.toml` pins the compiler for CI, releases and local builds.

`store/render.sh` renders the Chrome Web Store screenshots into `store/screenshots/` from the real options page and `store/mock.js`, and the 440x280 promo tile into `store/promo/`; set `CHROME` to a full Chrome or Chromium binary (chrome-headless-shell lacks the system monospace font). `icon/wordmark.py <Rubik[wght].ttf>` rebuilds the README wordmark as outlines (needs `fonttools` and `uharfbuzz`).

## Licence

[MIT](LICENSE).
