# Canvas checkpoint

Implemented numeric layer/region transforms, compact selection/lock/reorder controls,
added-layer removal, library drag source, native artwork translation and rotation handle.
Pointer preview edits a clone; pointerup commits once; Escape and pointercancel restore.
Absolute locked indices survive insert/reorder/removal; impossible removal is rejected.
Intrinsic background is excluded from movable rows. Persisted stack remains bottom-first.

Focused verification: `node --test tests/design-layer-stack.test.mjs` passes three tests.
Browser acceptance is pending root review, including real pointer/touch behavior and Save/reload.
The Library source is a cloned card preview to avoid conflict between HTML drag and native
card pointer translation. Unsaved components refuse drag with concise feedback.
No game content was hand-edited.
