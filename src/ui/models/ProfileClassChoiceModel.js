// Progressive game profiles show every available class and the next class in
// their authored unlock path. Later locked classes stay out of the chooser.
export function profileClassChoiceIds(classIds, rules, isAvailable, disabledIds = []) {
  const disabled = new Set([
    ...(Array.isArray(rules?.disabled) ? rules.disabled : []),
    ...(Array.isArray(disabledIds) ? disabledIds : []),
  ]);
  const allIds = [...classIds].filter(id => !disabled.has(id));
  if (!rules || !Array.isArray(rules.initial) || !Array.isArray(rules.sequence)) return allIds;

  const activeSequence = rules.sequence.filter(id => !disabled.has(id));
  const firstLocked = activeSequence.findIndex(id => !isAvailable(id));
  const visibleSequence = firstLocked < 0
    ? activeSequence
    : activeSequence.slice(0, firstLocked + 1);
  const known = new Set(allIds);
  const seen = new Set();
  return [...rules.initial, ...visibleSequence].filter(id => {
    if (!known.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
