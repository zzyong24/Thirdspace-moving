export type JsonRecord = Record<string, unknown>;
export declare function prepareSettingsForRead(data: unknown, decryptLegacyToken?: (value: unknown) => unknown): JsonRecord;
export declare function prepareSettingsForWrite(data: unknown): JsonRecord;
