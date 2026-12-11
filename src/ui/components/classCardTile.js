// The class card beside the relics: a passive the class holds, drawn as a tray icon.
import words from './classCardTile.json' with { type: 'json' };
import { esc } from './tooltip.js';
import { trayIcon } from './iconTray.js';
import { ClassCardId, IsPassiveClassCard } from '../../../engine/kernel/classCardBonus.js';

const BRACES = new RegExp(words.bracesPattern, words.bracesFlags);

function tipHtml(def, text) {
  const { tokens } = words;
  return words.tipTemplate
    .replace(tokens.name, esc(def.name))
    .replace(tokens.label, esc(words.label))
    .replace(tokens.text, esc(text));
}

/** The class card tile, or null when the class holds no passive class card. */
export function classCardTile(registries, classId) {
  const classRow = registries.classes?.get?.(classId);
  if (!IsPassiveClassCard(classRow)) return null;
  const def = registries.cards.get(ClassCardId(classRow));
  if (!def) return null;
  const text = String(def.textTemplate || '').replace(BRACES, '');
  return trayIcon({
    glyph: def.icon || words.fallbackGlyph,
    tone: def.tint || '',
    label: `${words.label}${words.labelJoin}${def.name}`,
    attrs: { class: words.tileClass, dataset: { [words.datasetKey]: def.id } },
    tip: () => tipHtml(def, text),
  });
}
