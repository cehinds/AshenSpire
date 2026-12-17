// The class row field that names a class's passive class card (engine/kernel/classCard.json),
// and the registry its id refers to.
import classCard from '../../engine/kernel/classCard.json' with { type: 'json' };

export const ClassCardField = classCard.passiveField;
export const ClassCardRefType = classCard.refType;
