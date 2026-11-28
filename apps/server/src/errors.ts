/**
 * Phase 11 error handling: turn operating-system and validation failures into
 * messages a person can act on. Nothing here logs or returns user content.
 */

const FS_MESSAGES: Record<string, string> = {
  EACCES: 'Windows refused access to that folder or file. Choose a folder you can write to (for example Documents) or close any program using the file.',
  EPERM: 'Windows refused access to that folder or file. Choose a folder you can write to (for example Documents) or close any program using the file.',
  EBUSY: 'That file is open in another program (for example Excel). Close it and try again.',
  ENOSPC: 'The disk is full. Free some space and try again — nothing was changed.',
  EROFS: 'That drive is read-only. Choose another folder.',
  ENOENT: 'That folder or file no longer exists. Check the path (an unplugged USB drive?) and try again.',
  ENAMETOOLONG: 'That path is too long for Windows. Choose a shorter folder path.',
  ENOTDIR: 'Part of that path is a file, not a folder.',
};

/** Friendly text for a Node file-system error, or null when the error is something else. */
export function friendlyFsError(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code in FS_MESSAGES ? FS_MESSAGES[code]! : null;
}

interface Issue { path?: PropertyKey[]; message?: string }

/** Readable text for a zod error ("dates.from: Invalid date"), or null. */
export function friendlyValidation(err: unknown): string | null {
  const issues = (err as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const parts = (issues as Issue[]).slice(0, 3).map((i) => {
    const where = (i.path ?? []).map(String).join('.');
    return where ? `${where}: ${i.message ?? 'invalid'}` : (i.message ?? 'invalid value');
  });
  return `Please check the form — ${parts.join('; ')}${issues.length > 3 ? ` (and ${issues.length - 3} more)` : ''}.`;
}
