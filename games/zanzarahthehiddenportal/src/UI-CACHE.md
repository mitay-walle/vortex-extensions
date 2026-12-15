# ZanZarah UI render cache

Steam build 743506 uses the native UI blitter for menu sheets, fonts and sprites. The extension adds caching automatically during display composition, including the stock display path. It requires no UI artwork package. The optional Studio UI Kit draws independently through GDI+.

- Both DirectDraw and software drawing reuse up to 1,024 clipped draw commands. Matching requires the same atlas origin, source dimensions, destination rectangle, target offset and viewport. A miss runs the original clip function. DirectDraw still draws the current surface on every call.
- Software drawing also caches scaled scanlines and visible spans. Each hit compares the original source bytes. Text, moving artwork and transparent pixels can therefore change without retaining a previous background. Unsupported sizes and overlapping buffers fall back to the original routine.
- The extension adds one 4 KiB executable page and a separate zero-filled 24.5 MiB virtual data section. The cache exists only for the life of the process. Removal verifies the complete patch before restoring the original dispatch. Versions 0.0.18 through 0.0.20 used only the software row cache.

## Rebuilding and verifying

From an x86 Visual Studio developer prompt in this directory, compile with MSVC 14.50 and regenerate the embedded routine.

~~~bat
cl /nologo /c /O2 /GS- /Gy- /Zl /Fo"%TEMP%\zan-ui.obj" ui-cache.cpp
node compile-cache.cjs "%TEMP%\zan-ui.obj"
~~~

The object must contain a single relocation-free text section. When changing the embedded routine or compiler, preserve exact recognition of previous builds in the removal path. Keep release archives for migration tests.

From the extension repository root run the following with a clean Steam executable, the local release folder and Python with Unicorn installed.

~~~powershell
node tools/build.mjs zanzarahthehiddenportal --package
python games/zanzarahthehiddenportal/src/verify-cache.py $env:ZAN_STEAM_ORIGINAL
node_modules/.bin/vitest.cmd run games/zanzarahthehiddenportal
~~~

The emulator compares original and patched drawing, including clipping, source edits, warm cache hits and guard bytes. In-game verification is separate. Check the menu, inventory, dialogs, animated elements and custom UI artwork. On a working DirectDraw path the software row banks can remain empty.
