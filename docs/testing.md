# Manual smoke checklist

Run this before tagging a release, on macOS and on Windows. It assumes the host is installed (`basic-auth-gateway install`), the extension is loaded unpacked, and `examples/example.preset.json` is imported. Start from a freshly restarted browser: it caches an accepted login for the session, which would hide the extension's part.

Set the httpbin profile's password to `passwd` on the options page, or with the installed copy: `printf 'passwd\n' | <installed binary> set httpbin --stdin`.

## 0. The browser finds the host

Include a computer that has Brave but not Chrome: Brave looks for native hosts where Chrome does, so a computer with both hides a missing registration. Run `basic-auth-gateway status`, then open the options page.

- Expected: `status` lists Brave as registered and Chrome as not installed, and the options page says the native host is connected.

## 1. A covered host opens without a prompt

Open `https://httpbin.org/basic-auth/user/passwd` in a new window.

- Expected: the JSON body shows `"authenticated": true` and no login prompt appears. The toolbar badge is empty.

## 2. A refused password shows the 401 page

Open `https://httpbin.org/basic-auth/user/not-the-password`.

- Expected: no prompt; the browser shows its own "HTTP ERROR 401" page, which is how it displays httpbin's empty 401 response. The badge shows `!` and its tooltip reads "Password refused by httpbin.org". The options page lists the refusal under the httpbin profile.
- Open the URL from step 1 again: the badge clears.

## 3. A missing host falls back to the normal prompt

Run `basic-auth-gateway uninstall` (without `--purge`), restart the browser, and open the URL from step 1 in a new window. `uninstall` deletes the installed copy, so run the later `install` from the binary you first installed with, such as `~/.cargo/bin/basic-auth-gateway` or a release build.

- Expected: the browser's own login prompt appears; cancel it. The badge shows `!` with "Native host not installed". The options page says the helper program isn't installed, and its link opens the download page in a new tab.
- Run `basic-auth-gateway install` again and reload the options page: it reports the host as connected.

## 4. macOS only: the Keychain access list names the host

- Install a different build of the host, such as a new release. `install` says it's renewing the stored passwords, and macOS asks for Keychain access once for each; choose Allow. Visits to a covered host then don't ask. Reinstalling the same build doesn't ask either.
- After the upgrade, **Remove profile** and saving a new password both work on a profile the previous build saved.
- `security find-generic-password -s basic-auth-gateway -a httpbin -w` in a shell asks for permission instead of printing the password.
- Start the installed host from a script instead of a browser, as `native-host/tests/messaging.rs` does: it answers `untrusted_caller` to everything.

## 5. Adding, editing and exporting a profile

On the options page, choose **Add profile**, enter a name, the username `user`, the host `httpbin.org` and the password `passwd`. Remove the imported httpbin profile first, since two profiles can't share a host.

- Expected: the ID follows the name, the browser asks for access to httpbin.org, and the new card shows "Password: Set". The URL from step 1 opens without a prompt.
- Choose **Edit**, add `example.org` to the hosts and save: the browser asks for access to example.org. Remove it again and save.
- Choose **Export**: the downloaded file imports back with "No change" and contains no password.

## 6. A real site from your team's preset

Import your team's preset, set its password, and open one of its DEV sites, including from a browser-automation session if your team uses one.

- Expected: the site loads with no prompt and the session doesn't stall.

## 7. Only Basic challenges are answered

Open `https://httpbin.org/digest-auth/auth/user/passwd` in a new window.

- Expected: the browser's own login prompt appears; cancel it. The badge stays empty.

## 8. Other sites can't use the login on their own

Restart the browser. Chrome shows the extension a page's request only when the extension has access to the page's site too, so first give it access to example.com: on the options page, open DevTools and run `document.body.onclick = () => chrome.permissions.request({ origins: ['https://example.com/*'] })`, click the page and allow the access. No profile covers example.com, so the next browser restart removes this access again.

Then open `https://example.com`, open its DevTools console, and run:

```js
fetch('https://httpbin.org/basic-auth/user/passwd', { mode: 'no-cors', credentials: 'include' })
```

- Expected: the Network panel shows the request ending 401, with no password sent. The browser may show its own login prompt; cancel it if it does.
- Then run `location.href = 'https://httpbin.org/basic-auth/user/passwd'`. It counts as following a link, so the page opens with `"authenticated": true`.

## 9. Does the browser reuse an accepted login for other sites?

Straight after step 8, go back to `https://example.com` and run the same `fetch` again.

- Record the status. 200 means the browser re-sent the login it accepted in step 8 for another site's request; 401 means it keeps logins per site. The README's security model states which, so update it if a browser release changes the answer.

## 10. Paused profiles

**A password already stored under a new profile's ID.** Store a password under an ID that no profile uses, with the installed copy: `printf 'password\n' | <installed binary> set echo-demo --stdin`. Save this as `echo-demo.preset.json` and import it:

```json
{
  "format": "basic-auth-gateway/preset@1",
  "profiles": [{ "id": "echo-demo", "label": "Postman Echo", "username": "postman", "hosts": ["postman-echo.com"] }]
}
```

- Expected: the preview says a password is already stored under this ID. After the import the card shows **Paused** and **Use stored password**, and `https://postman-echo.com/basic-auth` gets the browser's prompt with the badge reading "Postman Echo is paused". Choose **Use stored password**, then open the URL in a new window: it shows `"authenticated": true`. Remove the profile afterwards.

**A password that fails to save.** Run `basic-auth-gateway uninstall` (without `--purge`). Edit the httpbin profile, type `passwd` as its password and save. Then quit the browser completely and start it again, so the httpbin login it accepted in steps 8 and 9 is gone.

- Expected: the card says the profile is paused because the last save didn't finish, and the httpbin URL from step 1 gets the browser's prompt; cancel it without typing a login. Run `basic-auth-gateway install` (from that same binary), reload the options page and save `passwd` on the card: the pause clears and step 1 works again.

## 11. Leftover host access goes at the next start

On the options page, open DevTools and run `document.body.onclick = () => chrome.permissions.request({ origins: ['https://example.org/*'] })`, click the page and allow the access. If you granted example.org before (for example in step 5), the browser re-grants it without asking; that's expected. Restart the browser, open the options page again and run `chrome.permissions.getAll().then((p) => p.origins)` in its console.

- Expected: `https://example.org/*` is gone and every profile's hosts are still listed.

## 12. A profile without site access says so

On the extension's details page (`brave://extensions`, then **Details**), turn off site access for httpbin.org. Reload the options page.

- Expected: the httpbin card has a **Needs access** badge and an alert. The URL from step 1 gets the browser's own prompt. Choose **Allow access** on the card and accept: the alert goes, and step 1 works again without a restart.

## 13. A fresh install answers without a restart

Remove the extension and load it unpacked again, so it starts with no host access. The options page should open by itself; it doesn't when the extension is only reloaded or updated. Import `examples/example.preset.json` and allow the access the browser asks for. The httpbin password is still stored, so the card shows **Paused**; choose **Use stored password**. Then open the URL from step 1 in a new window, without restarting the browser or reloading the extension.

- Expected: the page shows `"authenticated": true` with no prompt. The browser refuses webRequest listeners from a worker that starts with no host access, so the worker registers them again at the first grant; if this step gets the prompt, that's broken.
