import { type Page } from './markdown.js';
export interface Snapshot {
    revision?: string;
    files: Set<string>;
    dirs: Set<string>;
    pages: Map<string, Page>;
}
export declare function local(root: string): Snapshot;
export declare function history(root: string, rev: string): Snapshot;
