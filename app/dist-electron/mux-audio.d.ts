export interface AudioTrack {
    path: string;
    offsetSec: number;
    volume?: number;
    loop?: boolean;
}
export interface MuxAudioRequest {
    videoPath: string;
    outputPath: string;
    audioTracks: AudioTrack[];
}
export interface AudioFilterFragment {
    chain: string;
    label: string;
}
export declare function validateMuxRequest(req: MuxAudioRequest): void;
export declare function buildAudioFilterFragment(track: AudioTrack, inputIdx: number, tag: string): AudioFilterFragment;
export declare function buildMuxAudioArgs(req: MuxAudioRequest): string[];
export declare function assertMuxPathsConfined(req: MuxAudioRequest, guard: (candidate: string) => boolean | Promise<boolean>): Promise<void>;
