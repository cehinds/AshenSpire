// A face may print its ability text on the keyword line ("Power, Attack Chain: Gain 1 Block.").
// balanceCardText.abilityJoin says when, and which element and face flag the stylesheet reads.
import { CardWordingSettings } from '../../model/cardTextGrammar.js';

function joinSettings()
{
  return CardWordingSettings().abilityJoin;
}

/** True when the wording joins the ability to the keyword line only if the text is tight. */
export function JoinsWhenTight()
{
  const { mode, modes } = joinSettings();

  return mode === modes.whenTight;
}

/** True when the wording always joins them. */
export function JoinsAlways()
{
  const { mode, modes } = joinSettings();

  return mode === modes.always;
}

/** True when the face prints both a keyword line and ability text, so a join means something. */
export function CanJoin(face)
{
  const { dom } = joinSettings();

  return Boolean(face.querySelector(dom.keywordSelector) && face.querySelector(dom.effectSelector));
}

export function MarkJoined(face)
{
  const { dom } = joinSettings();

  face.dataset[dom.flag] = dom.flagValue;
}

export function ClearJoined(face)
{
  const { dom } = joinSettings();

  delete face.dataset[dom.flag];
}

/** The face's flag, for the caches that must tell a joined face from one that is not. */
export function JoinFlag(face)
{
  const { dom } = joinSettings();

  return face.dataset[dom.flag];
}
