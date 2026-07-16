export function prepareSettingsForRead(data, decryptLegacyToken) {
    if (!data || typeof data !== 'object' || Array.isArray(data))
        return {};
    const out = { ...data };
    const license = out.license;
    if (decryptLegacyToken && license && typeof license === 'object' && !Array.isArray(license)) {
        const migrated = { ...license };
        if ('creditToken' in migrated)
            migrated.creditToken = decryptLegacyToken(migrated.creditToken);
        if ('code' in migrated)
            migrated.code = decryptLegacyToken(migrated.code);
        out.license = migrated;
    }
    delete out.__safeStorageAvailable;
    return out;
}
export function prepareSettingsForWrite(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data))
        return {};
    const out = { ...data };
    delete out.__safeStorageAvailable;
    return out;
}
//# sourceMappingURL=settings-store.js.map