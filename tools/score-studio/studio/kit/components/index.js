// tools/score-studio/studio/kit/components/index.js — barrel export for all standalone
// MVC-style Studio HTML partial components.
export { PARTIALS, RenderPartial } from '../partialView.js';
export {
    AttrHtml,
    BoolAttrHtml,
    ClassNames,
    CommonAttrsHtml,
    DataAttrsHtml,
    JoinHtml,
} from './attrUtils.js';
export {
    BadgeHtml,
    MutedTextHtml,
    PillHtml,
} from './badge.js';
export {
    ButtonHtml,
    SubtabStripHtml,
    ToolbarGroupHtml,
} from './button.js';
export {
    ColorDisplayText,
    ColorItems,
    CreateColorField,
    NormalizeColor,
} from './colorField.js';
export {
    ClauseRowHtml,
    RuleCardHtml,
    StatCardHtml,
    StatCardsGridHtml,
} from './card.js';
export {
    ChartBarRowHtml,
    ChartHtml,
} from './chart.js';
export {
    CheckboxHtml,
    FieldHtml,
    FormGridHtml,
    InputHtml,
    OptionHtml,
    SelectHtml,
    TextareaHtml,
} from './field.js';
export {
    CodeBlockHtml,
    ModalShellHtml,
} from './modal.js';
export {
    BreakHtml,
    CodeInlineHtml,
    DetailsHtml,
    DivHtml,
    IframeHtml,
    ListHtml,
    ListRowHtml,
    PaneHeadHtml,
    PaneHtml,
    SpanHtml,
    SplitLayoutHtml,
    StrongHtml,
    StudioShellHtml,
} from './pane.js';
export {
    TableCellHtml,
    TableHeaderCellHtml,
    TableHtml,
    TableRowHtml,
} from './table.js';
