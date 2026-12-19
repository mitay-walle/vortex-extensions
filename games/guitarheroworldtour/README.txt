Guitar Hero World Tour • Vortex • 0.2.0

RU

Установка
1. Сначала установи и запусти GHWT: Definitive Edition. https://ghwt.de/downloads
2. Перетащи ZIP расширения в Extensions в Vortex. Перезапусти Vortex.
3. Games → Guitar Hero World Tour → Manage. Если игра не найдена, укажи каталог с DATA
   и GHWT_Definitive.exe, GHWTDE.exe или GHWT.exe вместе с AWL.dll либо GHWTDE.dll.
   Для другого пути можно задать переменную среды GHWTDE_HOME и перезапустить Vortex.
4. На вкладке Mods выбери Install From File, укажи архив мода, включи его и нажми Deploy Mods.
5. В игре проверь Options → Installed Mods и вкладку Errored. Замены базовых файлов
   и нативные плагины могут не отображаться в этом меню.

Обновление с 0.1.0
Перед сменой версии закрой игру, сохрани копию вручную изменённых файлов и выполни Purge Mods.
Установи расширение, перезапусти Vortex. Обычные моды остаются в DATA/MODS.
Переустанови из исходных архивов ранее неверно распознанные замены и смешанные наборы.
Старые инструкции установки Vortex автоматически не пересчитывает. Затем выполни Deploy Mods.

Что куда устанавливается
• Персонажи, инструменты, песни, сцены, дорожки, категории, музыка меню и скрипты → DATA/MODS.
• Замены моделей → DATA/MODELS/WTDE/DRUMS или MIC. Видео → DATA/MOVIES/BIK.
• Аудиозамены → DATA/MUSIC. Пакеты интерфейса → DATA/PAK.
• Готовая структура DATA сохраняется. Смешанные архивы используют тип GHWT:DE — Game root.
• DLL, ASI, ReShade и пресеты могут устанавливаться в корень игры.
  Устанавливай исполняемый код только из доверенных источников. Проверка имён не проверяет безопасность.
  При совпадении имени DLL загрузчика выбери «Нет», чтобы оставить текущий файл.
  Сравнение выполняется с файлами на диске при установке. Учитывай также конфликты в самом Vortex.
• Для неоднозначных файлов выбери каталог по инструкции автора. Если предлагаются варианты,
  выбери один комплект. Распознаются типовые названия вариантов, не все названия авторов.
• Не меняй вручную тип установки. Не совмещай моды разных типов, заменяющие один и тот же файл.
  Не смешивай ручную установку и установку Vortex в одну папку мода.

Ограничения
GHWT:DE, GHSDK, ASI Loader и ReShade отдельно не скачиваются. Требуемые зависимости
установи согласно инструкции автора. Для некоторых модов нужно выбрать персонажа, указать
Highway в character.ini, изменить PreferredDrummer в GHWTDE.ini или перекомпилировать скрипт.
Допускается один активный набор музыки меню. После развёртывания выполняется проверка menumusic.ini.
Устанавливай вложенные архивы по отдельности. Установщики EXE и замена ядра GHWT:DE не поддерживаются.
При длине пути от 180 символов выводится предупреждение, от 260 установка отменяется.
Выбор варианта, установка нативного кода и другие запросы требуют интерактивного режима.
Справка https://ghwt.de/wiki/#/wtde/installing_mods

EN

Install and launch GHWT: Definitive Edition first. Drop the extension ZIP into Vortex Extensions
and restart. Manage Guitar Hero World Tour and select the directory containing DATA and the game
executable. GHWTDE_HOME is an optional discovery hint. Use Mods → Install From File, enable and deploy.
Check Options → Installed Mods in-game. Native plugins and file replacements may not appear in that menu.

When upgrading, close the game, back up manual changes and purge before updating. Reinstall any
misrouted packages from their original archives. Deploy again. Normal content stays under DATA/MODS.
Mixed archives, DATA replacements, plugins and presets use a separate game-root mod type.
Do not override the mod type or let two deployment types manage the same file.
Choose the destination or variant according to the mod author's instructions. Only install trusted plugins.
Choose No at the loader replacement prompt to keep an existing DLL. The check sees deployed files only.
The extension does not fetch dependencies, compile scripts or edit your existing game settings.
Only one menu music pack should be enabled. Install nested archives separately.
Interactive decisions cannot be made during unattended installs. Executable installers are unsupported.
