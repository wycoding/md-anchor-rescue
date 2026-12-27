export interface Address {
    file: string;
    id: string;
    line: number;
    title: string;
    kind: 'heading' | 'alias';
}
export interface Section {
    at: Address;
    level: number;
    parent?: Section;
    children: Section[];
    body: string;
    hrefs: string[];
    topLevel: boolean;
}
export interface Link {
    href: string;
    line: number;
}
export interface Page {
    file: string;
    raw: string;
    ids: Map<string, Address[]>;
    sections: Section[];
    links: Link[];
}
export declare function parsePage(file: string, raw: string): Page;
