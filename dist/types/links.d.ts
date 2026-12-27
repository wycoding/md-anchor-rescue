import type { Snapshot } from './snapshot.js';
export declare function resolveLink(file: string, href: string): {
    error: "outside-root";
    target?: undefined;
    id?: undefined;
} | {
    target: string;
    id: string;
    error?: undefined;
} | {
    error: "invalid-url";
    target?: undefined;
    id?: undefined;
} | undefined;
export interface Problem {
    file: string;
    line: number;
    href: string;
    issue: 'outside-root' | 'invalid-url' | 'broken-file' | 'broken-anchor' | 'duplicate-anchor';
}
export declare function check(s: Snapshot): Problem[];
