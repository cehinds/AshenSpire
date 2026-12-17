// Debug-only records laid over a fight's game profile. Score Studio's Playtest puts a card it just
// edited here, keyed by the fight's registries, so the profile itself (which is hashed, saved and
// restored) is never touched. Nothing is serialized; a normal game never writes to it.
const overlays = new WeakMap();

/** Lays `record` over the profile's `section` (cards, say) for the fight using these registries. */
export function SetDebugRecord(registries, section, record) {
  if (!overlays.has(registries)) overlays.set(registries, new Map());
  const sections = overlays.get(registries);
  if (!sections.has(section)) sections.set(section, new Map());
  sections.get(section).set(record.id, record);
  return record;
}

/** The record laid over `id`, or null; `subject` is a fight, a run or registries. */
export function DebugRecordOf(subject, section, id) {
  const registries = subject?.registries ?? subject;
  if (!registries || typeof registries !== 'object') return null;
  return overlays.get(registries)?.get(section)?.get(id) ?? null;
}
