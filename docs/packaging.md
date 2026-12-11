# Packaging tiili

tiili is packaged with Tauri's bundler. One command builds the installers for the platform you are on:

```sh
npm run bundle
```

The installers land under `src-tauri/target/**/bundle/`. Builds are unsigned unless the signing variables
below are set. Product name and descriptions come from `src-tauri/tauri.conf.json`; the version comes from
`src-tauri/Cargo.toml`, the only file that holds one (`package.json` has none, so npm's script banner shows no
version). Releases do not commit a version bump: the release workflow stamps the tag's version into the build (see
[Releasing](#releasing)), so the repository's `0.0.0-dev` is only a fallback.

| Platform | Installers | What `npm run bundle` runs |
| --- | --- | --- |
| macOS | `.dmg` for Apple Silicon (Intel Macs are not supported) | `tauri build --target aarch64-apple-darwin --bundles app,dmg` (the app target makes the updater bundle) |
| Windows | NSIS setup `.exe` | `tauri build --bundles nsis` |
| Linux | `.AppImage` and `.deb` | `tauri build --bundles appimage,deb` |

Bundling only works on the matching OS: there is no cross-building. Extra arguments are passed on to
`tauri build`, for example `npm run bundle -- --verbose`.

Cargo runs with `--no-default-features`. That leaves out `dev-bridge`, the browser dev server's shell bridge
(`src-tauri/src/bin/dev-bridge.rs`), which needs the default `dev-bridge` feature: Tauri's bundler puts every binary
of the package into the installers, and the bridge must never reach users. Plain `cargo build`, `cargo test` and
`cargo clippy` keep the feature on, so they still build and test it.

The installers also carry `tiili-cli` (`src-tauri/src/bin/tiili-cli.rs`), `tiili <command>` as a console program.
On Windows the app puts it in its `bin` folder as `tiili.exe`, the `tiili` its panes run: the app's own binary is a
GUI program there, which shells do not wait for.

## Installing on this Mac

To try a build as a real Mac app, run:

```sh
npm run install-app
```

It runs `tauri build --bundles app` (without default features, as above) for this Mac's chip (no `.dmg`, no universal binary), quits tiili if it is
running, replaces `/Applications/tiili.app` with the new build, and adds tiili to the Dock if it is not pinned
yet. Pinning edits the `com.apple.dock` `persistent-apps` defaults and restarts the Dock with `killall Dock`;
running the command again replaces the app and leaves the Dock alone. It runs only on macOS and exits with an
error elsewhere.

It builds whatever is checked out and takes the version from git, not from `Cargo.toml`: on a release tag it is
that release's version (`0.3.0`), and past the last tag it is a dev version such as `0.3.1-dev.145+d2c41ae` (the next
patch, the number of commits since `v0.3.0` and the commit). A dev version sorts after the release it builds on and
before any later one, so the in-app updater does not offer the older release but does offer the next. Without a tag
it falls back to `Cargo.toml`'s version. The version is written into `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`
for the build only; the files are put back afterwards, also when the build fails or is
stopped.

To run code that is not on `main` yet, such as `hv/main`, build it from its own worktree so this checkout stays on
`main`:

```sh
git fetch origin && git worktree add ../tiili-hv-main origin/hv/main
cd ../tiili-hv-main && npm run install-app
```

## Prerequisites

All platforms need Node.js with `npm ci` run, and Rust through rustup.

- **macOS**: an Apple Silicon Mac with the Xcode Command Line Tools. Rust's host target is the one the build
  needs.
- **Windows**: the Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 10 and 11). The setup `.exe`
  is built with NSIS, which Tauri downloads on the first build.
- **Linux**: webkit2gtk 4.1 and its build dependencies (on Debian and Ubuntu: `libwebkit2gtk-4.1-dev
  build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`). The
  AppImage tools are downloaded by Tauri. The `.deb` package's dependencies are declared by Tauri.

## Icons

The app icons in `src-tauri/icons/` are generated from `docs/brand/logo/icon-light.svg`; sizes of 32 px and
below come from `icon-light-small.svg`. After changing the logo, run `npm run icons` and commit the results.

The script also writes `app-light.png` and `app-dark.png`, which the app embeds and swaps in while it runs so its
icon follows the OS light or dark mode: the Dock icon on macOS, the window and taskbar icon on Windows and Linux. On
macOS the Settings dialogue's Dock icon choice can pin it to the light or the dark icon instead. When the choice
follows the system and no pane is working, the running app hands the Dock back to the bundle's asset catalog icon,
because macOS draws its Liquid Glass rim only on that icon, not on a PNG set at run time.
While a pane is marked for attention and tiili is in the background, a breathing koivu ring is drawn round the edge
of the run-time icon instead.

While tiili is not running, the macOS bundle icon follows the OS appearance as well. `npm run icons` writes
`src-tauri/icons/AppIcon.icon`, an Icon Composer bundle whose fill is the tile colour and whose single layer is the
icon's artwork, each with a light and a dark appearance. Apple's `actool` compiles it into `src-tauri/icons/Assets.car`,
which Tauri copies into the app and names in `CFBundleIconName`; `icon.icns` stays in the bundle as the fallback for
macOS before 11. Finder and the Dock show the dark icon when System Settings → Appearance → Icon & widget style is
Dark. The `.icon` bundle is drawn from the large icon only, so the closed app's smallest sizes don't use
`icon-light-small.svg`.

`actool` comes with Xcode 26 or later, not with the Command Line Tools. When it is installed, `npm run icons`
compiles `Assets.car` too. Otherwise, after the icon changed, push the branch, run the **app-icon** workflow
(`.github/workflows/app-icon.yml`, started by hand on a macOS 26 runner) on it, download its `Assets.car` artifact
and commit both files it holds, `src-tauri/icons/Assets.car` and `src-tauri/icons/Assets.car.source`. The second is
a SHA-256 fingerprint of `AppIcon.icon` written each time the bundle is compiled, so `Assets.car.source` must be
committed with every `Assets.car`. Builds only need the committed files, not Xcode.

`scripts/icons.test.ts` checks that every icon each platform needs is present at the right size, that
`AppIcon.icon/icon.json` matches the brand icons, that `Assets.car.source` matches the committed `AppIcon.icon` (so a
stale `Assets.car` fails the check), and, on macOS, that `Assets.car` holds the light and the dark appearance.

## Signing and notarisation

Without the variables below, Windows builds are unsigned (`certificateThumbprint` is unset) and macOS builds are
ad-hoc signed: `signingIdentity` is `"-"` in `tauri.conf.json`. Ad-hoc signing seals the whole `.app`. Without it
only the executable carries the linker's signature, and a downloaded copy (quarantined by the browser) is reported
as damaged with only "Move to Bin", and no **Open Anyway** in Privacy & Security. Real signing is switched on
through the environment variables below; `APPLE_SIGNING_IDENTITY` takes the place of `"-"`.

**Where secrets go**: in your shell environment for a local build, or in the CI provider's encrypted secrets
for a release build. Never in the repository: not in `tauri.conf.json`, not in a committed `.env` file.
`.gitignore` ignores certificate and key files (`*.p12`, `*.pfx`, `*.p8`) so they are not committed by
accident; keep them outside the checkout anyway.

### macOS: signing and notarisation

Needs an Apple Developer account and a "Developer ID Application" certificate.

| Variable | What it holds |
| --- | --- |
| `APPLE_CERTIFICATE` | The certificate exported as `.p12`, base64-encoded (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | The password the `.p12` was exported with |
| `APPLE_SIGNING_IDENTITY` | The identity name, e.g. `Developer ID Application: Name (TEAMID)` |

`APPLE_CERTIFICATE` and its password are only needed where the certificate is not already in the keychain
(such as CI). Notarisation needs one of two sets of credentials:

- Apple ID: `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password, not the account password) and
  `APPLE_TEAM_ID`.
- App Store Connect API key: `APPLE_API_KEY` (the key ID), `APPLE_API_ISSUER` (the issuer ID) and
  `APPLE_API_KEY_PATH` (the path to the `.p8` private key file).

With these set, `npm run bundle` signs and notarises the `.dmg`. After Tauri's build, `npm run bundle` converts the
`.dmg` to lzma (ULMO), which drops its signature, so it signs the `.dmg` again with `APPLE_SIGNING_IDENTITY`. With
`APPLE_CERTIFICATE` set, it imports the certificate into a temporary keychain for that, because Tauri deletes its own
keychain when its build ends.

### Windows: code signing

Needs a code signing certificate. Set it through a `TAURI_CONFIG` override, which Tauri merges into
`tauri.conf.json` at build time, so nothing is committed:

- A certificate installed in the Windows certificate store, by thumbprint:

  ```powershell
  $env:TAURI_CONFIG = '{"bundle":{"windows":{"certificateThumbprint":"<THUMBPRINT>","digestAlgorithm":"sha256","timestampUrl":"http://timestamp.digicert.com"}}}'
  npm run bundle
  ```

- Or a custom signing command (for example a cloud HSM or `relic`), where `%1` is the file to sign:

  ```powershell
  $env:TAURI_CONFIG = '{"bundle":{"windows":{"signCommand":"<tool> sign %1"}}}'
  ```

In CI, import the `.pfx` from a base64 secret into the certificate store first and pass its password from a
secret.

### Linux

No signing. The `.AppImage` and `.deb` are built unsigned.

## Platform differences

- **macOS**: the `.dmg` holds an Apple Silicon binary; `lipo -archs` on it shows `arm64`. Without
  notarisation, Gatekeeper warns on first launch (open with right-click → Open).
- **Windows**: the setup `.exe` (`tiili_<version>_x64-setup.exe`) is built with NSIS, downloaded by Tauri on
  the first build. Unsigned installers trigger a
  SmartScreen warning.
- **Linux**: needs webkit2gtk and the AppImage tools on the build host. glibc is linked dynamically, so the
  installers run on the build host's distribution and newer. Releases build on Ubuntu 24.04 (glibc 2.39), whose
  WebKitGTK the AppImage bundles: 2.52 there, where Ubuntu 22.04 only has 2.50, whose dead-key input on Wayland
  needed a workaround (#284). Ubuntu 22.04 and Debian 12 are no longer supported.

## New Window from the Dock or taskbar

Each platform offers New Window from tiili's app icon. It opens a window on the current desktop or Space, focuses
it, and starts its first pane in the home folder.

- **macOS**: right-click (or long-press) the Dock icon and choose **New Window**. tiili adds this Dock menu at
  start (`src-tauri/src/dock_menu.rs`). A plain click on the Dock icon keeps macOS's own behaviour.
- **Windows**: right-click the taskbar icon and choose **New Window** under **Tasks**. tiili writes this jump list
  at every start (`src-tauri/src/jump_list.rs`); the task runs `tiili.exe --new-window`.
- **Linux**: right-click tiili in the launcher or dash and choose **New Window**. The `.deb` and the AppImage
  install a desktop entry built from `src-tauri/linux/tiili.desktop`, whose `new-window` action runs
  `tiili --new-window`.

Only one tiili runs at a time. Starting it again while it runs hands the command line to the running tiili and
exits without restoring the session a second time: `--new-window` opens a new window, and anything else brings the
last focused window to the front. A development run (`npm run tauri dev`) is left out of this hand-off: it
starts its own tiili even while the installed one runs, though both use the identifier `app.tiili`.

Middle-click opens no new window anywhere. The macOS Dock passes no middle click to apps, and on Windows and Linux
a middle-click starts tiili again, which brings the last focused window to the front.

## Test builds for a pull request

To let someone on Windows test a pull request before it is released, add the `windows-build` label to it. The
**pr-build** workflow (`.github/workflows/pr-build.yml`) then builds an unsigned NSIS installer of the pull request,
uploads it as an Actions artifact kept for 14 days and links it in a comment on the pull request. It takes the label
off when it ends, so adding the label again builds the newest commit. Downloading the artifact needs a GitHub login.

The build has no updater bundle. It gets a dev version past the last release, as `npm run install-app` does (see
[Installing on this Mac](#installing-on-this-mac)), so the in-app updater does not offer that release again over it,
but does offer the next one. It installs over the installed tiili.

## Releasing

One command cuts a release from a clean checkout:

```sh
npm run release patch   # or minor, major
```

It takes a kind (`patch`, `minor` or `major`) or an `x.y.z` version. It tags origin/main's commit `vX.Y.Z` (the
highest tag on GitHub bumped by the kind) and pushes only the tag; nothing is committed and the checkout, its branch
and any uncommitted changes are left alone. The release workflow stamps that version into `src-tauri/Cargo.toml` and
`src-tauri/Cargo.lock` before it builds (`scripts/stamp-version.mjs`). The command follows the build with a live
view and publishes the release once every job has passed. Running it again after a stop or a failure carries on
where it left off.

### Release notes

Before it tags, on a terminal with the [`claude`](https://claude.com/claude-code) CLI signed in, Claude writes the
notes' "What's new" from the full descriptions of the pull requests in the release (the ones each promotion since
the last tag carries). It orders them from the biggest change for users to the least, words them for users
(no codenames or in-jokes) and leaves out what users never see. The command shows them and asks:

- **Enter** or **y** uses them, **e** opens them in `$VISUAL` / `$EDITOR` first, **n** keeps the workflow's notes.
- The chosen notes go on the draft as soon as the workflow creates it, so `latest.json`, and with it the in-app
  update dialog and What's new panel, carries the same text. Before publishing, the command checks both and sets
  them again if they differ.
- The collapsed list of every change and the Full changelog link are built by `scripts/release-notes.mjs`, as in
  the workflow's notes.

Off a terminal, without `claude`, with `TIILI_RELEASE_NOTES=auto`, or when Claude fails, the release keeps the
workflow's notes: the update notes written in each promotion, plus the same list and link.

### What CI does

The tag starts `.github/workflows/release.yml`:

1. It fails unless the tag is a `vX.Y.Z` version.
2. It creates a draft GitHub Release for the tag with notes from the promotions since the previous tag
   (`scripts/release-notes.mjs`), or reuses the draft if it exists.
3. It builds on `macos-latest`, `windows-latest` and `ubuntu-24.04` with `npm ci` and `npm run bundle`, and
   uploads the `.dmg`, the setup `.exe`, the `.AppImage` and the `.deb` to the draft.

Signing stays off until its secrets exist. The workflow copies each macOS signing secret (`APPLE_CERTIFICATE`,
`APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`) into the
build's environment only when it is set, because Tauri may treat an empty variable as set and try to sign.
Adding the secrets in the repository settings turns signing on with no edit to the workflow. For Windows signing,
add a step before `npm run bundle` that imports the certificate and sets `TAURI_CONFIG` as shown above.

### Updater bundles and `latest.json`

Installed tiili checks `https://github.com/redfellow/tiili/releases/latest/download/latest.json` once a day at
startup (Settings → General → Updates turns it off). That is one anonymous request to GitHub; nothing else is
sent. The updater only installs bundles signed with the key whose public half is `plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`.

- Add the private key and its password as the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (made with `npx tauri signer generate`).
- With them, each build job also makes and uploads the signed updater bundle and its `.sig`: the `.app.tar.gz` on
  macOS, the setup `.exe` on Windows and the `.AppImage` on Linux. A `manifest` job then runs
  `scripts/updater-manifest.mjs` on the `.sig` files and the release notes and uploads `latest.json` to the draft.
- Without them, the installers are still built and uploaded, without updater bundles; the `manifest` job skips
  `latest.json` with a warning, so installed apps don't see that release. `npm run bundle` on your own machine
  works the same way: without `TAURI_SIGNING_PRIVATE_KEY` it leaves the updater bundles out.
- A `.deb` install can't replace itself, so when it finds a new version it shows the release notes with a link to
  the release page instead of installing.

### Publishing

`npm run release` publishes the draft as GitHub's latest release once every job has passed. Installed apps see a
release only then. A workflow run started some other way leaves the draft for you to check and publish on GitHub:
it should hold the `.dmg`, the `-setup.exe`, the `.AppImage` and the `.deb` (and, with the updater secrets set, the
updater bundles, their `.sig` files and `latest.json`).
