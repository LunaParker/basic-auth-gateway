# Manual smoke checklist

Run this before tagging a release, on macOS and on Windows. It assumes the host is installed (`basic-auth-gateway install`), the extension is loaded unpacked, and `examples/example.preset.json` is imported. Start from a freshly restarted browser: it caches an accepted login for the session, which would hide the extension's part.

Set the httpbin profile's password to `passwd` on the options page, or with the installed copy: `printf 'passwd\n' | <installed binary> set httpbin --stdin`.

## 1. A covered host opens without a prompt

Open `https://httpbin.org/basic-auth/user/passwd` in a new window.

- Expected: the JSON body shows `"authenticated": true` and no login prompt appears. The toolbar badge is empty.

## 2. A refused password shows the 401 page

Open `https://httpbin.org/basic-auth/user/not-the-password`.

- Expected: no prompt; the page is httpbin's empty 401 response. The badge shows `!` and its tooltip reads "Password refused by httpbin.org". The options page lists the refusal under the httpbin profile.
- Open the URL from step 1 again: the badge clears.

## 3. A missing host falls back to the normal prompt

Run `basic-auth-gateway uninstall` (without `--purge`), restart the browser, and open the URL from step 1 in a new window.

- Expected: the browser's own login prompt appears; cancel it. The badge shows `!` with "Native host not installed". The options page says the host is not installed.
- Run `basic-auth-gateway install` again and reload the options page: it reports the host as connected.

## 4. macOS only: the Keychain access list names the host

- After installing a different build of the host, such as a new release, the first visit to a covered host asks once for Keychain access. Choose Always Allow; later visits don't ask. Reinstalling the same build doesn't ask.
- `security find-generic-password -s basic-auth-gateway -a httpbin -w` in a shell asks for permission instead of printing the password. This checks casual reading only: a program running as you can still launch the installed host and ask it for the password.

## 5. Adding, editing and exporting a profile

On the options page, choose **Add profile**, enter a name, the username `user`, the host `httpbin.org` and the password `passwd`. Remove the imported httpbin profile first, since two profiles can't share a host.

- Expected: the ID follows the name, the browser asks for access to httpbin.org, and the new card shows "Password: Set". The URL from step 1 opens without a prompt.
- Choose **Edit**, add `example.org` to the hosts and save: the browser asks for access to example.org. Remove it again and save.
- Choose **Export**: the downloaded file imports back with "No change" and contains no password.

## 6. A real site from your team's preset

Import your team's preset, set its password, and open one of its DEV sites, including from a browser-automation session if your team uses one.

- Expected: the site loads with no prompt and the session doesn't stall.
