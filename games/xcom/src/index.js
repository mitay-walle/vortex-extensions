'use strict';
const fs = require('fs');
const path = require('path');
const { selectors, util } = require('vortex-api');
const { installXcom } = require('./hooks');
const { merger, syncSizes, validTools } = require('./patches');
const longwar = require('./longwar');
const EW = 'XEW/Binaries/Win32/XComEW.exe';
const releases = 'https://github.com/wghost/UPKUtils/releases/tag/7.3';

function init(context) {
  const api = context.api;
  require('./localization').register(context);
  const t = (key, replace) => api.translate?.(key, { ns: api.NAMESPACE, replace }) ?? key;
  const root = () => selectors.discoveryByGame(api.getState(), 'xcom')?.path;
  const staging = () => selectors.installPathForGame(api.getState(), 'xcom');
  // The Long War overlay can supply XComEW.exe itself. Check a base DLC package too.
  const hasEW = () => !!root() && [EW,'XEW/XComGame/CookedPCConsole/XComGame.upk']
    .every(file => fs.statSync(path.join(root(),file),{throwIfNoEntry:false})?.isFile());
  async function checkEW() {
    const state = api.getState();
    const profile = selectors.activeProfile(state);
    if (profile?.gameId !== 'xcom' || !root() || hasEW()) return;
    const base = staging();
    if (!base) return;
    const missing = [];
    for (const [id,entry] of Object.entries(profile.modState || {})) {
      const mod = state.persistent.mods?.xcom?.[id];
      if (!entry?.enabled || !mod?.installationPath) continue;
      const dir = path.join(base,mod.installationPath);
      // Inspect installed choices, including pre-upgrade mods and generated UPK scripts.
      if (['XEW','Vortex XCOM/Patches/EW'].some(rel =>
        fs.statSync(path.join(dir,rel),{throwIfNoEntry:false})?.isDirectory())) {
        missing.push(String(mod.attributes?.customFileName || mod.attributes?.name || id).replace(/[\[\]]/g,''));
      }
    }
    if (!missing.length) return;
    return {severity:'warning',allowSuppress:false,description:{
      short:t('Enemy Within is missing or incomplete ({{count}} enabled)', { count: missing.length }),
      long:t('These enabled mods need Enemy Within before deployment or launch.') + '\n' +
        missing.join('\n') + '\n' + t('Install or verify Enemy Within in Steam (DLC 225340) or GOG Complete Pack, then recheck. You can also disable the listed mods.'),
    }};
  }
  for (const event of ['startup','gamemode-activated','profile-did-change','mod-installed','mod-activated','xcom-dlc'])
    context.registerTest('xcom-enemy-within',event,checkEW);
  require('./save-game-manager').registerSaveGamePage(context,require('./save-game-config'));
  const folder = name => path.join(root(), 'Vortex XCOM', name);
  async function ask(title, values, multi = false) {
    const prefix = 'Check author instructions for ';
    const prompt = title.startsWith(prefix)
      ? t('Check author instructions for {{file}}', { file: title.slice(prefix.length) })
      : t(title);
    const choices = values.map((text, i) => ({ id: 'item'+i, text: t(text), value: !multi && i === 0 }));
    const response = await api.showDialog('question', prompt,
      multi ? { checkboxes: choices, text: title.startsWith('Optional') ? t('Select the entries to merge on deployment. Check voice slots for conflicts. Leave an entry clear if already enabled.') : t('Requires UPKUtils 7.3. For Enemy Unknown, use PatcherGUI’s Disable hash check first. Unchecked scripts are skipped.') }
        : { choices }, [{ label: t('Cancel') }, { label: t('Continue') }]);
    if (response.action !== t('Continue')) throw new util.UserCanceled();
    const picked = values.filter((_,i) => response.input?.['item'+i]);
    return multi ? picked : picked[0];
  }
  // Delegate discovery/setup and the installer predicate to the generated extension.
  require('./gdl').default({
    api,
    registerGame(game) {
      game.queryArgs = { steam: [{ id:String(game.details.steamAppId) }], gog: [{ id:String(game.details.gogAppId) }] };
      game.supportedTools = [
        ['xcom-ew','Enemy Within',EW,['-FROMLAUNCHER']],
        ['xcom-patchergui','PatcherGUI','Vortex XCOM/Tools/PatcherGUI/PatcherGUI.exe'],
        ['xcom-texmod','TexMod','Vortex XCOM/TexMod/Texmod.exe'],
        ['xcom-toolboks','XCOM EW ToolBoks','Vortex XCOM/Tools/ToolBoks/XCOM EW ToolBoks 1_6_4.exe'],
        ['xcom-lwmm','Long War Mod Manager','Vortex XCOM/Tools/LWModManager/LWModManager.exe'],
      ].map(([id,name,file,parameters]) => ({ id,name,relative:true,requiredFiles:[file], executable:()=>file,parameters }));
      context.registerGame(game);
    },
    registerInstaller(id, priority, test) {
      context.registerInstaller(id, priority, test, async (files, dir, game, progress, choices, unattended) => {
        if (game === 'xcom' && files.length === 1 && /^Long War EW 1\.0 for PC-88-1-0\.exe$/i.test(files[0])) {
          const setup = path.join(dir, files[0]);
          if (longwar.isSetup(setup)) {
            if (!hasEW() || unattended) return {instructions:[{type:'error',value:'fatal',source:t('Use Long War setup after installing Enemy Within.')}]};
            return longwar.extract(setup, root(), dir, await longwar.resolveExtractor(api,util));
          }
        }
        return installXcom(files, dir, game, { root:root(), ew:hasEW(), ...(!unattended && {
          choose:ask, select:(title, list)=>ask(title,list,true),
        }) });
      });
    },
  });
  context.once(() => {
    const sync = (profileId, deployment) => {
      if (api.getState().persistent.profiles[profileId]?.gameId === 'xcom' && root())
      {
        syncSizes(root(),deployment?.[''] || []);
        api.events.emit('trigger-test-run','xcom-dlc');
      }
    };
    api.onAsync('did-deploy',async (id, deployment)=>sync(id,deployment));
    api.onAsync('did-purge',async id=>sync(id));
  });
  let selectedTools;
  const patches = merger(staging, async () => {
    if (!validTools(selectedTools)) {
      const state = api.getState();
      const profile = selectors.activeProfile(state);
      const mods = state.persistent.mods?.xcom || {};
      const bases = [root(), ...Object.values(mods).filter(mod =>
        profile?.modState?.[mod.id]?.enabled && mod.installationPath
      ).map(mod => path.join(staging(),mod.installationPath))];
      for (const base of bases) {
        for (const relative of ['Tools/PatchUPK','Tools/PatcherGUI/Binaries']) {
          const candidate = path.join(base,'Vortex XCOM',relative);
          if (validTools(candidate)) return candidate;
        }
      }
      const file = await api.selectFile({ title:t('Select PatchUPK.exe from UPKUtils 7.3 (with DecompressLZO.exe)'), properties:['openFile'],
        filters:[{ name:'PatchUPK',extensions:['exe'] }] });
      if (!file) throw new util.UserCanceled();
      if (!validTools(path.dirname(file))) throw Error(t('Select the official UPKUtils 7.3 pair: PatchUPK.exe and DecompressLZO.exe together.'));
      selectedTools = path.dirname(file);
    }
    return selectedTools;
  });
  context.registerMerge(patches.test, patches.merge, '');
  function action(title, fn, priority) {
    context.registerAction('mod-icons',priority,'open-ext',{},title,async () => {
      try { await fn(); }
      catch (err) {
        if (!(err instanceof util.UserCanceled)) api.showErrorNotification(t(title),err,{ allowReport:false });
      }
    }, () => selectors.activeGameId(api.getState()) === 'xcom');
  }
  action('Get UPKUtils 7.3',()=>util.opn(releases),200);
  action('XCOM tools and resources',()=>util.opn(folder('')),201);
  action('Long War setup',async () => {
    const selected = await api.selectFile({ title:t('Choose a trusted Long War, LW 1.1 or Rebalance installer'),
      defaultPath:fs.existsSync(folder('Installers')) ? folder('Installers') : selectors.downloadPathForGame(api.getState(),'xcom'),
      properties:['openFile'], filters:[{name:'Windows setup',extensions:['exe']}] });
    if (!selected || !/\.exe$/i.test(selected)) return;
    if (longwar.isSetup(selected)) {
      if (!hasEW()) throw Error(t('Long War EW 1.0 requires Enemy Within. Install Steam DLC 225340 or GOG Complete Pack.'));
      const answer = await api.showDialog('question',t('Import Long War EW 1.0 into Vortex?'),{
        text:t('Use clean Enemy Within files. Vortex will manage 380 game files and a modified copy of XComEW.exe. Disable and deploy to revert. The setup program will not run. Start a new campaign.'),
      },[{label:t('Cancel')},{label:t('Import')}]);
      if (answer.action === t('Import')) await longwar.start(api,util,selected);
      return;
    }
    const target = hasEW() ? path.join(root(),'XEW') : root();
    const result = await api.showDialog('question',t('Run external installer?'),{
      text: selected + '\n\n' + (hasEW() ? t('Enemy Within folder: ') : t('Only Enemy Unknown detected. EW installers require the DLC. EU Long War requires an older game build. Folder: ')) + target
        + '\n\n' + t('Purge other mods first. Follow the installer’s instructions. This modifies the baseline outside Vortex and disabling the archive will not uninstall it. Do not use LW Mod Manager on Rebalance.'),
    },[{label:t('Cancel')},{label:t('Run setup')}]);
    if (result.action === t('Run setup')) await api.runExecutable(selected,[],{ cwd:path.dirname(selected) });
  },202);
  action('Import XCOM save',async () => {
    const file = await api.selectFile({ title:t('Select a save to copy'),defaultPath:folder('Saves'),properties:['openFile'] });
    if (!file || !/(?:^save\d+$|\.(sav|save|xcomsave)$)/i.test(path.basename(file))) return;
    const games = ['XCOM - Enemy Unknown', ...(hasEW() ? ['XCOM - Enemy Within','XCOM Long War'] : [])];
    const game = await ask('Copy save to which game? Existing saves will not be overwritten.',games);
    if (!games.includes(game)) return;
    const dest = path.join(util.getVortexPath('documents'),'My Games',game,'XComGame','SaveData');
    fs.mkdirSync(dest,{recursive:true});
    fs.copyFileSync(file,path.join(dest,path.basename(file)),fs.constants.COPYFILE_EXCL);
    await util.opn(dest);
  },203);
  return true;
}
module.exports = { default:init };
