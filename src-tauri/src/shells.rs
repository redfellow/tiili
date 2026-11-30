//! The shells a pane can start: the ones installed on this machine, offered in Settings, and the shell a pane runs
//! for the choice saved there. Free of Tauri types; [`parse_etc_shells`] and [`resolve`] are testable without a
//! shell.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use portable_pty::CommandBuilder;
use serde::Serialize;

/// What the Settings dialogue's Shell menu lists: the system default shell's program name and the installed shells'
/// paths.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InstalledShells {
    pub default: String,
    pub shells: Vec<String>,
}

/// The absolute paths `/etc/shells` lists, in file order, without comments, blank lines or repeats.
pub fn parse_etc_shells(text: &str) -> Vec<String> {
    parse_with(text, |path| path.to_string())
}

/// Like [`parse_etc_shells`], a path counting as a repeat when `key` gives it the same key as an earlier one.
fn parse_with(text: &str, key: impl Fn(&str) -> String) -> Vec<String> {
    let mut seen = HashSet::new();
    text.lines()
        .map(|line| line.split('#').next().unwrap_or_default().trim())
        .filter(|path| path.starts_with('/'))
        .filter(|path| seen.insert(key(path)))
        .map(str::to_string)
        .collect()
}

/// The same shell under another folder name, such as `/bin/bash` and `/usr/bin/bash` where `/bin` links to
/// `/usr/bin`: the path with its folder canonicalised.
fn same_shell_key(path: &str) -> String {
    let path = Path::new(path);
    match (
        path.parent().and_then(|dir| dir.canonicalize().ok()),
        path.file_name(),
    ) {
        (Some(dir), Some(name)) => dir.join(name).to_string_lossy().into_owned(),
        _ => path.to_string_lossy().into_owned(),
    }
}

/// The shells installed on this machine. On macOS and Linux, those `/etc/shells` lists whose files exist, the same
/// shell under a linked folder listed once; on Windows, Windows PowerShell, PowerShell 7 when `pwsh.exe` is on `PATH`,
/// and Command Prompt (`%COMSPEC%`).
pub fn installed() -> Vec<String> {
    if cfg!(windows) {
        return installed_windows();
    }
    let text = std::fs::read_to_string("/etc/shells").unwrap_or_default();
    parse_with(&text, same_shell_key)
        .into_iter()
        .filter(|path| Path::new(path).is_file())
        .collect()
}

fn installed_windows() -> Vec<String> {
    let var = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty());
    let powershell = var("SystemRoot").map(|root| {
        PathBuf::from(root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe")
    });
    let pwsh = var("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join("pwsh.exe"))
            .find(|exe| exe.is_file())
    });
    let comspec = var("COMSPEC").map(PathBuf::from);
    let mut shells: Vec<String> = Vec::new();
    for shell in [powershell, pwsh, comspec].into_iter().flatten() {
        let shell = shell.to_string_lossy().into_owned();
        if Path::new(&shell).is_file() && !shells.contains(&shell) {
            shells.push(shell);
        }
    }
    shells
}

/// Why a shell path typed in Settings cannot start a pane, for the message under its field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ShellProblem {
    /// macOS and Linux: not a full path (one starting with `/` or `~/`).
    NotAbsolute,
    /// Nothing is there: on Windows, neither at that path (with or without `.exe`) nor, for a bare name, on `PATH`.
    Missing,
    /// The path names a folder.
    Folder,
    /// A file this user may not run.
    NotExecutable,
}

/// Whether `path` is a file this user may run.
fn is_executable(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStrExt;
        let Ok(c_path) = std::ffi::CString::new(path.as_os_str().as_bytes()) else {
            return false;
        };
        // SAFETY: access only reads the NUL-terminated path it is given.
        path.is_file() && unsafe { libc::access(c_path.as_ptr(), libc::X_OK) } == 0
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

/// The shell program a path typed in Settings names, or why it cannot start a pane. The path is trimmed first. On
/// macOS and Linux it must be a full path (`~/` counts, from the home folder) to a file this user may run. On Windows,
/// quotes round it (as Explorer's Copy as path adds) are dropped, `.exe` is tried after a name without an extension,
/// and a bare name such as `pwsh` is looked up on `PATH`.
pub fn check(chosen: &str) -> Result<PathBuf, ShellProblem> {
    let chosen = chosen.trim();
    if cfg!(windows) {
        check_windows(chosen, std::env::var_os("PATH").as_deref())
    } else {
        check_unix(chosen, std::env::var_os("HOME").as_deref().map(Path::new))
    }
}

fn check_unix(chosen: &str, home: Option<&Path>) -> Result<PathBuf, ShellProblem> {
    let path = match (chosen.strip_prefix("~/"), home) {
        (Some(rest), Some(home)) => home.join(rest),
        _ => PathBuf::from(chosen),
    };
    if !path.is_absolute() {
        return Err(ShellProblem::NotAbsolute);
    }
    if path.is_dir() {
        return Err(ShellProblem::Folder);
    }
    if !path.exists() {
        return Err(ShellProblem::Missing);
    }
    if !is_executable(&path) {
        return Err(ShellProblem::NotExecutable);
    }
    Ok(path)
}

/// Like [`check`] on Windows, with `path_var` as `PATH`: written for any platform, so it can be tested anywhere.
fn check_windows(
    chosen: &str,
    path_var: Option<&std::ffi::OsStr>,
) -> Result<PathBuf, ShellProblem> {
    let chosen = chosen
        .strip_prefix('"')
        .and_then(|c| c.strip_suffix('"'))
        .unwrap_or(chosen)
        .trim();
    let name = chosen.rsplit(['\\', '/']).next().unwrap_or_default();
    let with_exe = |path: PathBuf| {
        let exe = (!name.contains('.')).then(|| {
            let mut exe = path.clone().into_os_string();
            exe.push(".exe");
            PathBuf::from(exe)
        });
        std::iter::once(path).chain(exe)
    };
    let bare = !chosen.contains(['\\', '/', ':']);
    let candidates: Vec<PathBuf> = if bare {
        path_var
            .map(|var| {
                std::env::split_paths(var)
                    .flat_map(|dir| with_exe(dir.join(name)))
                    .collect()
            })
            .unwrap_or_default()
    } else {
        with_exe(PathBuf::from(chosen)).collect()
    };
    if let Some(found) = candidates.iter().find(|path| path.is_file()) {
        return Ok(found.clone());
    }
    if !bare && Path::new(chosen).is_dir() {
        return Err(ShellProblem::Folder);
    }
    Err(ShellProblem::Missing)
}

/// The shell to start for the choice saved in Settings: the program [`check`] finds for it, else `None`, the system
/// default (an empty or absent choice included).
pub fn resolve(chosen: Option<&str>) -> Option<PathBuf> {
    let chosen = chosen.map(str::trim).filter(|c| !c.is_empty())?;
    check(chosen).ok()
}

/// The path of the system default shell: `$SHELL` when it can be run, else the user's login shell (`/bin/sh` when
/// there is none) on macOS and Linux; `%COMSPEC%` on Windows.
pub fn system_default() -> String {
    CommandBuilder::new_default_prog().get_shell()
}

/// The path of the shell a pane starts for `chosen` (see [`resolve`]).
pub fn shell_path(chosen: Option<&str>) -> String {
    resolve(chosen)
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_else(system_default)
}

/// What the Shell menu offers: the system default's program name and [`installed`].
pub fn installed_shells() -> InstalledShells {
    InstalledShells {
        default: crate::command::program_name(&system_default()),
        shells: installed(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn etc_shells_parsed_in_order_without_comments_blanks_or_repeats() {
        let merged_usr = |path: &str| match path.strip_prefix("/bin/") {
            Some(name) => format!("/usr/bin/{name}"),
            None => path.to_string(),
        };
        let same = |path: &str| path.to_string();
        type Key = fn(&str) -> String;
        let cases: [(&str, Key, &[&str]); 6] = [
            ("", same, &[]),
            (
                "# /etc/shells: valid login shells\n\n/bin/sh\n/bin/bash\n/usr/bin/zsh\n/usr/bin/fish\n",
                same,
                &["/bin/sh", "/bin/bash", "/usr/bin/zsh", "/usr/bin/fish"],
            ),
            (
                "  /bin/zsh  \n/bin/zsh\n/bin/bash # bash\nbash\n\t\n",
                same,
                &["/bin/zsh", "/bin/bash"],
            ),
            ("/bin/bash\r\n/bin/dash\r\n", same, &["/bin/bash", "/bin/dash"]),
            // The same shell through a linked folder is listed once, at its first place.
            (
                "/bin/sh\n/bin/bash\n/usr/bin/sh\n/usr/bin/bash\n/usr/bin/zsh\n",
                merged_usr,
                &["/bin/sh", "/bin/bash", "/usr/bin/zsh"],
            ),
            (
                "/usr/bin/fish\n/bin/fish\n",
                merged_usr,
                &["/usr/bin/fish"],
            ),
        ];
        for (text, key, expected) in cases {
            assert_eq!(parse_with(text, key), expected, "{text:?}");
        }
        assert_eq!(
            parse_etc_shells("/bin/bash\n/usr/bin/bash\n/bin/bash\n"),
            ["/bin/bash", "/usr/bin/bash"]
        );
    }

    #[test]
    fn chosen_shell_resolves_only_when_it_can_run() {
        let dir = std::env::temp_dir().join(format!("tiili-shells-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp folder");
        let runnable = dir.join("tiili-sh");
        std::fs::write(&runnable, "#!/bin/sh\n").expect("shell written");
        let plain = dir.join("not-a-program");
        std::fs::write(&plain, "text\n").expect("file written");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&runnable, std::fs::Permissions::from_mode(0o755))
                .expect("shell runs");
            std::fs::set_permissions(&plain, std::fs::Permissions::from_mode(0o644))
                .expect("file does not run");
        }
        let runnable_text = runnable.to_string_lossy().into_owned();
        let padded = format!("  {runnable_text} ");
        let missing = dir.join("missing").to_string_lossy().into_owned();
        let folder = dir.to_string_lossy().into_owned();
        let plain_text = plain.to_string_lossy().into_owned();
        let mut cases: Vec<(Option<&str>, Option<PathBuf>)> = vec![
            (Some(&runnable_text), Some(runnable.clone())),
            (Some(&padded), Some(runnable.clone())),
            (Some(&missing), None),
            (Some(&folder), None),
            (Some(""), None),
            (Some("   "), None),
            (None, None),
        ];
        if cfg!(unix) {
            cases.push((Some(&plain_text), None));
        }
        for (chosen, expected) in cases {
            assert_eq!(resolve(chosen), expected, "{chosen:?}");
        }
        assert_eq!(check(&missing), Err(ShellProblem::Missing));
        assert_eq!(check(&folder), Err(ShellProblem::Folder));
        if cfg!(unix) {
            assert_eq!(check(&plain_text), Err(ShellProblem::NotExecutable));
            assert_eq!(check("bin/fish"), Err(ShellProblem::NotAbsolute));
            assert_eq!(check("fish"), Err(ShellProblem::NotAbsolute));
        }
        assert_eq!(shell_path(Some(&missing)), system_default());
        assert_eq!(shell_path(Some(&runnable_text)), runnable_text);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn home_relative_path_resolves_from_the_home_folder() {
        let home = std::env::temp_dir().join(format!("tiili-shells-home-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(home.join("bin")).expect("home folder");
        let fish = home.join("bin").join("fish");
        std::fs::write(&fish, "#!/bin/sh\n").expect("shell written");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&fish, std::fs::Permissions::from_mode(0o755))
                .expect("shell runs");
        }
        if cfg!(unix) {
            assert_eq!(check_unix("~/bin/fish", Some(&home)), Ok(fish.clone()));
            assert_eq!(
                check_unix("~/bin/nu", Some(&home)),
                Err(ShellProblem::Missing)
            );
            assert_eq!(
                check_unix("~/bin/fish", None),
                Err(ShellProblem::NotAbsolute)
            );
        }
        let _ = std::fs::remove_dir_all(&home);
    }

    #[test]
    fn windows_shell_found_with_exe_and_on_path() {
        let dir = std::env::temp_dir().join(format!("tiili-shells-win-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("ps")).expect("temp folder");
        let pwsh = dir.join("ps").join("pwsh.exe");
        std::fs::write(&pwsh, "").expect("program written");
        let empty = dir.join("empty");
        std::fs::create_dir_all(&empty).expect("empty folder");
        let path_var = std::env::join_paths([empty.clone(), dir.join("ps")]).expect("PATH");
        let path_var = Some(path_var.as_os_str());
        let full = pwsh.to_string_lossy().into_owned();
        let without_exe = dir.join("ps").join("pwsh").to_string_lossy().into_owned();
        let quoted = format!("\"{full}\"");
        let folder = dir.join("ps").to_string_lossy().into_owned();
        let missing = dir.join("ps").join("nu.exe").to_string_lossy().into_owned();
        let cases: [(&str, Result<PathBuf, ShellProblem>); 8] = [
            (&full, Ok(pwsh.clone())),
            (&without_exe, Ok(pwsh.clone())),
            (&quoted, Ok(pwsh.clone())),
            ("pwsh", Ok(pwsh.clone())),
            ("pwsh.exe", Ok(pwsh.clone())),
            ("nu", Err(ShellProblem::Missing)),
            (&folder, Err(ShellProblem::Folder)),
            (&missing, Err(ShellProblem::Missing)),
        ];
        for (chosen, expected) in cases {
            assert_eq!(check_windows(chosen, path_var), expected, "{chosen:?}");
        }
        assert_eq!(check_windows("pwsh", None), Err(ShellProblem::Missing));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
