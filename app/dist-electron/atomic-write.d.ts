export declare function fsyncEnabled(): boolean;
export declare function atomicWriteWithFsync(destPath: string, data: string | Uint8Array, encoding?: BufferEncoding): Promise<void>;
