'use strict';

const { createSaveGameOperations } = require('./save-game-operations.js');
const { isSaveGameAdapter } = require('./save-game-adapter.js');
const path = require('node:path');
const React = require('react');
const { ActionDropdown, MainPage, Table, TableDateTimeFilter, TableTextFilter, ToolbarIcon, Icon, IconBar, selectors, util } = require('vortex-api');
const { Button, Alert, FormControl } = require('react-bootstrap');
const e = React.createElement;

function makeSaveRows(saves) {
  return saves.reduce((result, save) => {
    result[save.id] = { ...save };
    return result;
  }, {});
}

function formatProgress(progress, t) {
  if (progress === undefined) return '—';
  const parts = [];
  if (progress.mainMissions !== undefined) parts.push(t('{{count}} missions', { count: progress.mainMissions }));
  if (progress.totalPlayTime !== undefined) {
    const minutes = Math.floor(progress.totalPlayTime / 60);
    parts.push(minutes >= 60
      ? t('{{hours}}h {{minutes}}m', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
      : t('{{count}}m', { count: minutes }));
  }
  return parts.length > 0 ? parts.join(' · ') : '—';
}

function renderSelectedSavePreviews(saves) {
  const sources = new Map();
  for (const save of saves) {
    const group = sources.get(save.unitId) || [];
    group.push(save);
    sources.set(save.unitId, group);
  }
  return e('div', null, ...Array.from(sources, ([unitId, group]) => e('section', {
    key: unitId,
    style: { marginBottom: 12 },
  },
  e('h4', { style: { margin: '0 0 6px', fontSize: 13 } }, `${group[0].source} · ${group[0].unit}`),
  e('ul', { style: { listStyle: 'none', margin: 0, padding: 0 } },
    ...group.map(save => e('li', {
      key: save.id,
      style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
    },
    e('span', { title: save.name }, save.name)))))));
}

function createSaveFilter(options, label, emptyLabel, dataId) {
  const values = new Set(options.map(option => option.value));
  return {
    component: ({ attributeId, filter, onSetFilter }) => e(FormControl, {
      componentClass: 'select',
      className: 'form-field-compact',
      'aria-label': label,
      value: values.has(filter) ? filter : '',
      onChange: event => onSetFilter(attributeId, event.currentTarget.value || undefined),
    },
    e('option', { value: '' }, emptyLabel),
    ...options.map(({ value, label: optionLabel }) => e('option', { key: value, value }, optionLabel))),
    raw: true,
    dataId,
    isEmpty: value => !values.has(value),
    matches: (filter, value) => !values.has(filter) || value === filter,
  };
}


function saveAttributes(renderRowActions, t, openModPage, filters = {}, formatDetails) {
  const attributes = [
    {
      id: 'source',
      name: t('Source'),
      isToggleable: true,
      filter: filters.source,
      calc: save => save.source,
      customRenderer: (save, detail) => e('span', { title: save.source },
        detail ? save.source : save.sourceDisplay ?? save.source),
      placement: 'both',
      isDefaultVisible: true,
      isSortable: true,
      isGroupable: true,
      edit: {},
    },
    {
      id: 'unit',
      name: t('Unit'),
      description: t('The account, profile, folder, or mod that contains this save'),
      filter: filters.unit,
      calc: save => save.unit,
      customRenderer: (save, detail) => e('span', { title: save.unitPath ?? save.unit },
        detail ? save.unit : save.unitDisplay ?? save.unit),
      placement: 'both',
      isDefaultVisible: true,
      isToggleable: true,
      isSortable: true,
      isGroupable: save => save.unitId,
      groupName: unitId => filters.unitLabels?.get(unitId) ?? unitId,
      edit: {},
    },
    {
      id: 'name',
      name: t('Save'),
      description: t('Save file'),
      isDefaultFilter: true,
      filter: TableTextFilter === undefined ? undefined : new TableTextFilter(true),
      calc: save => save.name,
      placement: 'both',
      isDefaultVisible: true,
      isDefaultSort: true,
      isSortable: true,
      isGroupable: true,
      edit: {},
    },
    {
      id: 'modified',
      name: t('Modified'),
      isToggleable: true,
      filter: TableDateTimeFilter === undefined ? undefined : new TableDateTimeFilter(),
      calc: save => save.modified ? new Date(save.modified) : undefined,
      placement: 'both',
      isDefaultVisible: true,
      isSortable: true,
      isGroupable: true,
      edit: {},
    },
    {
      id: 'progress',
      name: t('Progress'),
      isToggleable: true,
      filter: TableTextFilter === undefined ? undefined : new TableTextFilter(true),
      calc: save => save.progressLabel,
      customRenderer: (save, detail) => e('span', {
        style: { display: 'block', textAlign: 'left', whiteSpace: detail ? 'pre-line' : undefined },
      }, detail && formatDetails ? formatDetails(save.progress, t) : save.progressLabel),
      placement: 'both',
      isDefaultVisible: true,
      isSortable: true,
      isGroupable: true,
      edit: {},
    },
    {
      id: 'action',
      name: t('Actions'),
      calc: save => save.actionLabel,
      customRenderer: renderRowActions,
      placement: 'table',
      isDefaultVisible: true,
      isSortable: false,
      edit: {},
    },
  ];
  attributes.push({
    id: 'selected-saves',
    placement: 'detail',
    position: 10,
    isVolatile: true,
    supportsMultiple: true,
    customRenderer: saves => saves.length > 1 ? renderSelectedSavePreviews(saves) : null,
  });
  attributes.push({
    id: 'source-actions',
    position: 200,
    calc: save => save.path,
    customRenderer: save => e('div', {
      style: { display: 'flex', flexWrap: 'wrap', gap: 8 },
    },
    e(Button, {
      type: 'button',
      bsSize: 'small',
      onClick: () => util.opn(path.dirname(save.path)),
    }, t('Open source folder')),
    save.modPage === undefined ? null : e(Button, {
      type: 'button',
      bsSize: 'small',
      onClick: () => openModPage(save.modPage),
    }, t('Open mod page'))),
    placement: 'detail',
  });
  return attributes;
}

const saveDetailsLayoutStyle = `
.save-table-with-details {
  position: relative;
  display: flex;
  flex: 1 1 0%;
  min-width: 0;
  min-height: 0;
  --save-pane-space: 0px;
}
.save-table-with-details:has(.table-details-pane.closed:not(:empty)) {
  --save-pane-space: 24px;
}
.save-table-with-details:has(.table-details-pane.open:not(:empty)) {
  --save-pane-space: var(--save-pane-width);
}
.save-table-with-details > .table-container.sticky-header {
  width: 100%;
  min-width: 0;
  height: 100%;
  overflow: hidden;
}
.save-table-with-details .table-container-inner {
  flex: 1 1 0%;
  min-width: 0;
}
.save-table-with-details .table-container.sticky-header .table-main-pane {
  margin-right: 0;
  overflow: auto;
}
.save-table-with-details .table-details-layer {
  display: contents;
}
.save-table-with-details .table-footer-placeholder {
  flex-shrink: 0;
}
.save-table-with-details .table-footer {
  position: static;
  height: 100%;
}
.save-table-with-details .table-container.sticky-header .table-details-pane {
  position: relative;
  inset: auto;
  box-sizing: border-box;
  flex: none;
  width: var(--save-pane-space);
  min-width: 0;
  max-width: none;
  overflow: hidden;
  transition: none;
  box-shadow: none;
}
.save-table-with-details .table-details-pane:empty {
  display: none;
}
.save-table-with-details .table-details-pane.open:not(:empty) {
  padding-left: 8px;
}
.save-table-with-details .table-form-details {
  min-width: 0;
  overflow-wrap: anywhere;
}
.save-table-with-details .table-details-pane.closed .table-details-inner {
  display: none;
}
.save-table-with-details .btn-menu-minimize {
  flex-shrink: 0;
  margin-top: auto;
  padding-bottom: 1px;
}
.save-table-resizer {
  display: none;
  position: absolute;
  z-index: 4;
  top: 0;
  bottom: 0;
  right: calc(var(--save-pane-space) - 8px);
  width: 8px;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.save-table-with-details:has(.table-details-pane.open:not(:empty)) > .save-table-resizer {
  display: block;
}
.save-table-resizer:hover, .save-table-resizer:focus-visible {
  background-color: var(--color-stroke-weak, rgba(128, 128, 128, 0.4));
}
`;

function SaveTableWithDetails({ tableElement, t }) {
  const [paneWidth, setPaneWidth] = React.useState(28);
  const layout = React.useRef(null);
  const dragStart = React.useRef(null);
  const resize = width => setPaneWidth(Math.min(60, Math.max(20, width)));

  return e('div', {
    className: 'save-table-with-details',
    ref: layout,
    style: { '--save-pane-width': `${paneWidth}%` },
  },
  e('style', null, saveDetailsLayoutStyle),
  tableElement,
  e('div', {
    className: 'save-table-resizer',
    role: 'separator',
    tabIndex: 0,
    'aria-label': t('Resize save details'),
    'aria-orientation': 'vertical',
    'aria-valuemin': 20,
    'aria-valuemax': 60,
    'aria-valuenow': paneWidth,
    onPointerDown: event => {
      if (!event.isPrimary || event.button !== 0) return;
      dragStart.current = { x: event.clientX, width: paneWidth };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: event => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const delta = dragStart.current.x - event.clientX;
      resize(dragStart.current.width + delta * 100 / layout.current.clientWidth);
    },
    onLostPointerCapture: () => { dragStart.current = null; },
    onKeyDown: event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        resize(paneWidth + (event.key === 'ArrowLeft' ? 2 : -2));
      }
    },
  }));
}

function listGameProfiles(profileState, gameId) {
  return Object.entries(profileState || {})
    .filter(([, profile]) => profile.gameId === gameId)
    .map(([id, profile]) => ({ id: profile.id || id, name: profile.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function isModernSaveLayout(state) {
  return state.settings?.window?.useModernLayout ?? true;
}

function sameProfiles(left, right) {
  return left.length === right.length && left.every((profile, index) =>
    profile.id === right[index].id && profile.name === right[index].name);
}

function makeInstalledModsSelector(gameId) {
  let previousMods;
  let previousStaging;
  let result;
  return state => {
    const mods = state.persistent?.mods?.[gameId];
    const staging = selectors.installPathForGame(state, gameId);
    if (result === undefined || mods !== previousMods || staging !== previousStaging) {
      previousMods = mods;
      previousStaging = staging;
      result = Object.fromEntries(Object.entries(mods || {}).map(([id, mod]) => [
        id, { mod, installPath: selectors.getModInstallPath(state, gameId, id) },
      ]));
    }
    return result;
  };
}

function useSaveSource(active, read, apply, reportError) {
  const current = React.useRef(undefined);
  const refresh = React.useCallback(async () => {
    const subscription = current.current;
    if (subscription?.read !== read) return;
    const generation = ++subscription.generation;
    const isCurrent = () => current.current === subscription && subscription.generation === generation;
    try {
      const result = await read();
      if (isCurrent()) apply(result);
    } catch (error) {
      if (isCurrent()) throw error;
    }
  }, [read, apply]);

  React.useEffect(() => {
    if (!active) return undefined;
    current.current = { read, generation: 0 };
    refresh().catch(reportError);
    return () => { current.current = undefined; };
  }, [active, read, refresh, reportError]);

  return refresh;
}

function SaveGamesPage(props) {
  const api = props.getSaveApi();
  const config = props.config;
  const adapter = config.adapter;
  const gameId = config.gameId;
  const gameName = config.gameName;
  const versions = config.versions;
  const t = (key, replace) => api.translate(key, { ns: api.NAMESPACE, replace });
  if (config.folderOnly) {
    const browse = async () => {
      const folder = await api.selectDir({ title: t('Choose a save folder') });
      if (folder) await util.opn(folder);
    };
    return e(MainPage, null, e(MainPage.Body, null,
      e('h3', null, t('Save Games')),
      e('p', null, t('Automatic backup and restore are unavailable for this format. You can open a folder without changing its files.')),
      e(Button, { onClick: browse }, t('Choose a save folder'))));
  }
  const versionNames = Object.fromEntries(versions.map(version => [version.id, t(version.label)]));
  const formatProgressLabel = config.formatProgress || formatProgress;
  const saveExtension = config.saveExtension || '.save';
  const versionNameForSave = save => versionNames[save.versionId] || save.versionId || t('Unknown save version');
  const userDataPath = util.getVortexPath('userData');
  const documents = util.getVortexPath('documents');
  const tableId = `${gameId}-saves-all`;
  const { useSelector } = require('react-redux');
  const groupBy = useSelector(state => state.settings?.tables?.[tableId]?.groupBy);
  const [footerContainer, setFooterContainer] = React.useState(null);
  const openModPage = modPage => {
    if (modPage.modId !== undefined) {
      api.events.emit('open-mod-page', modPage.gameId, modPage.modId, 'nexus');
    } else {
      util.opn(modPage.url);
    }
  };
  const [accounts, setAccounts] = React.useState([]);
  const [liveSaves, setLiveSaves] = React.useState([]);
  const [profileSaves, setProfileSaves] = React.useState([]);
  const [saveMods, setSaveMods] = React.useState([]);

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(undefined);

  const active = props.active !== false;
  const profiles = useSelector(state => listGameProfiles(state.persistent?.profiles, gameId), sameProfiles);
  const activeProfileId = useSelector(state => selectors.activeProfile(state)?.id);
  const selectInstalledMods = React.useMemo(() => makeInstalledModsSelector(gameId), [gameId]);
  const installedMods = useSelector(selectInstalledMods);
  const useModernLayout = useSelector(isModernSaveLayout);
  const operations = React.useMemo(() => createSaveGameOperations(config, userDataPath, documents), [config, userDataPath, documents]);
  const destinationProfile = profiles.find(profile => profile.id === activeProfileId) || profiles[0];
  const noAccounts = accounts.length === 0;
  const profileQuery = React.useMemo(() => ({ profiles, activeProfileId }), [profiles, activeProfileId]);
  const readBackups = React.useCallback(() => operations.readProfileSaves(profileQuery.profiles), [operations, profileQuery]);
  const readMods = React.useCallback(() => operations.scanInstalledSaveMods(installedMods), [operations, installedMods]);
  const applyLive = React.useCallback(({ accounts, liveSaves }) => {
    setAccounts(accounts);
    setLiveSaves(liveSaves);
  }, []);
  const reportError = React.useCallback(error => {
    setError(api.translate(error.message || String(error), { ns: api.NAMESPACE }));
  }, [api]);

  React.useEffect(() => {
    if (active) {
      setError(undefined);

    }
  }, [active, profileQuery, installedMods, operations]);

  const refreshLive = useSaveSource(active, operations.scanLive, applyLive, reportError);
  const refreshBackups = useSaveSource(active, readBackups, setProfileSaves, reportError);
  const refreshMods = useSaveSource(active, readMods, setSaveMods, reportError);

  const refresh = async () => {
    setError(undefined);
    try {
      await Promise.all([refreshLive(), refreshBackups(), refreshMods()]);

    } catch (error) {
      reportError(error);
    }
  };

  const runBusy = async action => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (error) {
      reportError(error);
    } finally {
      setBusy(false);
    }
  };

  const chooseAction = async (title, content, labels) => {
    const { action } = await api.showDialog('question', title, content, [t('Cancel'), ...labels].map(label => ({ label })));
    return labels.includes(action) ? action : undefined;
  };

  const chooseLocationVersion = async (location, versions) => {
    const choices = new Map(versions.map(version => [t(version.label), version.id]));
    const action = await chooseAction(t('Choose a game version for this save location'), {
      text: t('Which version saves to “{{location}}”?', { location: location.path }),
    }, [...choices.keys()]);
    return choices.get(action);
  };

  const reportSaveWarning = async (message, details) => {
    if (!details?.length) return;
    try {
      await api.sendNotification({ type: 'warning', message: [message, ...details].join('\n') });
    } catch (error) {
      // Reporting a warning must not replace the operation's result.
      console.warn(message, details, error);
    }
  };

  const requireDestinationProfile = () => {
    if (destinationProfile === undefined) throw new Error(t('Create a {{game}} Vortex profile first.', { game: gameName }));
    return destinationProfile;
  };

  const reloadSaveLists = async ({ live = false, backups = false }) => {
    await Promise.all([
      live ? refreshLive() : undefined,
      backups ? refreshBackups() : undefined,
    ]);
  };

  const importRows = async (rows, allowProfile = true) => {
    const profile = requireDestinationProfile();
    const versions = new Set(rows.map(row => row.versionId ?? row.gameId ?? config.defaultVersionId));
    const targets = accounts.filter(account => !account.direct || !account.versionId
      || (versions.size === 1 && versions.has(account.versionId)));
    const choices = targets.map((account, index) => ({
      id: 'destination' + index,
      text: account.label + ' · ' + account.path,
      value: index === 0,
    }));
    const toGame = t('To game');
    const profileOnly = t('Profile only');
    if (!choices.length && !allowProfile) throw new Error(t('Add a compatible game save folder first.'));
    const { action, input } = await api.showDialog('question', t('Choose save location'), {
      text: choices.length ? t('Choose the game folder for {{files}}.', { files: rows.map(row => row.name).join(', ') })
        : t('Add a compatible game save folder first.'),
      message: allowProfile
        ? t('Choose Profile only to back up the files in “{{profile}}” without changing the game.', { profile: profile.name })
        : undefined,
      choices,
    }, [
      { label: t('Cancel') },
      ...(allowProfile ? [{ label: profileOnly }] : []),
      ...(choices.length ? [{ label: toGame }] : []),
    ]);
    if (allowProfile && action === profileOnly) {
      const result = await operations.copyToProfile(rows, profile.id, chooseLocationVersion);
      if (!result) return;
      await reloadSaveLists({ backups: true });
      await api.sendNotification({
        id: gameId + '-profile-save-imported',
        type: result.copied ? 'success' : 'info',
        message: result.copied
          ? t('Backup updated in “{{profile}}”. Files added — {{count}}. Use To game to play.', { count: result.copied, profile: profile.name })
          : t('Already in Backup for “{{profile}}”. Use To game to play this save.', { profile: profile.name }),
      });
      return;
    }
    if (action !== toGame) return;
    const account = targets[choices.findIndex(choice => input?.[choice.id])];
    if (!account) throw new Error(t('Choose save location'));
    await restoreToGame(rows, account);
  };

  const importSaves = () => runBusy(async () => {
    const profile = requireDestinationProfile();
    const selected = await api.selectFile({
      title: t('Choose a {{game}} save or save archive', { game: gameName }),
      filters: [{ name: t('{{game}} saves', { game: gameName }), extensions: config.importExtensions }],
    });
    const file = Array.isArray(selected) ? selected[0] : selected;
    if (!file) return;

    const result = await operations.importFromPath(file, profile.id, {
      onImport: importRows,
      extractArchive: (source, destination) => new util.SevenZip().extractFull(source, destination),
      chooseVersion: async versions => {
        const choices = new Map(versions.map(version => [t(version.label), version.id]));
        const action = await chooseAction(t('Choose the game version for saves without a folder name'), {
          text: t('The files do not identify their save variant.'),
        }, [...choices.keys()]);
        return choices.get(action);
      },
    });
    if (result === undefined) return;
    if (result.empty) throw new Error(t('No {{extension}} save files were found.', { extension: saveExtension }));
  });

  const addAccountFolder = () => runBusy(async () => {
    const selected = await api.selectDir({
      title: t(config.addLocationTitle),
      defaultPath: adapter.getSaveRoot(),
    });
    if (selected === undefined) return;
    await operations.addAccount(selected, chooseLocationVersion);
    await refreshLive();

  });

  const forgetSelectedAccount = rows => runBusy(async () => {
    const uniquePaths = [...new Set(rows.map(row => row.accountPath))];
    if (uniquePaths.length !== 1 || rows.some(row => row.kind !== 'live')) {
      throw new Error(t('Select saves from one save location to remove that folder.'));
    }
    const account = accounts.find(item => item.path === uniquePaths[0]);
    if (account === undefined) return;
    const confirmed = await chooseAction(t('Remove save location from the list?'), {
      text: t('Remove “{{account}}” from the {{game}} save locations?', { account: account.label, game: gameName }),
      message: t('This only removes the location from Vortex. Save files on disk will not be deleted.'),
    }, [t('Remove')]);
    if (confirmed === undefined) return;
    await operations.forgetAccount(account.path);
    await refreshLive();

  });

  const copySelectedToProfile = rows => runBusy(async () => {
    const profile = requireDestinationProfile();
    const result = await operations.copyToProfile(rows, profile.id, chooseLocationVersion);
    if (result === undefined) return;
    await reloadSaveLists({ backups: true });
    const { copied: backedUp, duplicates } = result;

    await api.sendNotification({
      id: `${gameId}-saves-copied-to-profile`,
      type: backedUp > 0 ? 'success' : 'info',
      message: t('Backed up {{count}} save files to “{{profile}}”. {{duplicates}} duplicates were skipped.', { count: backedUp, profile: profile.name, duplicates }),
    });
  });

  const restoreToGame = async (rows, account) => {
    const checkRunning = () => {
      if (api.getState().session?.base?.toolsRunning?.[config.executable.toLowerCase()] !== undefined) {
        throw new Error(t('Close {{game}} before importing into the game.', { game: gameName }));
      }
    };
    checkRunning();
    const planRestore = operations.requiresRestoreBackup;
    if (planRestore && destinationProfile === undefined) {
      throw new Error(t('Create a {{game}} Vortex profile to keep copies of replaced saves.', { game: gameName }));
    }
    const restorePlan = await operations.prepareRestore(rows, account, destinationProfile?.id, (save, prompt) =>
      chooseAction(t('Choose a destination slot'), {
        text: t('Choose the original slot for the older backup “{{save}}”.', { save: save.name }),
        message: prompt.message === undefined ? undefined : t(prompt.message),
      }, prompt.choices), chooseLocationVersion);
    if (restorePlan === undefined) return;

    const confirmed = await chooseAction(t('Import saves into {{game}}?', { game: gameName }), {
      text: t('Copy {{count}} selected save files into “{{location}}”?', { count: rows.length, location: `${account.label} · ${account.path}` }),
      message: planRestore
        ? [
          t('Close the game before restoring. Existing files in the destination slots will be backed up to “{{profile}}”.', { profile: destinationProfile.name }),
          ...restorePlan.destinations.flatMap(({ directory, plan }) => plan.map(({ save, targetName, previous }) =>
            save.name + ' → ' + path.join(directory, targetName)
              + ' (' + (previous === undefined ? t('Empty slot') : t('Occupied slot')) + ')')),
        ].join('\n')
        : t(config.restoreHint || 'Existing save files will be kept.'),
    }, [t('Import')]);
    if (confirmed === undefined) return;

    let result;
    try {
      checkRunning();
      result = await operations.restore(restorePlan);
      await reportSaveWarning(t('Save restore cleanup was incomplete'), result.cleanupWarnings);
    } catch (error) {
      await reportSaveWarning(t('Save restore cleanup was incomplete'), error.cleanupWarnings);
      throw error;
    } finally {
      await reloadSaveLists({ live: true, backups: planRestore });
    }
    const { imported, duplicates } = result;

    await api.sendNotification({
      id: `${gameId}-saves-applied`,
      type: imported > 0 ? 'success' : 'info',
      message: imported
        ? t('Imported into {{folder}}. Files added or updated — {{count}}. Unchanged — {{duplicates}}.', {
          count: imported, folder: restorePlan.destinations.map(dest => dest.directory).join(', '), duplicates,
        })
        : t('The selected files are already in this game folder. No new slot was created.'),
    });
  };

  const trashSelectedSaves = async rows => runBusy(async () => {
    if (rows.length === 0 || rows.some(row => row.kind === 'mod')) return;
    const trashLabel = t('Move to Trash');
    const confirmed = await api.showDialog('question', t('Move selected saves to Trash?'), {
      text: t('Move {{count}} selected saves and their companion files to the operating system Trash?', { count: rows.length }),
      message: t('You can restore these files from the Recycle Bin or Trash. Installed mod saves and other copies stay in place.'),
    }, [{ label: t('Cancel') }, { label: trashLabel }]);
    if (confirmed.action !== trashLabel) return;
    try {
      await operations.trashSaves(rows);
    } finally {
      await reloadSaveLists({ live: true, backups: true });
    }
  });

  const moveProfileSaves = async (rows, move) => runBusy(async () => {
    const selectedProfileIds = new Set(rows.map(row => row.profileId));
    const destinations = profiles.filter(profile => !selectedProfileIds.has(profile.id));
    if (destinations.length === 0) return;
    const choices = new Map(destinations.map(profile => [`${profile.name} · ${profile.id}`, profile]));
    const action = await chooseAction(t('Choose destination profile'), {
      text: t('{{action}} {{count}} save files to another profile?', { action: move ? t('Move') : t('Copy'), count: rows.length }),
    }, [...choices.keys()]);
    const destination = choices.get(action);
    if (destination === undefined) return;
    if (move) {
      const result = await operations.moveProfileSaves(rows, destination.id);
      await reportSaveWarning(t('Some saves changed during the move and were left in the source profile.'), result.kept);
      await reportSaveWarning(t('Save move cleanup was incomplete'), result.cleanupWarnings);
    } else {
      await operations.copyToProfile(rows, destination.id);
    }
    await reloadSaveLists({ backups: true });

  });

  const exportSelectedSaves = async rows => runBusy(async () => {
    const destinationRoot = await api.selectDir({ title: t('Choose where to export selected saves') });
    if (destinationRoot === undefined) return;
    await operations.exportSaves(rows, destinationRoot);
    await api.sendNotification({ id: `${gameId}-selected-saves-exported`, type: 'success', message: t('Exported {{count}} saves.', { count: rows.length }) });
  });

  const openSaveFolder = () => util.opn(accounts.find(account => account.localPlayer)?.path ?? adapter.getSaveRoot());
  const readyForSaveOperation = () => busy ? t('Wait for the current save operation to finish') : true;
  const toolbarActions = [
    {
      icon: 'import',
      title: 'Import saves',
      action: importSaves,
      condition: () => busy || destinationProfile !== undefined
        ? readyForSaveOperation() : t('Create a {{game}} Vortex profile first.', { game: gameName }),
      position: 10,
      options: { namespace: api.NAMESPACE },
    },
    {
      icon: 'refresh',
      title: 'Refresh saves',
      action: () => refresh(),
      condition: readyForSaveOperation,
      position: 20,
      options: { namespace: api.NAMESPACE },
    },
    {
      icon: 'open-ext',
      title: 'Open save folder',
      action: openSaveFolder,
      position: 30,
      options: { namespace: api.NAMESPACE },
    },
    {
      icon: 'add',
      title: 'Add save location',
      action: addAccountFolder,
      condition: readyForSaveOperation,
      position: 40,
      options: { namespace: api.NAMESPACE },
    },
  ];

  const tableData = [
    ...liveSaves.map(save => ({
      ...save,
      id: `live:${encodeURIComponent(save.path)}`,
      kind: 'live',
      source: save.localPlayer ? t(save.sourceName || 'Local game') : versionNameForSave(save),
      unit: save.accountLabel,
      unitId: JSON.stringify(['live', save.accountPath, save.versionId]),
      unitPath: save.accountPath,
      actionLabel: t('Backup'),
      actionDisabled: busy || destinationProfile === undefined,
      progressLabel: formatProgressLabel(save.progress, t),
    })),
    ...profileSaves.map(save => ({
      ...save,
      id: `profile:${encodeURIComponent(save.path)}`,
      kind: 'profile',
      source: t('Backup'),
      unit: [
        t('Profile') + ' ' + save.profileName,
        versions.length > 1 ? versionNameForSave(save) : undefined,
        save.snapshotTime?.toLocaleString(),
      ].filter(Boolean).join(' · '),
      unitId: JSON.stringify(['profile', save.profileId, save.versionId, save.snapshotId]),
      unitPath: save.root ?? path.dirname(save.path),
      actionLabel: t('To game'),
      actionDisabled: busy || noAccounts,
      progressLabel: formatProgressLabel(save.progress, t),
    })),
    ...saveMods.flatMap(mod => mod.files.map(save => ({
      ...save,
      id: `mod:${mod.id}:${save.versionId}:${encodeURIComponent(save.path)}`,
      kind: 'mod',
      modPage: mod.modPage,
      source: t('Mod'),
      unit: mod.name,
      unitId: JSON.stringify(['mod', mod.id]),
      unitPath: mod.installPath,
      actionLabel: t('Import'),
      actionDisabled: busy || destinationProfile === undefined,
      progressLabel: formatProgressLabel(save.progress, t),
    }))),
  ];
  if (config.formatUnit) {
    for (const save of tableData) {
      save.unit = config.formatUnit(save, t);
      // Different characters can share a folder or pack. Keep grouping stable across languages.
      save.unitId = JSON.stringify([save.unitId, save.progress?.name]);
    }
  }
  const rowsById = makeSaveRows(tableData.map(save => ({
    ...save,
    sourceDisplay: groupBy === 'source' ? '' : save.source,
    unitDisplay: groupBy === 'unit' ? '' : save.unit,
  })));
  const sourceOptions = JSON.stringify([...new Set(tableData.map(save => save.source))]
    .sort((a, b) => a.localeCompare(b))
    .map(source => ({ label: source, value: source })));
  const distinctUnits = new Map(tableData.map(save => [save.unitId, save]));
  const unitCounts = new Map();
  for (const { unit } of distinctUnits.values()) unitCounts.set(unit, (unitCounts.get(unit) || 0) + 1);
  const unitOptions = JSON.stringify([...distinctUnits.values()].map(({ unit, unitId, unitPath, source }) => ({
    label: unitCounts.get(unit) > 1 ? `${unit} · ${unitPath ?? source}` : unit,
    value: unitId,
  })).sort((a, b) => a.label.localeCompare(b.label)));
  const sourceFilter = React.useMemo(
    () => createSaveFilter(JSON.parse(sourceOptions), t('Filter by source'), t('All sources')), [sourceOptions],
  );
  const units = React.useMemo(() => {
    const options = JSON.parse(unitOptions);
    return {
      filter: createSaveFilter(options, t('Filter by unit'), t('All units'), 'unitId'),
      labels: new Map(options.map(({ value, label }) => [value, label])),
    };
  }, [unitOptions]);
  const primaryAllowed = (rows, kind) => rows.every(row => row.kind === kind && !row.actionDisabled);
  const commands = [
    {
      icon: 'savegame',
      title: t('Backup'),
      tooltip: t('Copy the selected live saves to the Vortex profile “{{profile}}”.', { profile: destinationProfile?.name }),
      available: rows => primaryAllowed(rows, 'live'),
      run: copySelectedToProfile,
    },
    {
      icon: 'folder-download',
      title: t('To game'),
      tooltip: typeof adapter.planLiveRestore === 'function' && typeof adapter.restoreLiveSaves === 'function'
        ? t('Restore the selected saves to game slots. Occupied slots are backed up before replacement.')
        : t('Copy the selected profile backups to a game save location.'),
      available: rows => primaryAllowed(rows, 'profile'),
      run: rows => runBusy(() => importRows(rows, false)),
    },
    {
      icon: 'import',
      title: t('Import'),
      tooltip: t('Import into the game or keep a profile backup.'),
      available: rows => primaryAllowed(rows, 'mod'),
      run: rows => runBusy(() => importRows(rows)),
    },
    {
      icon: 'download',
      title: t('Export'),
      tooltip: t('Copy the selected saves and their companion files to a folder you choose.'),
      available: () => true,
      run: exportSelectedSaves,
    },
    {
      icon: 'open-ext',
      title: t('Open source folder'),
      tooltip: t('Open the folder containing the selected saves in the file manager.'),
      available: (rows, first) => rows.every(row => path.dirname(row.path) === path.dirname(first.path)),
      run: rows => util.opn(path.dirname(rows[0].path)),
    },
    {
      icon: 'nexus',
      title: t('Open mod page'),
      tooltip: t('Open the mod page for the selected saves in your browser.'),
      available: (rows, first) => first.modPage !== undefined && rows.every(row => row.modPage === first.modPage),
      run: rows => openModPage(rows[0].modPage),
    },
    {
      icon: 'clipboard-copy',
      title: t('Copy to profile'),
      tooltip: t('Copy the selected backups to another Vortex profile.'),
      available: rows => rows.every(row => row.kind === 'profile')
        && profiles.some(profile => rows.every(row => row.profileId !== profile.id)),
      run: rows => moveProfileSaves(rows, false),
    },
    {
      icon: 'profile',
      title: t('Move to profile'),
      tooltip: t('Transfer the selected backups to another Vortex profile and remove the originals after copying.'),
      available: rows => rows.every(row => row.kind === 'profile')
        && profiles.some(profile => rows.every(row => row.profileId !== profile.id)),
      run: rows => moveProfileSaves(rows, true),
    },
    {
      icon: 'open-ext',
      title: t('Forget account'),
      tooltip: t('Remove this save location from the list while keeping its files on disk.'),
      available: (rows, first) => rows.every(row => row.kind === 'live' && row.accountPath === first.accountPath),
      run: forgetSelectedAccount,
    },
    {
      icon: 'delete',
      title: t('Move to Trash'),
      tooltip: t('Move the selected saves and their companion files to the operating system Trash.'),
      available: rows => rows.every(row => row.kind !== 'mod'),
      run: trashSelectedSaves,
    },
  ];

  const renderRowActions = row => {
    if (busy) return e(Button, { disabled: true, bsSize: 'small', style: { width: 120 } }, row.actionLabel);
    const actions = commands
      .filter(command => command.available([row], row))
      .map(({ icon, title, run }, position) => ({ icon, title, position, action: () => run([row]) }));
    return e('div', {
      className: 'save-row-actions',
      onClick: event => event.stopPropagation(),
      onDoubleClick: event => event.stopPropagation(),
    }, e(ActionDropdown, {
      id: `${tableId}-${row.id}`,
      group: `${tableId}-save-commands`,
      instanceId: row.id,
      t: value => value,
      staticElements: actions,
    }));
  };

  const getSelectedSaves = ids => [...new Set([ids].flat(Infinity))].map(id => rowsById[id]).filter(Boolean);
  const bulkActions = commands.map(({ icon, title, tooltip, available, run }, position) => {
    const action = ids => {
      const rows = getSelectedSaves(ids);
      if (!busy && rows.length >= 2 && available(rows, rows[0])) return run(rows);
    };
    return {
      icon,
      title,
      position,
      component: ToolbarIcon,
      props: () => ({
        icon,
        text: title,
        tooltip: busy ? t('Wait for the current save operation to finish') : tooltip,
        placement: 'top',
        disabled: busy,
        onClick: action,
      }),
      singleRowAction: false,
      multiRowAction: true,
      condition: ids => {
        const rows = getSelectedSaves(ids);
        return rows.length >= 2 && available(rows, rows[0]);
      },
      action,
    };
  });

  const tableElement = e(Table, {
    tableId,
    data: rowsById,
    staticElements: saveAttributes(renderRowActions, t, openModPage, {
      source: sourceFilter, unit: units.filter, unitLabels: units.labels,
    }, config.formatProgressDetails),
    actions: bulkActions,
    hasActions: false,
    multiSelect: true,
    showDetails: true,
    detailsTitle: t('Save details'),
    edgeToEdge: useModernLayout,
    stickyHeader: true,
    footerContainer,
  });
  const tableLayout = e(SaveTableWithDetails, { tableElement, t });
  const tableFooter = e('div', { className: 'shrink-0', ref: setFooterContainer });
  const warnings = [
    error ? e(Alert, { bsStyle: 'danger', key: 'error' }, error) : null,
    profiles.length === 0 ? e(Alert, { bsStyle: 'warning', key: 'profile' }, t('Create a {{game}} profile in Vortex to back up or import saves.', { game: gameName })) : null,
    noAccounts ? e(Alert, { bsStyle: 'warning', key: 'account' }, t(config.noLocationsMessage)) : null,
  ].filter(Boolean);
  const tableStyle = e('style', null, `
    .header-action.table-${tableId} { width: 32px; }
    .cell-action.table-${tableId}, .cell-progress.table-${tableId} { text-align: left !important; }
    .save-table-with-details .table-main-pane:focus:not(:focus-visible) { outline: none; }
    .save-row-actions { display: inline-flex; white-space: nowrap; }
    .save-row-actions > :is(.dropdown, .dropup) { display: inline-flex; width: 120px; }
    .save-row-actions .btn { padding: 2px 7px; font-size: 12px; }
    .save-row-actions > :is(.dropdown, .dropup) > .btn:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; flex: 1 1 auto; padding: 2px 7px; }
    .save-row-actions > :is(.dropdown, .dropup) > .dropdown-toggle { padding: 2px 6px; }
    .save-row-actions .btn:not(.dropdown-toggle) > div { display: inline-flex; align-items: center; gap: 6px; }
  `);

  if (useModernLayout) {
    const pageClass = active
      ? 'relative z-1000 opacity-100 delay-0'
      : 'pointer-events-none invisible absolute inset-0 z-0 opacity-0';
    return e('div', {
      id: props.pageId === undefined ? undefined : `page-${props.pageId}`,
      className: `my-0.5 mr-0.5 flex flex-1 flex-col transition-opacity overflow-hidden ${pageClass}`,
    },
      e('div', { className: 'w-full flex min-h-0 flex-1 flex-col' },
        e('div', { className: 'relative z-10 w-full py-3 pb-3 border-b border-stroke-weak' },
          e('div', { className: 'w-full flex items-start gap-x-2 px-6' },
            e('svg', {
              className: 'shrink-0 size-14 text-primary-moderate transition-[width,height]',
              viewBox: '0 0 200 200',
              xmlns: 'http://www.w3.org/2000/svg',
            }, e('use', { href: 'assets/pictograms/game.svg' })),
            e('div', { className: 'min-w-0 grow flex items-start justify-between gap-x-6' },
              e('div', { className: 'min-w-0 flex-1' },
                e('h2', { className: 'text-neutral-moderate text-heading-xs transition-colors' }, t(config.pageTitle)),
                config.description ? e('p', { className: 'text-neutral-subdued whitespace-normal break-words' }, t(config.description)) : null,
              ),
              e('div', { className: 'flex shrink-0 items-center gap-x-1' },
                ...toolbarActions.map(action => {
                  const availability = action.condition?.();
                  const disabled = availability !== undefined && availability !== true;
                  const label = api.translate(action.title, { ns: action.options?.namespace });
                  return e('button', {
                    key: action.title,
                    type: 'button',
                    className: 'inline-flex size-8 items-center justify-center rounded-sm text-neutral-subdued transition-colors hover:bg-neutral-subtle hover:text-neutral-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-moderate disabled:cursor-not-allowed disabled:opacity-40',
                    title: typeof availability === 'string' ? availability : label,
                    'aria-label': label,
                    disabled,
                    onClick: () => action.action(),
                  }, e(Icon, { name: action.icon, className: 'size-4' }));
                }),
              ),
            ),
          ),
        ),
        e('div', { className: '@container-[size] min-h-0 flex-1 overflow-auto outline-none', tabIndex: 0 },
          e('div', { className: 'w-full flex h-full min-h-0 flex-col gap-y-4' },
            warnings.length > 0
              ? e('div', { className: 'flex flex-col gap-y-4 px-6 pt-4' }, ...warnings)
              : null,
            e('div', { className: 'mod-list-container flex min-h-0 flex-1 flex-col' }, tableStyle, tableLayout),
          ),
        ),
        tableFooter,
      ),
    );
  }

  return e(MainPage, null,
    e(MainPage.Header, null,
      e(IconBar, {
        className: 'menubar',
        group: `${gameId}-savegame-toolbar`,
        staticElements: toolbarActions,
        t: api.translate,
      }),
    ),
    e(MainPage.Body, null,
      e('div', {
        style: { paddingLeft: 16, paddingRight: 16, display: 'flex', flexDirection: 'column', height: '100%' },
      },
        ...warnings,
        e('h3', null, t(config.pageTitle)),
        config.description ? e('p', null, t(config.description)) : null,
        tableStyle,
        e('div', { style: { display: 'flex', flexDirection: 'column', flex: '1 1 0%', minHeight: 0 } }, tableLayout),
        tableFooter,
      ),
    ),
  );
}

/**
 * @typedef {object} SavePageConfig
 * @property {string} gameId Vortex game identifier.
 * @property {string} gameName
 * @property {Array<{id: string, label: string, folder?: string}>} versions Save variants and live subfolders.
 * @property {string} [defaultVersionId]
 * @property {string} [saveExtension]
 * @property {string[]} importExtensions
 * @property {string} liveSourceName
 * @property {string} addLocationTitle
 * @property {string} noLocationsMessage
 * @property {import('./save-game-adapter.js').SaveAdapter} adapter
 */

/** @param {SavePageConfig} config */
function registerSaveGamePage(context, config) {
  if (config?.folderOnly) {
    if (!config.gameId || !config.gameName) throw Error('Missing game identity');
    config = { ...config, versions: [], menuTitle: 'Save Games' };
  } else if (typeof config?.executable !== 'string' || typeof config?.gameId !== 'string' || typeof config?.gameName !== 'string'
      || typeof config.liveSourceName !== 'string' || typeof config.addLocationTitle !== 'string'
      || typeof config.noLocationsMessage !== 'string'
      || !Array.isArray(config.versions) || config.versions.length === 0
      || config.versions.some(version => typeof version.id !== 'string' || typeof version.label !== 'string')
      || (config.defaultVersionId !== undefined && !config.versions.some(version => version.id === config.defaultVersionId))
      || !Array.isArray(config.importExtensions) || !isSaveGameAdapter(config.adapter)) {
    throw new Error('Save games page requires game metadata, import extensions, save versions, and a complete adapter.');
  }
  const pageConfig = {
    ...config,
    pageId: config.pageId || `${config.gameId}-savegames`,
    menuTitle: config.menuTitle || 'Save games',
    pageTitle: config.pageTitle || 'Saves',
    defaultVersionId: config.defaultVersionId || config.versions[0]?.id,
  };
  // Keep the extension API out of the host's page context and prop copies.
  const api = context.api;
  const getSaveApi = () => api;
  context.registerMainPage(config.icon || 'savegame', pageConfig.menuTitle, SaveGamesPage, {
    priority: pageConfig.priority ?? 50,
    id: pageConfig.pageId,
    group: pageConfig.group || 'per-game',
    newLayout: () => isModernSaveLayout(api.getState()),
    visible: () => selectors.activeGameId(api.store.getState()) === pageConfig.gameId,
    props: () => ({ getSaveApi, config: pageConfig }),
  });
}

module.exports = { registerSaveGamePage, makeSaveRows, saveAttributes };
