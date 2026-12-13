import runMenu from '../../../games/ashenspire/ui/settings/runMenu.json' with { type: 'json' };
import { behaviorModel } from './BehaviorModel.js';
import { ComponentModel } from './ComponentModel.js';
import { UI_COMPONENTS as UI } from './UiComponentId.js';
import { t } from '../strings.js';

function quickMenuCaptionModel({ mode, label }) {
  return ComponentModel(UI.quickMenuCaption, {
    variant: mode,
    properties: { label },
  });
}

function quickMenuRowModel(row) {
  return ComponentModel(UI.quickMenuRow, {
    variant: row.act,
    properties: {
      act: row.act,
      tab: row.tab || '',
      icon: row.icon || '',
      label: row.label || '',
      badge: row.badge || '',
      tip: row.tip || '',
      tone: row.tone || '',
      active: !!row.on,
      control: row.control || '',
      checked: !!row.checked,
      disabled: !!row.disabled,
      condition: row.condition || '',
      separatorBefore: !!row.sep,
    },
    // These rows live inside a role=menu. A switch role is not a valid owned
    // child there; menuitemcheckbox keeps the stateful control in the menu's
    // accessibility tree while retaining aria-checked.
    accessibility: { role: row.control === 'switch' ? 'menuitemcheckbox' : 'menuitem', label: row.label || row.act },
    behaviors: [behaviorModel(`activate-${row.act}`, {
      event: 'click',
      command: 'activate-menu-row',
      payload: { act: row.act, tab: row.tab || '' },
    })],
  });
}

export function quickMenuPanelModel({ context, mode, caption, rows }) {
  return ComponentModel(UI.quickMenuPanel, {
    variant: context,
    properties: { context, mode },
    accessibility: { role: 'menu', label: t('common.menu') },
    children: [quickMenuCaptionModel({ mode, label: caption }), ...rows.map(quickMenuRowModel)],
  });
}

function menuTabModel(tab, active = false) {
  return ComponentModel(UI.menuTab, {
    variant: tab.id,
    properties: { id: tab.id, label: tab.label, active },
    accessibility: { role: 'tab', label: tab.label, selected: active },
    behaviors: [behaviorModel(`select-${tab.id}`, {
      event: 'click',
      command: 'select-menu-tab',
      payload: { id: tab.id },
    })],
  });
}

function menuTabStripModel({ tabs, activeId = '', folded = false }) {
  return ComponentModel(UI.menuTabStrip, {
    variant: folded ? 'folded' : 'visible',
    properties: { folded },
    accessibility: { role: 'tablist', label: runMenu.label },
    children: tabs.map((tab) => menuTabModel(tab, tab.id === activeId)),
  });
}

function menuPanelModel(id = '') {
  return ComponentModel(UI.menuPanel, {
    variant: id,
    properties: { id },
    accessibility: { role: 'tabpanel', label: id || runMenu.panelLabel },
  });
}

const commands = {
    saveGameControl: { component: UI.saveGameControl, behavior: behaviorModel('save-game', { event: 'click', command: 'save-game' }) },
    saveQuitControl: { component: UI.saveQuitControl, behavior: behaviorModel('save-quit', { event: 'click', command: 'save-quit-to-title' }) },
};

function menuFooterModel()
{
    const { footer } = runMenu;
    const live = footer.actions.filter(action => action.shown);
    const buttons = live.map(({ control, label }) => ComponentModel(commands[control].component, {
        accessibility: { role: 'button', label },
        behaviors: [commands[control].behavior],
    }));
    return ComponentModel(UI.menuFooter, {
        accessibility: { role: 'contentinfo', label: footer.label },
        children: buttons,
    });
}

export function menuOverlayModel({ tabs, activeId = '', folded = false, mirrored = false }) {
  return ComponentModel(UI.menuOverlay, {
    variant: folded ? 'folded' : (mirrored ? 'mirrored' : 'tabs'),
    properties: { folded, mirrored, activeId },
    accessibility: { role: 'dialog', label: runMenu.label, modal: true },
    behaviors: [behaviorModel('close-menu', { event: 'click', command: 'close-menu' })],
    children: [
      menuTabStripModel({ tabs, activeId, folded }),
      menuPanelModel(activeId),
      menuFooterModel(),
    ],
  });
}
