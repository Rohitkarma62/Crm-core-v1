// Resolve a foreign key from a backup to the ID assigned in the current database.
// If the referenced row was not imported, preserve the legacy ID fallback.
export const resolveBackupReference = (idMap, sourceId, fallback = sourceId) => {
  if (sourceId === null || sourceId === undefined) return fallback;
  return idMap.has(sourceId) ? idMap.get(sourceId) : fallback;
};
