// Ids within one feed file must be unique (fusion phase 4 review): each becomes a Cesium entity id, and Cesium throws on
// a second entity with the same id, which would leave a family's layer half built.

export const uniqueIds = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

export const hasUniqueIds = (records: readonly { id: string }[]): boolean => uniqueIds(records.map((r) => r.id));
