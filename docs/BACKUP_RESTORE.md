# Backup and restore

## What a backup is

A backup file (`upsc-YYYYMMDD-HHMMSS-<reason>.upscbak.json.gz`) is a complete copy of your data. It contains every table's records as JSON, the list of schema versions it was written under, row counts and a SHA-256 checksum, all gzip-compressed.

- A backup is a **consistent snapshot**: every table is read at the same moment, even while you keep using the app.
- It is written to a temporary name first and then renamed, so a crash can never leave a half-written backup.
- It is **not encrypted**. Anyone who can open the file can read your records, including DAF entries marked private. Keep the backup folder private, and be careful about cloud-synced folders you share.
- The syllabus PDFs you attached are not inside backups. They stay in `%APPDATA%\UPSC-CSE-2027\sources` and can be attached again.

## When backups are made

| Kind | When | Pruned automatically? |
|---|---|---|
| Automatic (daily) | The first time the window opens each day | Yes, the newest 14 are kept (change in Settings → Backup & restore) |
| Manual | **Back up now** | Never |
| Before update | Before a new app version changes the database structure | Never |
| Before restore | Just before a restore replaces your data | Never |
| Before syllabus import | Before an import is finalised | Never |

The default folder is `Documents\UPSC-Backups`. You can change it in **Settings → Backup & restore**. A second copy on a USB drive or another disk now and then is a good idea.

## Check a backup

**Settings → Backup & restore → Verify**, next to any backup. It reads the file back, recomputes the checksum and compares the row counts. **Settings → Data & about → Check my data** also verifies the newest backup and warns if none is newer than 7 days.

## Restore

1. **Settings → Backup & restore**. Pick a backup from the list (**Restore…**), use **Restore from another file…**, or type a full path.
2. The app shows what the backup contains: when it was made, why, the app version and the record counts. Nothing has changed yet.
3. Click **Replace my data with this backup**. Then:
   - a **safety backup** of your current data is taken first;
   - the restore runs as one database transaction: the schema is rebuilt, the records are loaded, and any newer schema versions are applied on top;
   - if anything fails, the transaction is rolled back and your data is exactly as it was.
4. When it finishes, the app shows how many records were restored and the name of the safety backup. To undo, restore that safety backup.

The app refuses:

- files that aren't UPSC Tracker backups
- damaged files (checksum mismatch)
- backups made by a newer version of the app than the one installed. Update the app first.

Backups from older versions can always be restored. The missing schema changes are applied automatically.

## Exports are not backups

Exports (CSV, Excel, PDF) are for reading, sharing and analysis; they can't be restored. The **Everything** export includes a real backup file alongside the CSVs.
