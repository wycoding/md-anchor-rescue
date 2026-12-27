import type { Address } from './markdown.js';
import type { Snapshot } from './snapshot.js';
export interface Candidate {
    target: Address;
    score: number;
    reasons: string[];
}
export interface Change {
    issue: 'missing' | 'deleted-file' | 'suspicious' | 'collision';
    old: Address;
    confidence: 'high' | 'review' | 'unmatched';
    candidates: Candidate[];
    notes: string[];
    patchable: boolean;
}
export declare function compare(base: Snapshot, head: Snapshot): Change[];
