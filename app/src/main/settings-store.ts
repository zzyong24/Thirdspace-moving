export type JsonRecord = Record<string, unknown>;

export function prepareSettingsForRead(
  data: unknown,
  decryptLegacyToken?: (value: unknown) => unknown,
): JsonRecord {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: JsonRecord = { ...(data as JsonRecord) };
  const license = out.license;
  if (decryptLegacyToken && license && typeof license === 'object' && !Array.isArray(license)) {
    const migrated = { ...(license as JsonRecord) };
    if ('creditToken' in migrated) migrated.creditToken = decryptLegacyToken(migrated.creditToken);
    if ('code' in migrated) migrated.code = decryptLegacyToken(migrated.code);
    out.license = migrated;
  }
  delete out.__safeStorageAvailable;
  return out;
}

export function prepareSettingsForWrite(data: unknown): JsonRecord {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: JsonRecord = { ...(data as JsonRecord) };
  delete out.__safeStorageAvailable;
  return out;
}
