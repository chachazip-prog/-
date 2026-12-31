let t: any = {};
export function replaceTables(n: any) { t = n; }
export function getDataTables() { return t; }
export function getTable(n: string) { return t[n]; }
export function listTables() { return Object.keys(t); }
