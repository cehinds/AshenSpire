import groups from '../../../games/ashenspire/ui/settings/groups.json' with { type: 'json' };

const { filing } = groups;

/** Resolve an explicit category override before the model's choice. */
export function advancedSection(row)
{
    if (Object.hasOwn(filing.sections, row.key))
    {
        return filing.sections[row.key];
    }
    return row.advancedGroup || filing.defaultSection;
}

/** Return the window a row opens in, or null for an inline row. */
export function AdvancedGroupModal(row)
{
    if (!row || row.retired || (row.modal && row.cat !== filing.category))
    {
        return null;
    }
    if (row.groupModal)
    {
        return row.groupModal;
    }
    if (row.cardSizeTopic)
    {
        return filing.cardSizeModal;
    }
    return filing.windowed[advancedSection(row)] || null;
}

function inlineTopic(row, section)
{
    const direct = filing.direct.find(field => row[field.property]);
    if (direct)
    {
        return direct.label || row[direct.property];
    }
    const match = filing.rules.find(rule =>
        rule.section === section
        && (!rule.keys || rule.keys.includes(row.key))
        && (!rule.contains || rule.contains.some(word => row.key?.includes(word))));
    return match?.topic ?? filing.defaultTopic;
}

function topic(row, section)
{
    return AdvancedGroupModal(row)
        ? filing.modalTopics[section] ?? section
        : inlineTopic(row, section);
}

/** Return the topic independent of the window displaying the row. */
export function AdvancedRowTopic(row)
{
    return inlineTopic(row, advancedSection(row));
}

export function advancedSubgroups(rows, section) {
  const groups = new Map();
  const labels = new Map();
  for (const row of rows.filter(row => advancedSection(row) === section)) {
    const id = topic(row, section);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
    // A topic id is what a profile stores and what rows group by; a row whose
    // topic heading is rewordable copy carries that label separately, so a
    // reword never moves the id or merges two topics (Codex, #1489).
    if (!labels.has(id) && !AdvancedGroupModal(row) && row.wireframeTopic && row.wireframeTopicLabel) labels.set(id, row.wireframeTopicLabel);
  }
  const result = [...groups].map(([id, rows]) => ({ id, label: labels.get(id) ?? id, rows }));
  // A topic not named in an order keeps its discovered order, after the named
  // ones.
  const byOrder = (order) => {
    const rank = (id) => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
    result.sort((a, b) => rank(a.id) - rank(b.id));
  };
  if (Object.hasOwn(filing.topicOrder, section))
  {
      byOrder(filing.topicOrder[section]);
  }
  return result;
}
