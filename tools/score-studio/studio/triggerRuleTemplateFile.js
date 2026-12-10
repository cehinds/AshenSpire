// Where the rule template list is kept, for the Studio server that writes it back.
import config from './triggerRuleTemplates.json' with { type: 'json' };

export const TemplateFile = config;
