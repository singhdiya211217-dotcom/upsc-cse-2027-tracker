# Install, update and uninstall

## Requirements

- Windows 10 or 11, 64-bit
- About 400 MB of free disk space for the app, plus room for your data and backups
- Microsoft Edge WebView2 Runtime. It is already part of Windows 11 and up-to-date Windows 10. If it is missing, the installer offers to install it, which needs internet once.

Nothing else is needed: the app brings its own Node.js runtime and its own PostgreSQL database (D-119). No account, no sign-in, no internet.

## Install

1. Run `UPSC CSE 2027 Tracker_1.0.0_x64-setup.exe`.
2. Windows SmartScreen may say *"Windows protected your PC"* because the installer is not code-signed (a paid certificate is needed for that). Click **More info → Run anyway**. Do this only for the installer you built or received yourself.
3. The installer is per-user. It installs into `%LOCALAPPDATA%\UPSC CSE 2027 Tracker`, needs no administrator rights (D-120), and adds a Start-menu entry and a desktop shortcut.
4. Open the app. The **first start takes about 30 seconds** while it creates your local database. Later starts take a few seconds.

## Where things are

| What | Where | Removed by uninstall? |
|---|---|---|
| Program | `%LOCALAPPDATA%\UPSC CSE 2027 Tracker` | Yes |
| Your data (database) | `%APPDATA%\UPSC-CSE-2027\pgdata` | **No** |
| Syllabus PDFs you attached | `%APPDATA%\UPSC-CSE-2027\sources` | **No** |
| Logs | `%APPDATA%\UPSC-CSE-2027\logs` | **No** |
| Backups | `Documents\UPSC-Backups` (changeable in Settings) | **No** |
| Window cache (WebView) | `%LOCALAPPDATA%\local.upsc.tracker2027` | Only if you tick the box |

The exact folders are shown in **Settings → Data & about**.

## Update to a new version

Run the new installer. You don't need to uninstall first (D-122).

- Your data stays where it is.
- On the first start, the app takes a backup ("Before update") before changing the database structure, then updates it. If an update fails, the database is left as it was and the backup is there.
- The app never checks for updates online.

## Uninstall

**Windows Settings → Apps → Installed apps → UPSC CSE 2027 Tracker → Uninstall.**

The uninstaller removes the program only. Your database, attachments, logs and backups are **kept** (D-121), so reinstalling later picks up where you left off.

The uninstaller's *"Delete the application data"* checkbox only clears the window cache folder. Your study data lives elsewhere and is not touched.

To remove your data completely, delete it yourself after uninstalling. Make a final backup or export first if you might want it:

- `%APPDATA%\UPSC-CSE-2027`
- `Documents\UPSC-Backups`

## Move to a new computer

1. In the old app: **Settings → Backup & restore → Back up now**, then copy the newest `.upscbak.json.gz` file to the new PC.
2. Install the app on the new PC and open it once.
3. **Settings → Backup & restore → Restore from file**, then choose the copied backup.

## If the app does not start

- The start-up screen shows the reason, and nothing has been changed.
- Close the app fully (check the system tray and Task Manager for `upsc-tracker.exe` or `node.exe` from the app folder) and open it again. A database left locked by a crash or power cut is recovered automatically.
- Logs are in `%APPDATA%\UPSC-CSE-2027\logs\server.log`. They contain only technical events, never your notes or answers.
- If program files are missing (for example removed by antivirus), run the installer again. Your data is kept.
