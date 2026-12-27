import { type Page } from './markdown.js';
import type { Change } from './match.js';
import type { Snapshot } from './snapshot.js';
export declare function safePath(file: string): boolean;
export declare function preview(head: Snapshot, changes: Change[]): string;
export declare function filePatch(page: Page, text: string): string;
