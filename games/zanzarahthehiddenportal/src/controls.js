'use strict';
// Steam 743506 only. See resolution.inspect for the normalized image fingerprints.
// Fixed 12-byte ASCII labels in unused .rdata padding, including a trailing NUL.
// Keyboard offsets are DirectInput scan codes. Mouse buttons use DIMOUSESTATE2.
function names() {
  const keys = {
    1:'Esc',12:'-',13:'=',14:'Backspace',15:'Tab',26:'[',27:']',28:'Enter',29:'Left Ctrl',
    39:';',40:"'",41:'\x60',42:'Left Shift',43:'\\',51:',',52:'.',53:'/',54:'Right Shift',
    55:'Num *',56:'Left Alt',57:'Space',58:'Caps Lock',69:'Num Lock',70:'Scroll Lock',
    74:'Num -',78:'Num +',83:'Num .',86:'OEM 102',87:'F11',88:'F12',100:'F13',101:'F14',102:'F15',
    156:'Num Enter',157:'Right Ctrl',181:'Num /',183:'Print Scr',184:'Right Alt',197:'Pause',
    199:'Home',200:'Up Arrow',201:'PgUp',203:'Left Arrow',205:'Right Arrow',207:'End',
    208:'Down Arrow',209:'PgDn',210:'Insert',211:'Delete',219:'Left Win',220:'Right Win',221:'Menu',
  };
  for (const [first,row] of [[2,'1234567890'],[16,'QWERTYUIOP'],[30,'ASDFGHJKL'],[44,'ZXCVBNM']])
    [...row].forEach((letter,i) => keys[first+i] = letter);
  [82,79,80,81,75,76,77,71,72,73].forEach((key,i) => keys[key] = 'Num ' + i);
  for (let i=0; i<10; i++) keys[59+i] = 'F' + (i+1);
  ['Mouse Left','Mouse Right','Mouse Mid','Mouse 4','Mouse 5','Mouse 6','Mouse 7','Mouse 8']
    .forEach((name,i) => keys[268+i] = name);
  keys[256] = 'Mouse X';
  keys[260] = 'Mouse Y';
  keys[264] = 'Mouse Wheel';
  const bytes = Buffer.alloc(276*12);
  for (const [id,label] of Object.entries(keys)) bytes.write(label,Number(id)*12,11,'ascii');
  return bytes;
}

// Replace only the label lookup in the game's binding formatter. Keep the
// existing undefined and ID fallback branches, string copy and epilogue.
// EAX=device, [EDI+8]=offset, [EBP+12]=output. 0x417ce1 formats unknown IDs.
const labels = [
  [0x280, Buffer.from('f0de0100','hex')], // .rdata virtual size through the last label
  [0x1c2200, names()],
  [0x17c59, Buffer.from([
    '8b5d0c8b570885c07415',               // keyboard goes directly to scan-code bounds check
    '83f801757990909083fa137771',         // mouse axes and buttons 0..19
    '81c200010000eb0881faff0000007761',   // map to 256..275, reject keys above 255
    '6bd20c81c200225c00803a007453',       // table + 12 * index, reject empty labels
    '5253e8cbd3110083c408eb6b',           // game string copy, return success
  ].join(''),'hex')],
];
// Steam 743506 has space at the ends of .text and .data1. Extend their virtual
// sizes within existing alignment. Reuse the game's control constructors,
// destructor paths and menu lifetime. Keep Amy Y independent of the native Mouse Inversion field.
// 0x61fa50 = current control ID, +4 = Amy Y flag, +8 = caption.
const previousMenu = [
  [0x230,'902f1a00'], [0x2d0,'602a0000'],
  [0x1f0a58,'416d79205900'],
  // Begin with the standard inversion control (ID 6020).
  [0x3f93f, 'e85c451600909090'],
  [0x1a3ea0, 'c70550fa6100206000008b45bc055e010000c3'],
  // Reuse the original label constructor for the Amy Y caption.
  [0x3f971, 'e93d451600909090'],
  [0x1a3eb3, '803d50fa610021740d8d4dace87790eeffe9b0bae9ffbe58fa6100e9afbae9ff'],
  // Place the extra checkbox 20 pixels left of its label.
  [0x3fa0d, 'e9c144160090'],
  [0x1a3ed3, '803d50fa610021740b8345e4126a64e92cbbe9ff836dc0146a64e921bbe9ff'],
  // Pass the current control ID and parent to the native checkbox.
  [0x3fac3, 'e92a441600909090'],
  [0x1a3ef2, 'ff3550fa6100ff75c8e9cbbbe9ff'],
  // Read session inversion for 6021 and restore the original x before Presets.
  [0x3fae9, 'e91244160090'],
  [0x1a3f00, '803d50fa610021740b8b8310010000e9dbbbe9ff836dc03c8b4dc86821600000e84447edff85c074098a0d54fa61008848058b45bc0590010000e9f0bbe9ff'],
  // After 6020, repeat the native label and checkbox path on the same row.
  [0x3fb27, 'e913441600909090'],
  [0x1a3f3f, 'ff0550fa61008345c050e909bae9ff'],
  // Handle only ID 6021. Other controls use the existing switch.
  [0x422ee, 'e95b1c1600'],
  [0x1a3f4e, '3d21600000740a05ff9fffffe994e3e9ff8d4e1c50e80147edff85c07410803554fa6100018a0d54fa6100884805e91deae9ff'],
  // Amy only. Negate the native multiplier when the extra checkbox is checked.
  [0x2b47b, 'e8018b1700'],
  [0x1a3f81, 'd9410c803d54fa6100007402d9e0c3'],
].map(([pos,hex]) => [pos,Buffer.from(hex,'hex')]);
// Keep the previous layout recognizable for migration from the original Amy Y patch.
const menu = previousMenu.filter(([p]) => ![0x230,0x2d0,0x1f0a58,0x1a3f3f,0x1a3f00].includes(p));
menu.push(
  [0x230,Buffer.from('c92f1a00','hex')],
  [0x2d0,Buffer.from('702a0000','hex')],
  [0x1f0a58,Buffer.from('Invert Amy Y\0','ascii')],
  // Place the label at x+56 and its checkbox at x+36. Restore x before Presets.
  ...previousMenu.filter(([p])=>p===0x1a3f3f || p===0x1a3f00).map(([p,data])=>{
    const code = Buffer.from(data);
    code[p===0x1a3f3f ? 9 : 23] = p===0x1a3f3f ? 56 : 36;
    return [p,code];
  }),
);

// The previous build scaled every background at the shared bitmap draw.
// Recognize that exact layout for migration, including the old section size.
const previousBackdrop = [
  [0x4dd09,Buffer.from('e982621500','hex')],
  [0x1a3f90,Buffer.from([
    '8b51188b0985c9742f51',                // Skip empty backgrounds, save bitmap.
    'ffb214090000ffb2100900006a006a00',    // Destination rectangle on stack.
    '89e06a0050ff31',                     // Raster, rectangle, zero (black).
    'e8ca3ff6ff',                         // 507f80 clears the entire current target.
    'e8b542f6ff',                         // 508270 draws the scaled background.
    '83c41c5985c07505e9d7f9fbffc3',       // Restore stack and fallback to 56399f.
  ].join(''),'hex')],
];
const previousLayout = [...menu,...previousBackdrop];
const backdrop = [
  // The prelude has independent navigation. Only its artwork fills the viewport.
  [0x28280,Buffer.from('e80bbd1700','hex')],
  previousBackdrop[1],
  // Interactive screens have slots painted into the bitmap. Clear to black,
  // then tail-call the original draw with its original owner and coordinates.
  [0x3b82d,Buffer.from('e89e871600','hex')],
  [0x42ac9,Buffer.from('e802151600','hex')],
  [0x1a3fd0,Buffer.from('516a006a006a00e8a43ff6ff83c40c59e9249deaff','hex')],
];
const layout = [...menu.filter(([p])=>p!==0x230),[0x230,Buffer.from('e52f1a00','hex')],...backdrop];
const legacy = [[0x2b47b, Buffer.from('d9410cd9e0','hex')]];
const flag = 0x1f0a54;

// Keep the legacy menu bytes identifiable for upgrades. Replace only reads
// of the Amy flag in that menu and the exploration input handler.
const preferenceHooks = [
  [0x1a3f29,'e8d201000090'], // checkbox initialization
  [0x1a3f73,'e8a801000090'], // after toggle, before updating the checkmark
  [0x1a3f81,'e9ba010000'],   // look input even without opening settings
].map(([pos,hex])=>[pos,Buffer.from(hex,'hex')]);
const preference = [
  [0x258,Buffer.from('80020000','hex')], // _rwcseg virtual size, within existing RX padding
  [0x1a4100,Buffer.from('e85b0000008a0d54fa6100c3','hex')],
  [0x1a4120,Buffer.from('60bd01000000e855000000618a0d54fa6100c3','hex')],
  [0x1a4140,Buffer.from('e81b000000d9410c803d54fa6100007402d9e0c3','hex')],
  // Load at most once per process. 61fa55 is the byte beside the Amy flag.
  [0x1a4160,Buffer.from('803d55fa6100007510c60555fa6100016031ede80800000061c3','hex')],
  // EBP = 0 load, 1 save. Preserve callers' registers using pushad above.
  [0x1a4180,Buffer.from([
    '81ec4001000089e76804010000576a00ff1508525a00', // GetModuleFileNameA
    '83f80b0f829d0000003def0000000f8792000000', // require room for suffix
    '8d5407f6807aff5c0f8584000000', // verify slash before zanthp.exe
    '6a206860425a0052ff15e4515a00', // lstrcpynA
    '6a0068800000026a036a006a016800000080', // open existing for read
    '85ed740fc7042400000040c744240c04000000', // OPEN_ALWAYS for write
    '57ff158c515a0083f8ff744589c6', // CreateFileA, retain session value on error
    '6a008d4704506a01575685ed7411', // one byte, synchronous
    'a054fa610004308807ff159c515a00eb1d', // WriteFile ASCII 0 or 1
    'ff15a0515a0085c07413837f0401750d', // ReadFile, check byte count
    '8a072c303c017705a254fa6100', // ignore invalid values
    '56ff1538525a0081c440010000c3', // CloseHandle, release local storage
  ].join(''),'hex')],
  [0x1a4260,Buffer.from('..\\Configs\\InvertAmyY.cfg\0','ascii')],
];
const persistentLayout = [...layout.map(([pos,data])=>{
  const code = Buffer.from(data);
  for (const [at,hook] of preferenceHooks) {
    if (at>=pos && at+hook.length<=pos+code.length) hook.copy(code,at-pos);
  }
  return [pos,code];
}),...preference];

// Steam 743506 display profile, independently applied alongside Amy Y.
// https://github.com/MaximBigun/Zanzarah-Steam-Fixer-Path/tree/28a6f0af3053c79d5a6b2c2903ad404bb9f4f817
const focus = [[0x34ef, Buffer.from('c60521f45e0000','hex')]];
const hud = [
  [0x1a5fcc,0.75], [0x1a60ac,0.65], [0x1a6e6c,0.71], [0x1a7278,0.72],
  [0x1a727c,0.68], [0x1a7290,0.725], [0x1a7294,0.685], [0x1a72ac,0.69],
].map(([pos,scale]) => {
  const data = Buffer.alloc(4);
  data.writeFloatLE(scale * (4/3) / (16/9));
  return [pos,data];
});

// Steam 743506 shares the HUD's 0.75 with the flare fade and atlas V origin.
// Redirect just those three operands to an unchanged 0.75 in .rdata.
const flareReads = [[0x174887,'d81d'],[0x1748a3,'d825'],[0x174975,'d905']]
  .map(([at,op]) => [at,Buffer.from(op+'08655a00','hex')]);

// Steam 743506 only. The FOV section has one mapped page, with the original
// FOV routine in its first 256 bytes. Extend its virtual size within that page.
// Offsets in this block are relative to VA 640000, file offset 211000.
const uiCode = Buffer.alloc(0x200);
// Set the active viewport for this draw only and forward to the black underlay.
uiCode.write([
  '8b4118',           // mov eax, dword ptr [ecx + 0x18]
  'a368fa6100',       // mov dword ptr [0x61fa68], eax
  'e9c33ef6ff',       // jmp 0x5a3fd0
].join(''), 0x0, 'hex');
// Draw the software cursor before releasing the viewport.
uiCode.write([
  'e82022deff',       // call 0x422345
  'c70568fa610000000000',// mov dword ptr [0x61fa68], 0
  'c3',               // ret
].join(''), 0x20, 'hex');
// After native cursor input, inverse-map settings coordinates before hit tests and dragging.
uiCode.write([
  'ff742404',         // push dword ptr [esp + 4]
  'e86022deff',       // call 0x4223a9
  '813eac645a00',     // cmp dword ptr [esi], 0x5a64ac
  '753e',             // jne 0x64018f
  '83be0001000001',   // cmp dword ptr [esi + 0x100], 1
  '7735',             // ja 0x64018f
  '8b4e48',           // mov ecx, dword ptr [esi + 0x48]
  '8b8110090000',     // mov eax, dword ptr [ecx + 0x910]
  'd1e8',             // shr eax, 1
  '8b9114090000',     // mov edx, dword ptr [ecx + 0x914]
  '85d2',             // test edx, edx
  '7e20',             // jle 0x64018f
  '53',               // push ebx
  '89d3',             // mov ebx, edx
  '89c1',             // mov ecx, eax
  '8b465c',           // mov eax, dword ptr [esi + 0x5c]
  'e816000000',       // call 0x640192
  '89465c',           // mov dword ptr [esi + 0x5c], eax
  '89d9',             // mov ecx, ebx
  'd1e9',             // shr ecx, 1
  '8b4660',           // mov eax, dword ptr [esi + 0x60]
  'e807000000',       // call 0x640192
  '894660',           // mov dword ptr [esi + 0x60], eax
  '5b',               // pop ebx
  'c20400',           // ret 4
  '29c8',             // sub eax, ecx
  '01d8',             // add eax, ebx
  '69c0e0010000',     // imul eax, eax, 0x1e0
  '99',               // cdq
  'f7fb',             // idiv ebx
  '2de0010000',       // sub eax, 0x1e0
  '01c8',             // add eax, ecx
  'c3',               // ret
].join(''), 0x40, 'hex');
// Scale both edges of each raster around the viewport center. Native draw outside settings.
uiCode.write([
  'a168fa6100',       // mov eax, dword ptr [0x61fa68]
  '85c0',             // test eax, eax
  '7475',             // je 0x64027e
  '83b81409000000',   // cmp dword ptr [eax + 0x914], 0
  '7e6c',             // jle 0x64027e
  '55',               // push ebp
  '89e5',             // mov ebp, esp
  '83ec10',           // sub esp, 0x10
  '56',               // push esi
  '57',               // push edi
  '53',               // push ebx
  '8b9814090000',     // mov ebx, dword ptr [eax + 0x914]
  '8bb810090000',     // mov edi, dword ptr [eax + 0x910]
  'd1ef',             // shr edi, 1
  '8b7508',           // mov esi, dword ptr [ebp + 8]
  '8b450c',           // mov eax, dword ptr [ebp + 0xc]
  'e84f000000',       // call 0x640283
  '8945f0',           // mov dword ptr [ebp - 0x10], eax
  '8b450c',           // mov eax, dword ptr [ebp + 0xc]
  '03460c',           // add eax, dword ptr [esi + 0xc]
  'e841000000',       // call 0x640283
  '2b45f0',           // sub eax, dword ptr [ebp - 0x10]
  '8945f8',           // mov dword ptr [ebp - 8], eax
  '89df',             // mov edi, ebx
  'd1ef',             // shr edi, 1
  '8b4510',           // mov eax, dword ptr [ebp + 0x10]
  'e82f000000',       // call 0x640283
  '8945f4',           // mov dword ptr [ebp - 0xc], eax
  '8b4510',           // mov eax, dword ptr [ebp + 0x10]
  '034610',           // add eax, dword ptr [esi + 0x10]
  'e821000000',       // call 0x640283
  '2b45f4',           // sub eax, dword ptr [ebp - 0xc]
  '8945fc',           // mov dword ptr [ebp - 4], eax
  '8d45f0',           // lea eax, [ebp - 0x10]
  '6a00',             // push 0
  '50',               // push eax
  '56',               // push esi
  'e8fc7fecff',       // call 0x508270
  '83c40c',           // add esp, 0xc
  '89f0',             // mov eax, esi
  '5b',               // pop ebx
  '5f',               // pop edi
  '5e',               // pop esi
  'c9',               // leave
  'c3',               // ret
  'e97da5eaff',       // jmp 0x4ea800
  '29f8',             // sub eax, edi
  '05e0010000',       // add eax, 0x1e0
  '0fafc3',           // imul eax, ebx
  '05f0000000',       // add eax, 0xf0
  '99',               // cdq
  'b9e0010000',       // mov ecx, 0x1e0
  'f7f9',             // idiv ecx
  '29d8',             // sub eax, ebx
  '01f8',             // add eax, edi
  'c3',               // ret
].join(''), 0x100, 'hex');
// Control Configuration calls ShowCursor(1) on every update after hit testing.
// While visible, keep the same input sample as the particles and hit tests.
// When returning from key capture, restore visibility and map the fresh sample.
const previousUiCode = Buffer.from(uiCode);
uiCode.write([
  '803900',           // cmp byte ptr [ecx], 0
  '7403',             // je show
  'c20400',           // ret 4
  'ff742404',         // show: push [esp + 4]
  'e84e20deff',       // call 4222ff
  'e993feffff',       // jmp 640149 (shared inverse transform)
].join(''), 0x1a0, 'hex');
// The cursor bitmap is the only 55d5b1 call returning to 422379. Keep its
// scaled size but use the particle emitter's screen-space tip (55ecf5)
// instead of quantizing the hotspot through 480 logical rows.
const emitterUiCode = Buffer.from(uiCode);
emitterUiCode.write('e84c000000',0x16f,'hex'); // call 6402c0
emitterUiCode.write([
  '817d04f6d55500751e', // raster caller is the single-sprite renderer
  '817d20792342007515', // sprite caller is the cursor draw
  'a1447d5f0085c0740c', // emitter, if initialized
  'd94064db5df0',       // screen X -> rectangle left
  'd94068db5df4',       // screen Y -> rectangle top
  'e9847fecff',         // jmp 508270
].join(''),0x1c0,'hex');
// Keep the entire cursor pass in native screen pixels, including the particles.
// Store the original signed screen point before computing logical hit coordinates.
// 61fa6c..6f is the last four bytes of our data extension.
uiCode.fill(0,0x20,0x30);
uiCode.write('e99b010000',0x20,'hex'); // native pointer draw at 6402c0
uiCode.write('eb65909090909090',0x49,'hex'); // visit 6401b0 before inverse
uiCode.write([
  '813eac645a0075d7', // skip other screens
  '668b465c66a36cfa6100', // screen X
  '668b466066a36efa6100', // screen Y
  'eb83', // resume at 640151
].join(''),0xb0,'hex');
uiCode.write([
  '31c0870568fa610085c00f847520deff', // clear scaling, native path for inactive views
  '5689ceff7618ff761c',              // preserve logical X/Y
  '0fbf056cfa6100894618',            // use physical X
  '0fbf056efa610089461c',            // use physical Y
  'e85320deff',                      // native particle and pointer draw
  '8f461c8f46185ec3',                // restore logical X/Y and return
].join(''),0x1c0,'hex');
function callAt(offset, target) {
  const data = Buffer.alloc(5);
  data[0] = 0xe8;
  data.writeInt32LE(target - (0x400000 + offset + 5),1);
  return data;
}
// Steam 743506. Replace the mouse press query only at menu dispatch sites.
// Every destination is an existing button ID, sent through its native switch.
// Never turn an arbitrary empty hit into a click on the main menu or in combat.
const backSites = [
  // query, control ID, owner register (push esi unless specified)
  [0x3247c,1],          // map
  [0x422d2,0x6005],     // controls and audio/video, after key capture
  [0x53055,0x9053],     // game options, cancel
  [0x55ed4,0x7004], [0x56c43,0x7004,0x53], [0x574df,0x7004], // multiplayer Back
  [0x59091,0x3005],     // join/create
  [0x5d806,0x5101],     // fairy name, cancel
  [0x5e105,0x5001],     // rune picker
  [0x5f4c5,0x4001],     // credits
  [0x604bc,0x3005,0x53],// save slots
  [0x6e410,0x6300,0x53],// pause
  [0x6ed93,0x6200], [0x70488,0x6100], [0x74715,0x300], // exploration tabs
];
const backCode = Buffer.from([
  '608b7424208b7c242489cbe8e12ce6ff8844241c', // preserve native left press
  '8b4b046a006a016a006a0089e2528d54241052', // DirectInput keyboard, DIK_ESCAPE
  'e83e36e7ff83c4108038007570', // 417a6a press edge, never repeat on hold
  '807c241c000f84c3000000837e18000f85b9000000', // leave existing hits alone
  '8b46048b88100900008b9014090000d1f9d1fa', // viewport center
  '8b465c8b5e6029c829d3b980020000bae0010000', // native cursor after UI inverse map
  '81ff01510000740881ff015000007510', // smaller dialogs use their actual bitmap
  '8baeb400000085ed74788b4d0c8b5510',
  '89cdd1fd01e839c8730a89d5d1fd01eb39d3725e', // half-open centered rectangle
  '81ff00630000751083be6801000000742fbf05630000eb28', // quit prompt -> No
  '817c2428c1044600751e83bed4000000007407bf09300000eb0e', // delete -> Cancel
  '83bec8000000007405bf06300000', // launch -> Cancel
  '8d4e1c57e87c41edff85c0741180780c00740b', // require a visible native button
  '897e14894618c644241c016183c408c3', // update hit ID and pointer together
].join(''),'hex');
const navigationLayout = [
  ...persistentLayout.filter(([pos])=>pos!==0x258),
  [0x258,Buffer.from('10050000','hex')], // _rwcseg, within original RX page
  [0x1a4400,backCode],
];
backSites.forEach(([site,id,owner=0x56],index)=>{
  const at=0x1a4300+index*12;
  const entry=Buffer.from([0x68,0,0,0,0,owner,0xe9,0,0,0,0]);
  entry.writeUInt32LE(id,1);
  entry.writeInt32LE(0x1a4400-at-entry.length,7);
  navigationLayout.push([site,callAt(site,0x400000+at)],[at,entry]);
});

// Startup Menu (dialog 123). Let WM_INITDIALOG finish populating devices,
// tabs and saved settings. After SetFocus, activate only the native Start
// button (EBX=1198). Shift leaves the dialog available for configuration.
// No synthetic keyboard input, external window lookup or translated strings.
const launchLayout = [
  ...navigationLayout.filter(([pos])=>pos!==0x258),
  [0x258,Buffer.from('40050000','hex')],
  [0x11078,Buffer.from('e99334190090','hex')],
  [0x1a4510,Buffer.from([
    '6a10ff1510535a006685c07816', // GetAsyncKeyState(VK_SHIFT), high bit
    '53ff7508ffd685c0740c',       // GetDlgItem(dialog,Start), leave open if absent
    '6a006a0068f500000050ffd7',   // SendMessageA(Start,BM_CLICK,0,0)
    '5f31c05ee950cbe6ff',         // original return through 41108c
  ].join(''),'hex')],
];

// Additional F press only for Amy and the two world interaction checks.
// Keep the original Use/Magic binding, battle input and Q/E selection intact.
// Skip the shortcut when input is disabled or F already has a custom binding.
const interact = [
  ...[0x280a8,0x2814f,0x2b40b].map(pos=>[pos,callAt(pos,0x5a4280)]),
  [0x1a4280,Buffer.from([
    '51ff742408e80f2ee6ff5984c07544', // check configured slot 6 first
    '80791000743e83790c1d7538',       // input enabled, 29 native bindings
    '8b51086a1d58833a007506837a0821742a83c20c4875ef', // scan keyboard conflicts
    '8b49046a006a216a006a0089e2528d54241052', // keyboard, DIK_F
    'e8a037e7ff83c4108038000f97c0c2040030c0c20400', // native press edge, ret 4
  ].join(''),'hex')],
];

// Advance the Next screen after the native intro-ready check and first draw
// setup. Use its own cursor cleanup and fade completion (state 0x0e).
// Main menu End (3004) requests the same state as credits End (4000).
const skipScreens = [
  [0x62475,Buffer.from('5beb17','hex')], // pop ebx, jump to 46248f
  [0x6249a,Buffer.from('01000000','hex')], // one millisecond transition
  [0x61bf3,Buffer.from([0x0f])], // bypass exit credits only
];

// During an evolution the physical notification strip passes a negative
// horizontal offset in the shared viewport slot. Only positive values are
// viewport pointers on this 32-bit Steam build. Zero and offsets draw natively.
const legacyViewportCode=Buffer.from(uiCode);
uiCode[0x107]=0x7e; // jle 0x64027e after test eax,eax
const previousUiCalls = [
  [0x42ac9,0x5a3fd0,0x640100], [0x42ad9,0x422345,0x640120],
  [0x4318f,0x4223a9,0x640140],
  ...[0x15d5f1,0x15dc6d,0x1639b6].map(pos=>[pos,0x4ea800,0x640200]),
];
const uiCalls = [...previousUiCalls, [0x422c2,0x4222ff,0x6402a0]];
function scaleSettings(image, restore) {
  if (image.length < 0x212000 || image.toString('ascii',0x318,0x31f) !== '.fovfix' ||
      image.readUInt32LE(0x324)!==0x240000 || image.readUInt32LE(0x32c)!==0x211000 ||
      image.readUInt32LE(0x320)!==(restore ? 0x300 : 0x100)) return;
  const region = image.subarray(0x211100,0x211300);
  const previous = restore && region.equals(previousUiCode);
  const calls = previous ? previousUiCalls : uiCalls;
  const emitter = restore && region.equals(emitterUiCode);
  if ((!previous && !emitter && !region.equals(restore ? uiCode : Buffer.alloc(uiCode.length))) ||
      !calls.every(([p,old,next])=>image.subarray(p,p+5).equals(callAt(p,restore ? next : old)))) return;
  for (const [p,old,next] of calls) callAt(p,restore ? old : next).copy(image,p);
  image.writeUInt32LE(restore ? 0x100 : 0x300,0x320);
  if (restore) region.fill(0);
  else uiCode.copy(region);
}

// Amy's exploration camera (vtable 5a6034) normalizes its direction at
// 431968. Keep the same radius on all axes for the obstruction probe and the
// resolved camera position. Remove only the two extra x87 vertical multiplies.
// Keep pitch limits, pivot height, obstruction distance, ground limit and easing.
// Both axes use the same smoothing, speed, and +/-20 clamp in 42a400.
// Yaw uses 15 degrees per unit at 431bdb. Pitch accumulates radians at
// 4318d8. Reuse space after the skipped pitch threshold for the conversion.
const pitchGain = Buffer.alloc(4);
pitchGain.writeFloatLE(15 * Math.PI / 180);
const equalAxes = [
  [0x2b484,Buffer.from('d95e14eb53','hex')], // store signed Y, bypass +/-2 and x0.7
  [0x31b8c,Buffer.from('eb38','hex')],       // skip second +/-0.5 dead zone
  [0x31b90,pitchGain],
  [0x31c18,Buffer.from('d80d901b4300','hex')], // fmul [431b90]
];
const orbit = [
  [0x31996,Buffer.alloc(6,0x90)], // fmul [5a54fc] (0.5)
  [0x31b21,Buffer.alloc(6,0x90)], // fmul [5a5b84] (0.2)
];

// Steam default binding constructor (406c6d). Slots 2/3 are right/left,
// 18/19 are next/previous. DirectInput mouse button offsets start at 12.
const defaults = [
  [0,0x6ce7,0xc8,0x11], [1,0x6d02,0xd0,0x1f],
  [2,0x6cb2,0xcd,0x20], [3,0x6ccd,0xcb,0x1e],
  [7,0x6f81,14,13], [8,0x6fa0,13,0x39],
  [18,0x6dda,0xd1,0x12], [19,0x6df5,0xc9,0x10],
];
const preset = defaults.map(([,pos,,key])=>[pos,Buffer.from([key])]);
// Control 6015 (Change Spell) reads slot 7, 6016 (Jump/Fly) reads slot 8.
preset.push([0x6f96,Buffer.from([0])]); // Slot 8 switches to keyboard.
const previousPreset = defaults.filter(([slot])=>slot!==8)
  .map(([slot,pos,,key])=>[pos,Buffer.from([slot===7 ? 0x39 : key])]);
previousPreset.push([0x6f77,Buffer.from([0])]);

function modernBindings(bytes, repair=false) {
  const marker = Buffer.from('[ConfigInputBindings]');
  const start = bytes.indexOf(marker);
  const base = start + marker.length + 4;
  const end = base + 29*12;
  if (start<4 || bytes.length < end+20 || bytes.readUInt32LE(start-4)!==marker.length ||
      bytes.readUInt32LE(base-4)!==29 || bytes.readUInt32LE(end)!==16 ||
      bytes.toString('latin1',end+4,end+20)!=='[ConfigInputEnd]') return;
  const matches = (slot,device,key) => {
    const pos = base+slot*12;
    return bytes.readUInt32LE(pos)===device && bytes.readUInt32LE(pos+4)===0 &&
      bytes.readUInt32LE(pos+8)===key;
  };
  if (!matches(6,1,12)) return;
  if (repair) {
    if (!defaults.every(([slot,,,key]) => {
      if (slot===7) return matches(7,0,0x39);
      if (slot===8) return matches(8,1,13);
      return matches(slot,0,key);
    })) return;
  } else {
    if (!defaults.every(([slot,,old])=>matches(slot,slot===7 || slot===8 ? 1 : 0,old))) return;
    for (let slot=0;slot<29;slot++) {
      if (defaults.some(([id,,,key])=>id!==7 && matches(slot,0,key))) return;
    }
  }
  const out = Buffer.from(bytes);
  for (const [slot,,,key] of defaults) {
    out.writeUInt32LE(slot===7 ? 1 : 0,base+slot*12);
    out.writeUInt32LE(key,base+slot*12+8);
  }
  return out;
}

// Optional Overhaul for Steam 743506. The UI renderer and its data remain
// installed independently. Use the same one-byte preference routine as Amy Y,
// with its own path, flag (61fa56) and one-shot startup state (61fa57).
const display = [...layout.filter(([p])=>p===0x230 || p===0x2d0),...backdrop];
const slotPreference = Buffer.from(preference.find(([p])=>p===0x1a4180)[1]);
slotPreference.writeUInt32LE(0x5a4880,0x3b);
for (const offset of [0x88,0xb1]) slotPreference.writeUInt32LE(0x61fa56,offset);
const redirects = new Map([
  [0x3f971,0x5a4540], [0x3fa0d,0x5a4560], [0x3fae9,0x5a4580],
  [0x422ee,0x5a45e0], [0x604bc,0x5a4700],
]);
function jumpAt(pos,target) {
  const branch=callAt(pos,target);
  branch[0]=0xe9;
  return branch;
}
const startupLayout = [
  ...launchLayout.map(([p,data])=>{
    if (p===0x258) return [p,Buffer.from('e0080000','hex')];
    if (!redirects.has(p)) return [p,data];
    const branch=Buffer.from(data);
    branch.writeInt32LE(redirects.get(p)-0x400005-p,1);
    return [p,branch];
  }),
  [0x3fb2f,jumpAt(0x3fb2f,0x5a45c0)],
  [0x61bcb,callAt(0x61bcb,0x5a4620)],
  // Pause 6302 (xPrg) goes directly to the native save-and-exit path.
  // Leave xGam (6301), the main menu and all other confirmation IDs alone.
  [0x6e547,Buffer.from('00e54600','hex')],
  // Repeat the checkbox constructor below Amy Y, ID 6091. Restore the
  // original x and y before constructing Presets. Save on each toggle.
  [0x1a4540,Buffer.from('803d50fa6100910f8566f9ffffbea0485a00e92bb4e9ff','hex')],
  [0x1a4560,Buffer.from('803d50fa6100910f8566f9ffffe975f9ffff','hex')],
  [0x1a4580,Buffer.from('803d50fa6100910f8573f9ffff8b4dc86891600000e8cf40edff85c074098a0d56fa61008848058b45bc059001000068b157ef41e97bb5e9ff','hex')],
  [0x1a45c0,Buffer.from('c60550fa6100918345c0148345e410e983b3e9ff','hex')],
  [0x1a45e0,Buffer.from('3d916000000f8563f9ffff8d4e1c50e87540edff85c00f84a2e3e9ff803556fa61000160bd01000000e892010000618a0d56fa6100e95ff9ffff','hex')],
  // Main menu input: run once, honour Ctrl, check Save/_0000.dat for
  // the Funatics signature before requesting the normal slot screen (5).
  [0x1a4620,Buffer.from([
    '803d57fa6100000f85c42ae6ffc60557fa6100016031ede864010000803d56fa6100010f858b000000',
    '6a11ff1510535a006685c0787e6a0068800000006a036a006a01680000008068c0485a00ff158c515a0083f8ff745c',
    '89c783ec1089e36a008d430c506a0c5357ff15a0515a0089c557ff1538525a0085ed7435837b0c0c752f833b',
    '08752a817b0446756e617521817b0874696373751883c410c60557fa61000261c786b00000000500000031c0c383c41061e9172ae6ff',
  ].join(''),'hex')],
  // Slot screen input: consume the request before calling the native slot
  // lookup. Follow 461063's existing-save branch only, never New Game.
  // Return to main (14) if the native slot record is missing or empty.
  [0x1a4700,Buffer.from([
    '803d57fa6100020f856bfcffffc60557fa6100016a008d8b00010000e838fbedff85c0744280783000743c',
    '6a008b4b0ce8d1c5e7ff8b4b0ce8c1c8e7ff8b4b0ce868c7e7ff6a008d8b00010000e807fbedff508b4b0ce8',
    '12fde7ffc783b000000007000000eb0ac783b00000000e00000089d9e8ccbbebff31c0c3',
  ].join(''),'hex')],
  [0x1a47a0,slotPreference],
  [0x1a4880,Buffer.from('..\\Configs\\AutoLoadSlot1.cfg\0')],
  [0x1a48a0,Buffer.from('Auto-load slot 1\0')],
  [0x1a48c0,Buffer.from('..\\Save\\_0000.dat\0')],
];
// Steam 743506 supplement for the verified Overhaul 1.0 package. Grow
// _rwcseg within its existing raw page, after the optional Tools renderer.
const keyboardUX = [
  [0x258,Buffer.from('000c0000','hex')],
  // Query native press edges once per page. Return Esc (1), Enter (28) or 0.
  [0x1a4a00,Buffer.from([
    '516a006a016a006a008b4c24108b490489e2528d54241052e84d30e7ff',
    '8038008b442408750e83f8017507c64424081cebd731c083c41059c3',
  ].join(''),'hex')],
  // Item receipt: use the same sound and completion as button 1.
  [0x62d42,jumpAt(0x62d42,0x5a4a40)],
  [0x1a4a40,Buffer.from('e8bbffffff85c00f850ce3ebffe89f26e6ffe9f0e2ebff','hex')],
  // Story panel only, after text reveal. Keep mouse priority. Native mode
  // [esi+fc] selects End (1), Yes/No (2/3), or Next (4). Verify visibility.
  [0x65194,Buffer.concat([jumpAt(0x65194,0x5a4a60),Buffer.alloc(5,0x90)])],
  [0x1a4a60,Buffer.from([
    '807dff000f853407ecff8b4b08e88effffff85c00f84370eecff',
    '8b96fc00000085d2741983fa02741983fa010f851f0eecff',
    '83f8010f94c083c002eb086a0158eb036a04588945f8508d4b1ce8b83bedff',
    '85c00f84f80decff80780c000f84ee0decffe9d606ecff',
  ].join(''),'hex')],
  // Normal movement branch only. In London (2800/2801), held left/right
  // Shift selects the outdoor modifier for this frame. Keep the scene intact.
  [0x1f9ad,Buffer.concat([callAt(0x1f9ad,0x5a4ae0),Buffer.from([0x90])])],
  [0x1a4ae0,Buffer.from([
    '608b43088b80ec0400002df00a000083f801773d8bb318010000807e10007431',
    '6a2a6a006a008b4e0489e252e8322fe7ff85c07f0e807c2408367412c644240836ebe3',
    '83c40c61d905a05d5a00c383c40c61d9838c020000c3',
  ].join(''),'hex')],
];
// All notification types share one 100px strip. Its borders, icon and
// text follow [ebx+c4]. Both button paths halve the supplied height to
// center the button and cursor on the lower edge of the strip.
const bannerTop = 24;
const bannerAnchor = Buffer.alloc(4);
bannerAnchor.writeUInt32LE(2 * (bannerTop + 100));
const notificationUX = [
  [0x2b7b0,Buffer.from([0x6a,bannerTop,0x5a,0x90])], // push top / pop edx
  ...[[0x2b90e,0xb9],[0x2ccb8,0xb8]].map(([pos,opcode])=>[
    pos,Buffer.concat([Buffer.from([opcode]),bannerAnchor,Buffer.from([0x90])]),
  ]),
];
// Use the existing Tab slot (27) instead of Enter (21) in exploration
// and on the open inventory tabs. Leave dialogue and battle input alone.
const inventoryUX = [0x27d6d,0x27f0f].map(pos=>[pos,Buffer.from([27])]);
const ux = [...startupLayout.filter(([p])=>!display.some(([at])=>at===p)),
  ...interact,...skipScreens,...preset,...orbit,...equalAxes];
// Package only the UX delta. Never execute arbitrary offsets or code from a mod.
const overhaul = Buffer.from(JSON.stringify({
  build:743506,version:1,patches:ux.map(([p,data])=>[p,data.toString('hex')]),
})+'\n');

// Optional Modding Tools for Steam 743506. Call the verified renderer after
// settings widgets, before the software cursor. Only consume modal input.
// 61fa70 caches ZanFrame (1 means unavailable). Resolve beside zanthp.exe.
const toolsLayout = [
  [0x258,Buffer.from('000a0000','hex')],[0x2d0,Buffer.from('742a0000','hex')],
  [0x422cc,Buffer.concat([jumpAt(0x422cc,0x5a4900),Buffer.from([0x90])])],
  [0x42ad1,callAt(0x42ad1,0x5a4940)],
  [0x1a4900,Buffer.from('833d70fa6100017616606a0056ff1570fa610083c40885c0610f857fe0e9ff8b8e0c010000e9a8d9e9ff','hex')],
  [0x1a4940,Buffer.from([
    'e8903dedff60833d70fa610000756ac70570fa61000100000081ec2001000089e7',
    '6804010000576a00ff1508525a0083f80b723f3dfa00000077388d5407f6807aff5c752e',
    '6a1068e0495a0052ff15e4515a0057ff1580515a0085c0741568f0495a0050ff1504525a00',
    '85c07405a370fa610081c420010000833d70fa610001760c6a0156ff1570fa610083c40861c3'
  ].join(''),'hex')],
  [0x1a49e0,Buffer.from('ZanBridge.dll\0')],[0x1a49f0,Buffer.from('ZanFrame\0')],
];

// Rollback must work after Foundation has already been purged. Only
// recognize verified historical layouts here. Foundation owns installation.
// Generated by ZanZarah/UIUpscale/renderer.py. Address 640300 is file 211300.
const hdCode=Buffer.from([
  // VA 640300
  'ba02000000eb19000000000000000000ba03000000eb090000000000000000005389d3ff74240cff74240ce818cff1ff508b48048b04243b480873198b410831d2f7f38941088b410c31d2f7f389410c83c114ebdf585bc208'.padEnd(256,'0'),
  // VA 640400
  '8b0d68fa610085c90f8472feffff8b44240481780c800700000f8561feffff817810a00500000f8554feffff8b91140900005289d0c1e00231d26a0359f7f1508b0d68fa61008b911009000029c2d1fa6a0052e92801'.padEnd(256,'0'),
  // VA 640500
  '8b4424048b50108b4e0483fa50751183790c280f85e7fdffffba02000000eb2983fa66750c83790c220f85d1fdffffeb1383fa420f85c6fdffff83790c160f85bcfdffffba0300000089d18b400c31d2f7f18b5604ff720c50ff742414ff742414eb1d'.padEnd(256,'0'),
  // VA 640600
  '8b0d68fa610085c9747653578b99140900008bb910090000d1ef8b442408e8e0fdffff8744240803442410e8d3fdffff2b4424088944241089dfd1ef8b44240ce8befdffff8744240c03442414e8b1fdffff2b44240c894424145f5beb22'.padEnd(256,'0'),
  // VA 640700
  '89e06a0050ff74241ce8627decff83c41c8b442404c3'.padEnd(256,'0'),
  // VA 640800
  ''.padEnd(256,'0'),
].join(''),'hex');
const hdRedirects=[
  [0x3564c,0x55d248,0x640300],[0x3567b,0x55d248,0x640310],
  [0x356aa,0x55d248,0x640310],[0x356d9,0x55d248,0x640310],
  [0x15d5f1,0x640200,0x640400],[0x15dc6d,0x640200,0x640400],
  [0x1639b6,0x640200,0x640380],
];
function undoTitle(image) {
  let title;
  if(image.length<0x212000 || image.toString('ascii',0x318,0x31f)!=='.fovfix' ||
     image.readUInt32LE(0x320)!==(0x600) ||
     !image.subarray(0x211100,0x211300).equals(uiCode)) return;
  {
    title=image.toString('ascii',0x1c8244,0x1c824a);
    if(title==='frm000') title='art';
  }
  if(image.toString('ascii',0x1c8b7c,0x1c8b82)==='mno001')title='fonts';
  if(!['zhd000','zhd001','art','fonts'].includes(title)) return;
  const fontsOnly=title==='fonts';
  const changes=[
    [0x211300,Buffer.alloc(hdCode.length),hdCode],
    ...hdRedirects.filter(([site])=>!fontsOnly||site>=0x100000).map(([p,from,to])=>[p,callAt(p,from),callAt(p,to)]),
    ...fontsOnly?[]:[[0x1c8b7c,Buffer.from('mno001t\0mno000t\0'),Buffer.from('zbg001t\0zbg000t\0')]],
  ];
  if(!fontsOnly && title!=='art') changes.push([0x1c8244,Buffer.from('frm000'),Buffer.from(title)]);
  if(!fontsOnly)for(const [i,name] of ['sld000','btn002','btn001','btn000'].entries()) {
    const to=name.replace('sld','zsl').replace('btn','zbt');
    for(const [j,end] of ['t','m'].entries())
      changes.push([0x1c8a4c+16*i+8*j,Buffer.from(name+end),Buffer.from(to+end)]);
  }
  if(!changes.every(([p,from,to])=>image.subarray(p,p+from.length).equals(to))) return;
  for(const [p,from,to] of changes) (from).copy(image,p);
  image.writeUInt32LE(0x300,0x320);
  return title;
}

const independent = new Set(['wiz000','itm000','spl000','cls000','cls001','fsp000','inf000','log000','col000','hlp000','hlp001','hlp002','hlp003','hlp004']);
// Generated by UIUpscale/menu.py. Extend the existing Steam FOV page.
// A menu draw saves the viewport, draws its children and restores the scope.
// Cursor pixels stay physical while all views share logical hit testing.
const menuCode=Buffer.from([
  'ff3568fa61008b4104a368fa61008b01ff50048f0568fa6100c3'.padEnd(128,'0'),
  'ff742404e89131f2ff50b9030000008b400c31d2f7f18b142489420c8b421031d2f7f18b142489421058c204'.padEnd(128,'0'),
  '8b4424048b56048b4a0c8d0c493948100f856afdffff8b400c31d2b903000000f7f18b5604ff720c50ff742414ff742414e9cafdffff'.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  '8b4424048b4e0c8d0c4939480c0f856dfcffff8b4e108d0c493948100f855efcffffff7610ff760cff742414ff742414e94bfdffff'.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
  ''.padEnd(128,'0'),
].join(''),'hex');
// E4037 cursor only. Keep the physics tick running while idle so live
// particles expire. Compare screen samples before the inverse hit transform.
// The native 2D emitter and its parent both need the current frame rate.
const focusAndHit=Buffer.from('5357518b41048bb810090000d1ef8b98140900008b442410e8e6faffff8944241089dfd1ef8b442414e8d5faffff89442414595f5be9991cdeff0000000000000000000000000000000000000000000029c801d869c0e001000005ef00000099f7fb2de001000001c8c3'.padEnd(256,'0'),'hex');
const cursorTrail=Buffer.from('8379440175738b415885c0746c813800a85a00756483b8ec01000000755b8b500c85d27454813a00ad5a00754cc742403d0ad73dc7803c01000000000000c7821401000000000000833d6cfa6100007428508b461cc1e010668b46183b056cfa6100587414c7803c0100000e000000c78214010000000060418b01ff6004'.padEnd(448,'0'),'hex');
function undoSheets(image) {
  let lang;
  const unchanged=(offset,name)=>independent.has(name) && (image.toString('ascii',offset,offset+6)===name);
  if(image.length<0x212000 || image.readUInt32LE(0x320)!==(0x900))return;
  const nativeFonts=[0,1,2,3,4].every(i=>image.toString('ascii',0x1c88d8-16*i,0x1c88de-16*i)==='fnt00'+i);
  lang=nativeFonts?'z':image.toString('ascii',0x1c88d8,0x1c88d9);
  if(lang!=='z' && lang!=='r' && lang!=='u')return;
  const fontsOnly=image.toString('ascii',0x1c8b7c,0x1c8b82)==='mno001';
  const fontLang=lang;
  if(lang==='u')lang='z';
  // The intro also reads LOG000 from Textures/Misc. Only retarget the
  // bitmap sheet constructor. Recognize the original 0.0.2 layout on undo.
  const legacyLogo=image.toString('ascii',0x1c8868,0x1c886e)==='zlo000';
  const code=Buffer.from(menuCode);
  // The native notification strip uses physical pixels. Preserve raw cursor
  // sampling and skip the inverse menu transform only for that same view.
  // The unframed conversation list shares the physical subtitle strip.
  // Stop scaling at its draw call. Match physical coordinates for picking.
  const replies=image.subarray(0x640ed,0x640f2).equals(callAt(0x640ed,0x6405d0));
  const physicalBanner = image[0x211609]===0x81;
  if(physicalBanner) Buffer.from('ff3568fa61008b41048139785f5a00750231c0a368fa61008b01ff50048f0568fa6100c300000000000000000000000000000000000000000000000000000000','hex').copy(code);

  if(!legacyLogo)code.write('zlo000t\0zlo000m\0',0x200,'ascii');
  const trail=image[0x22426]===0xe8;
  if(trail){cursorTrail.copy(code,0x220);focusAndHit.copy(code,0x180);}
  // The spell reward draws its cursor before the details. Preserve the
  // active menu viewport around that pass. Older installs used 6402c0 directly.
  const spellCursor=image.subarray(0x64666,0x6466b).equals(callAt(0x64666,0x6406e0));
  // The notification view starts with a null viewport. Set the 2x marker
  // before the optional icon and clear it before drawing the mouse.
  const largeNotice=image.subarray(0x2be72,0x2be77).equals(callAt(0x2be72,0x6408a0));
  const largeText=largeNotice || image.subarray(0x2beba,0x2bebf).equals(callAt(0x2beba,0x6408a0));
  if(largeText)Buffer.from('ff3568fa61008b41048139785f5a00750231c0a368fa61008b01ff50048f0568fa6100c300000000000000000000000000000000000000000000000000000000ff742404e89131f2ff50b9030000008b400c31d2f7f18b142489420c8b421031d2f7f18b142489421058c20400000000000000000000000000000000000000008b4424048b56048b4a0c8d0c493948100f856afdffff8b400c31d2b903000000f7f18b5604ff720c50ff742414ff7424148b0d68fa610085c90f89c1fdffff8b04248d4441a68904248b44240cd1e829442404d1642408d164240ce920feffff00000000000000000000000000000000000000000000000000000000000000008b4424048b4e0c8d0c4939480c0f856dfcffff8b4e108d0c493948100f855efcffffff7610ff760cff742414ff742414e94bfdffff0000000000000000000000ff3568fa61008b4604a368fa6100ff742414ff742414ff742414ff742414e8f3cef1ff8f0568fa6100c2100000000000000000000000000000000000000000005357518b41048bb810090000d1ef8b98140900008b442410e8e6faffff8944241089dfd1ef8b442414e8d5faffff89442414595f5be9991cdeff0000000000000000000000000000000000000000000029c801d869c0e001000005ef00000099f7fb2de001000001c8c3000000000000000000000000000000000000000000007a6c6f30303074007a6c6f3030306d00000000000000000000000000000000008379440175738b415885c0746c813800a85a00756483b8ec01000000755b8b500c85d27454813a00ad5a00754cc742403d0ad73dc7803c01000000000000c7821401000000000000833d6cfa6100007428508b461cc1e010668b46183b056cfa6100587414c7803c0100000e000000c78214010000000060418b01ff6004000083be500300000075448b86c8000000d1e88b96b80000008d1455f0ffffff39c27c2bf7d8ff3568fa6100a368fa6100ff742414ff742414ff742414ff742414e872cdf1ff8f0568fa6100c21000e964cdf1ff0000000000000000000000000000','hex').copy(code);
  if(largeNotice){
    // Native x is center - textWidth/2. Allow 45px for the icon and
    // 16px side margins, falling back to native size on narrow screens.
    code.fill(0,0x2a0,0x300);
    Buffer.from('e8f1b2deff508b96c8000000d1ea8b8eb800000001c983e91084c0740383e92d39d17c0ff7da84c0740383c22d891568fa610058c3','hex').copy(code,0x2a0);
    Buffer.from('ff742410ff742410ff742410ff742410e861cdf1ff832568fa610000c21000','hex').copy(code,0x2e0);
  }
  if(spellCursor) Buffer.concat([
    Buffer.from('ff3568fa6100','hex'),callAt(0x2406e6,0x6402c0),
    Buffer.from('8f0568fa6100c3','hex'),
  ]).copy(code,0xe0);
  const changes=[
    [0x211600,Buffer.alloc(code.length),code],
    ...(trail?[[0x22426,Buffer.from('8b01ff5004','hex'),callAt(0x22426,0x640820)]]:[]),
    [0x431fa,Buffer.from('8b01ff6004','hex'),jumpAt(0x431fa,0x640600)],
    [0x2111b0,uiCode.subarray(0xb0,0xb8),Buffer.alloc(8,0x90)],
    [0x211151,uiCode.subarray(0x51,0x5a),replies?Buffer.concat([jumpAt(0x240151,0x640580),Buffer.alloc(4,0x90)]):physicalBanner?Buffer.from("813e785f5a00743690","hex"):Buffer.alloc(9,0x90)],
  ];
  const call=(p,old,to)=>changes.push([p,callAt(p,old),callAt(p,to)]);
  // Only the NPC face constructor can opt into a triple-density raster.
  // Leave native and custom sizes unchanged. Reuse the menu size conversion
  // at 640649 for a 180x180 face (logical 60x60).
  if(image.subarray(0x6aae5,0x6aaea).equals(callAt(0x6aae5,0x640624))){
    Buffer.from('ff742404e8ad31f2ff8b480c3b4810750881f9b4000000740cc20400','hex').copy(code,0x24);
    call(0x6aae5,0x5637da,0x640624);
  }
  // The unframed reply strip is bottom-left anchored. The temporary
  // marker replaces packed mouse coordinates only inside this draw and
  // is restored before cursor drawing. See Overhaul/strip.py.
  const numbered=image.subarray(0x640d3,0x640d8).equals(jumpAt(0x640d3,0x640060));
  if(replies){
    if(numbered){
      changes.push([0x640d3,Buffer.from('399efc0000','hex'),jumpAt(0x640d3,0x640060)],
        [0x6411e,callAt(0x6411e,0x55d656),jumpAt(0x6411e,0x64035a)],
        [0x211283,uiCode.subarray(0x183,0x18a),Buffer.concat([jumpAt(0x240283,0x6405d0),Buffer.alloc(2,0x90)])]);
      for(const [va,hex] of [
        [0x640060,'5731ffff356cfa61008b4648891d68fa6100c7056cfa61000000445183befc000000007e66a368fa610081b814090000380400007205e8330100008d8eec080000e8747fe3ff84c074418d4e1ce82386e3ff47578d4e1ce8ad85e3ff85c0742b8d97302e00005289e26a01ff70186a19528b8ef0000000e87ad5f1ff584783ff0977083bbefc0000007ec8e90a40e2ff'],
        [0x6401ce,'8b881409000081e9c800000068c8000000ffb010090000516a0089e231c931c0e8397cecff83c410c3'],
        [0x64035a,'e8f7d2f1ff8f056cfa610085ff5f74088d4e44e84effffff832568fa610000e9a53de2ff'],
        [0x640580,'813e785f5a007433813e3c6e5a00753080becc05000000752783befc000000007e1e8b46488b80140900003d380400007209d17e5c014660d17e60e9cffbffffe995fbffff'],
        [0x6405d0,'813d6cfa610000004451751481fb38040000720b01c08d143f39da750229d8c329f805e0010000e98efcffff'],
      ])changes.push([0x211000+va-0x640000,Buffer.alloc(hex.length/2),Buffer.from(hex,'hex')]);
    } else {
      const pick=Buffer.from('813e785f5a000f8403fcffff813e3c6e5a000f85c2fbffff80becc050000000f85b5fbffff83befc000000000f8fddfbffffe9a3fbffff','hex');
      const strip=Buffer.from('c70568fa610000000000e9f680e3ff','hex');
      changes.push([0x211580,Buffer.alloc(pick.length),pick],[0x2115d0,Buffer.alloc(strip.length),strip]);
    }
    call(0x640ed,0x4786d5,0x6405d0);
  }
  // Native dialogue fill is a separate quad. Scale its stack rectangle
  // with the same rounded edges as the HD border. See verify-panel.py.
  if(image.subarray(0x6322b,0x63230).equals(callAt(0x6322b,0x640520))){
    const panel=Buffer.from('608b7424288b4424248b98140900008bb810090000d1efe81200000083c60489dfd1efe80600000061e90a77e3ff8b06034608e82bfdffff508b06e823fdffff89065a29c2895608c3','hex');
    changes.push([0x211520,Buffer.alloc(panel.length),panel]);
    call(0x6322b,0x477c58,0x640520);
    // All centered panels read the same frame at viewport + 0x1640.
    if(numbered)for(const site of [0x3b24a,0x5dff3,0x62692,0x633e5,0x63512,0x637fc,0x638fd,0x639b6])
      call(site,0x477c58,0x640520);
  }
  if(largeText){
    if(largeNotice)call(0x2be72,0x42bb96,0x6408a0);
    call(0x2beba,0x55d656,largeNotice ? 0x6408e0 : 0x6408a0);
    call(0x2239a,0x55d656,0x640740);
  }
  if(trail){
    // Native menu focus moves from the widget center to the screen. Match
    // both rounded edges on the inverse pass. Leave 3D camera warps alone.
    for(const p of [0x3c027,0x5f553,0x61e2f,0x62470,0x62964,0x67c92,0x6b12b,0x6b99d])
      call(p,0x422453,0x640780);
    changes.push([0x211192,uiCode.subarray(0x92,0x97),jumpAt(0x240192,0x6407d0)]);
  }
  call(0x15d5f1,0x640400,0x640680);
  // 421903 composes the duel texture in 40px cells via 55dc42. This
  // separate draw has eight callers, all in that composition routine.
  // Keep the normalized UVs by scaling the target and all four edges.
  const largeAtlas = image.readUInt32LE(0x358fe)===1024;
  if (largeAtlas) {
    changes.push([0x358fd,Buffer.from('b8000100005050','hex'),Buffer.from('b8000400005050','hex')]);
    // ECX = first frame. Push logical h, w, y, x then multiply each by 4.
    // 640500 draws the original raster directly into the active atlas.
    const draw=Buffer.from('8b4e04ff710cff7108ff742414ff7424146a0459c1648cfc02e2f9e908010000','hex');
    changes.push([0x2113d8,Buffer.alloc(draw.length),draw]);
  }
  call(0x15dc6d,0x640400,largeAtlas ? 0x6403d8 : 0x640680);
  // 43b82d draws the captured duel frame through 44dd09 -> 56399f.
  // Its native position and raster are already in display pixels. At
  // 5639b6 the caller follows 3 draw arguments, the return and saved ESI.
  const snapshot = image.subarray(0x1639b6,0x1639bb).equals(callAt(0x1639b6,0x6404e0));
  if (snapshot) {
    const gate=Buffer.from('817c241432b843000f8512020000e90da3eaff','hex');
    changes.push([0x2114e0,Buffer.alloc(gate.length),gate]);
  }
  call(0x1639b6,0x640380,snapshot ? 0x6404e0 : 0x640700);
  for(const p of [0x2beca,0x32570,0x3b9ad,0x4f9a1,0x5364f,0x55430,0x5d86b,0x5e173,
    0x5f576,0x60fea,0x61db9,0x624c4,0x62ee6,0x640f5,0x6423f,0x643f6,0x64606,
    0x64a6d,0x70540,0x71045,0x8636c])call(p,0x422345,0x6402c0);
  call(0x64666,0x422345,spellCursor ? 0x6406e0 : 0x6402c0);
  // Marked sheets retain the 1.x constructor's logical frame sizes.
  // The original A-Z predicate rejects every CP1251 initial. The preceding
  // length and detach checks remain in place. Accept A-Z, C0-DF and Ё Є Ї І Ґ
  // only with localized sheets. Also undo the initial Latin-only release.
  if(fontLang!=='z' && image.toString('ascii',0x1c8898,0x1c889e)==='zdc004') {
    const latin=Buffer.from('8038410f8c08010000397de47705e8c55606008d4ddce87419ffff8b45e080385a0f8fea000000','hex');
    const both=Buffer.from('8a003ca874203caa741c3caf74183cb274143ca574102c413c19760a2c7f3c1f0f87eb00000090','hex');
    if(!image.subarray(0x6ab70,0x6ab97).equals(latin))changes.push([0x6ab70,latin,both]);
  }
  const art=(offset,name,target,mask=false)=>{
    if(name==='fnt004' && image.toString('ascii',offset,offset+6)==='zdc004')target='zdc004';
    for(const i of mask?[0,8]:[0])changes.push([offset+i,Buffer.from(name),Buffer.from(target)]);
  };
  if (image.toString('ascii',0x1c8910,0x1c8916)===lang+'ms000')
    art(0x1c8910,'bms000',lang+'ms000',true);
  for(const [site,offset,name,target,mask] of [
    [0x35704,0x1c8a44,'tit000','zti000'],[0x35762,0x1c8a24,'dnd000','zdn000',true],
    [0x35aef,0x1c8908,'wiz000','zwi000'],[0x35b1a,0x1c8900,'itm000',lang+'it000'],
    [0x35b45,0x1c88f8,'spl000','zsp000'],[0x35c91,0x1c8888,'fsp000','zfs000',true],
    [0x35cc0,0x1c8878,'inf000','zin000',true],[0x35cef,0x1c8868,'log000','zlo000',true],
    [0x35d1e,0x1c8858,'cls000',lang+'cl000',true],[0x35d4d,0x1c8848,'cls001',lang+'cl001',true],
    [0x35daa,0x1c8828,'map000','zmp000',true],
    ...[0x35ba6,0x35bd5,0x35c04,0x35c33,0x35c62].map((p,i)=>
      [p,0x1c88d8-16*i,'fnt00'+i,(i===4?'z':fontLang)+'fn00'+i,true]),
  ]){
    // LOG000 shares its literal with a 3D texture. Check the bitmap call on rollback.
    if(fontsOnly && !name.startsWith('fnt'))continue;
    if(nativeFonts && /^fnt00[0-4]$/.test(name))continue;
    if(name==='log000' ? image.subarray(site,site+5).equals(callAt(site,0x55d248)) : unchanged(offset,name))continue;
    if(name==='log000' && !legacyLogo) {
      changes.push([0x35cd1,Buffer.from('6870885c006868885c00','hex'),Buffer.from('68080864006800086400','hex')]);
    } else art(offset,name,target,mask);
    call(site,0x55d248,0x640310);
  }
  for(const [offset,name,target,sites] of [
    [0x1c8838,'std000','ztd000',[0x35d7b,0x5d8ce]],
    [0x1c9d48,'mnu000','znu000',[0x5547e,0x6f0ed]],
    [0x1ca77c,'mnu001','znu001',[0x6e5b2]],
    [0x1c8364,'map001','zap001',[0x325be]],
    [0x1ca78c,'col000','zol000',[0x706a4]],
    ...[0x72312,0x72366,0x723ba].map((p,i)=>[0x1ca7a4-i*8,'dec00'+i,'zec00'+i,[p]]),
    ...[0x47acf,0x47b20,0x47b71,0x47bc2,0x47c13].map((p,i)=>[0x1c90a4-i*8,'hlp00'+i,lang+'lp00'+i,[p]]),
  ]){
    if(fontsOnly || unchanged(offset,name))continue;
    art(offset,name,target,name==='std000');
    for(const site of sites)call(site,0x5637da,0x640640);
  }
  if(!changes.every(([p,from,to])=>image.subarray(p,p+from.length).equals(to)))return;
  for(const [p,from,to] of changes)(from).copy(image,p);
  image.writeUInt32LE(0x600,0x320);
  return fontLang;
}

// Validate complete patch groups before deployment. The same fingerprints
// allow safe removal after the source mod has been purged from disk.
const groups = [
  {
    "ranges": [
      [
        600,
        4
      ],
      [
        1722880,
        57
      ],
      [
        404802,
        5
      ],
      [
        1722944,
        23
      ],
      [
        414100,
        10
      ],
      [
        1722976,
        104
      ],
      [
        129453,
        6
      ],
      [
        1723104,
        94
      ],
      [
        1723324,
        4
      ],
      [
        173051,
        5
      ],
      [
        1723264,
        52
      ]
    ],
    "sha": "14cb9f8ecc7ad37033af8e05de99156ce23061d042ef2dec2aee35f10b168356",
    "previous": "b8a7b021e6c54ae5eab1e2ab6af7c7d241943297c067c705680b54e9a84fc7ff"
  },
  {
    "ranges": [
      [
        128961,
        5
      ],
      [
        1723200,
        57
      ]
    ],
    "sha": "0ec4a64f8f116aca823e7156cfa7ba4f0466f5683738b884d086a31a38fa7436"
  },
  {
    "ranges": [
      [
        163181,
        1
      ],
      [
        163599,
        1
      ]
    ],
    "sha": "f9d5a339690cbf5f812a570fafd8779d13ab674d33d6596d00577d1017bd3550"
  },
  {
    "ranges": [
      [
        178096,
        4
      ],
      [
        178446,
        6
      ],
      [
        183480,
        6
      ]
    ],
    "sha": "c4a2ac8c789afa96d65da0bebfd1362596aeffafa30735428c0d3f11477d4faa"
  }
];
const sha = data => require('crypto').createHash('sha256').update(data).digest('hex');
const overhaul1424='7d4602fb8a7fc0063d0533aac99c577c25c210c990f43edafb17fae82e1ecaf5';
const overhaul1423='7473e26170899855f497049923f2859cd962f1e9dae48cffaf4b9e8b6510b910';
const overhaul1422='a9581a05fac00a0c1400033b977f37508aa43cc4d52a8497a84a6a11a666c994';
const overhaul1421='629b8950aba701b3e80b11352de75ea234145112640538184b0fe3b368af488e';
const overhaul1420='acbb01611b8a8b4ebf8b2ef805953c33136aee80e9c1939c17cd0a4347fa917a';
const overhaul1419='ffcea5abb9ab8b6665bc1635bcc4391a73d3ff889cd0730f78bd728384b272cb';
const overhaul1418='6ba1926b9d54e5e7382150da706634a8416db55a12b27f9c09b349cc4fe5d62d';
const overhaul1417='a91e23e4b71d7a6238d50909e68013f1897af77d19a510593ae29167ae7b2ec0';
const overhaul1414='9f69c1114b3680bd185d6e9cd5f0cbb2ea37d545f9894cb2af659b633df0b192';
const overhaul1412='46020fe71e6bc0249508613ab8e341969a20757472b59d92ee2102e46821223c';
const overhaul1411='2692ef04c4a1ea5e7cf27dde760aae20961744e227d1659819547da50a0c091c';
const overhaul1410='abccce14d709dc164f3da3f5ab8b3e9233e6493de3749f452f5cbbc5a3bf30fe';
const overhaul149='1ce5290eeb3282b1b9dc2fffc73104e3b4e3dae125d87e4664b5fd8b292bd4da';
const overhaul148='c4d2573c3f7a0198b16401992172709fa4eefdad5b29847d8012c47425224d1a';
const overhaul147='f01d50a70ad2c80f3cbd7141df1e2976f577002c1e39be3aebeef52961470878';
const overhaul146='bd637ad8fe026a9b1957e17c7c8b0985aff4223691ba3878e3d55b4261ca2674';
const overhaul145='9c9e92a1211b3df99d4efd98f9ec214ff30a712418d980ccb4e10c2b94f030dd';
const overhaul144='ddd14057408dc24634a41b81e6f79b860ec0c4ccfcfedd43c4233891f6d24784';
const overhaul143='a3d8d7b96982b063ae28525e614def46a85c271840e4fddd221ef10418733479';
const overhaul142='8004917b541d72fc8e3c4f9750aba13d124c518cd7c3a5290517ccaaad6b8c78';
const overhaul141='c5d6a1e0110f8130bd6d2617bfb01854e0e39e85d856fb53f63a0c9e8e46a231';
const overhaul14='c3ed547c51088f510ebfdb089d32173224b6471061b9395661e6480d00f25c93';
const overhaul13='1ce0db207818d2f01b82171be78ee81a7d4ddecd3d4ea32b2fefbf39a45833fa';
const overhaul12='2e5ff9f1f5aecf75a0dc8c6a0129ce75c5fcf1bed1e244673c8138d60277b5b7';
function approved(data) {
  return data && (data.equals(overhaul) || [overhaul1424,overhaul1423,overhaul1422,overhaul1421,overhaul1420,overhaul1419,overhaul1418,overhaul1417,overhaul1414,overhaul1412,overhaul1411,overhaul1410,overhaul149,overhaul148,overhaul147,overhaul146,overhaul145,overhaul144,overhaul143,overhaul142,overhaul141,overhaul14,overhaul13,overhaul12,
    '1ff291d09c988e80dd09e00cb82a4d87ccf151a5b92dc04b9487cc9316a002a1'].includes(sha(data)));
}
function restoreGroup(image,original,group) {
  const digest=sha(Buffer.concat(group.ranges.map(([at,n])=>image.subarray(at,at+n))));
  if(digest!==group.sha && digest!==group.previous)return false;
  for(const [at,n] of group.ranges)original.copy(image,at,at,at+n);
  return true;
}
function apply(base, flags, modes, tools) {
  const out = Buffer.from(base);
  // The HUD constants are global, so mixed aspect ratios keep the stock HUD.
  if (modes) {
    for (const [pos,data] of focus) data.copy(out,pos);
    if (modes.length === 3 && modes.every(mode => {
      const [w,h] = mode.split('x').map(Number);
      return w*9 === h*16;
    })) for (const [pos,data] of hud) data.copy(out,pos);
  }
  if (flags.labels) for (const [pos,data] of labels) data.copy(out,pos);
  if (flags.menu || flags.display) {
    for (const [pos,data] of display) data.copy(out,pos);
    if (modes?.length === 3 && modes.every(mode=>{
      const [w,h] = mode.split('x').map(Number);
      return w*3>=h*4 && h>=480;
    })) {
      scaleSettings(out,false);
      if(flags.upscale) tools?.applyArtwork?.(out,flags);
    }
  }
  if (flags.menu) throw Error('Unsupported game build.');
  if (flags.invert) for (const [pos,data] of legacy) data.copy(out,pos);
  if (flags.tools) for (const [pos,data] of toolsLayout) data.copy(out,pos);
  return out;
}

// Tools 1.7 provides gameplay, script and bridge patches. Pass its verified
// in-memory result through the same artwork routing as a standalone UI install.
// Migration only. Verify and remove the two retreat overrides from .58-.62.
const retreatAt=0x69714;
const retreatOriginal=Buffer.from(
  '8b83080b00008b88f40000008b90e00000008b0c8a8b49588b491005c0000000894d088b48348bc28b04888b4b0c8b49408945fc8b43048b804c0300008b0c88e823daf9ff','hex');
const retreatChecked=Buffer.from([
  '8b83080b00008b88f40000008b90e0000000', // team, active slot, fairy list
  '8b048a8945fc8b48588b4910894d08',       // same two locals as the stock sequence
  '8b4b0c8b49408b4304',                   // encounter trigger index, scene
  '3b883c0300000f8300000000',             // unsigned index >= trigger count
  '8b804c0300008b0c8890e823daf9ff',       // original lookup and call at 469754
].join(''),'hex');
const branchEnd=retreatChecked.indexOf(Buffer.from('0f83','hex'))+6;
retreatChecked.writeInt32LE(0x69401-retreatAt-branchEnd,branchEnd-4);
// The original completion path at 469401 calls removeNpc (vtable +38)
// and persists DisableTrigger. A scripted retreat has no camera animation
// to release. Clear the dialogue references and resume at the state reset.
function restoreNativeRetreat(image) {
  const part=image.subarray(retreatAt,0x69759);
  const legacy=part.equals(retreatChecked);
  if(!part.subarray(0,branchEnd-4).equals(retreatChecked.subarray(0,branchEnd-4)))
    return image;
  const section=require('./state-hooks').address(image);
  if(!section||retreatChecked.length!==retreatOriginal.length||
     image.toString('hex',0x69429,0x69431)!=='568bcbe8dcabffff'||
     image.toString('hex',0x63ffe,0x6400d)!=='83a15c0b00000083a1080b000000c3'||
     image.toString('hex',0x69759,0x69760)!=='8b108bc8ff520c')throw Error('Unsupported game build.');
  const at=section.end+0xad0,entry=section.va+0xad0;
  const clear=Buffer.concat([Buffer.from('8bcb','hex'),
    callAt(entry-0x400000+2,0x463ffe),jumpAt(entry-0x400000+7,0x469429)]);
  const guarded=Buffer.from(retreatChecked);
  guarded.writeInt32LE(entry-0x400000-retreatAt-branchEnd,branchEnd-4);
  const stub=image.subarray(at,at+clear.length);
  if(!part.equals(legacy?retreatChecked:guarded)||
     !stub.equals(legacy?Buffer.alloc(clear.length):clear))throw Error('Unsupported game build.');
  const result=Buffer.from(image);
  retreatOriginal.copy(result,retreatAt);
  result.fill(0,at,at+clear.length);
  return result;
}
// HUD scaling clips the stock Next button at physical height - 100.
// Position it relative to the logical center even without a UX preset.
// Legacy presets already include this edit in their signed group.
const titlePos=0x621ca;
const stockNext=Buffer.from('e8a1310d008b4b04506a00e8a1acfcff8bc881c1e0000000e8d4030000992bc2d1f8894508db4508d86dece876310d0050','hex');
const centeredNext=Buffer.from('ddd88b4b048b8114090000d1e805b4000000508b91d40d00008b81100900002b4208d1e850909090909090909090909090','hex');

// Steam MPB003T embeds the lobby fields in a 1024x768 bitmap. The native
// controls are centered in 480 logical lines. Keep the full clear and adjust
// only the following blit, including when Overhaul wraps the prelude draw.
// Use the padding after the input jump, sheet draw and tooltip return.
const lobbyEdits = [
  [0x1a3fb6,callAt(0x1a3fb6,0x508270),callAt(0x1a3fb6,0x640125)],
  // 4591ee: version baseline needs space below the Back / Join buttons.
  [0x591ee,Buffer.from('81c7d6010000','hex'),Buffer.from('81c7c6010000','hex')],
  // [esi+38] is the current view. Only [esi+98] uses MPB003T (4271ce).
  [0x211125,Buffer.alloc(27),Buffer.from('8b46383b86980000000f853c81ecff8b4c24088b410ce923030000','hex')],
  // Rect at [esp+8]. One quarter width = H * 256 / 480. Preserve EBX.
  [0x211463,Buffer.alloc(29),Buffer.from('536a0f5bc1e00331d2f7f35b6bd0048d04408751082b5108e9ec020000','hex')],
  // Center both signed differences before tail-calling the clipped draw.
  [0x21176c,Buffer.alloc(20),Buffer.from('87410c2b410cd1fad1f88911894104e9f07aecff','hex')],
];
function lobbyLayout(image, restore) {
  if (image.length < 0x212000 || image.readUInt32LE(0x324)!==0x240000 ||
      !image.subarray(0x431fa,0x431ff).equals(jumpAt(0x431fa,0x640600))) return image;
  if (restore && !image.subarray(0x1a3fb6,0x1a3fbb).equals(lobbyEdits[0][2])) return image;
  for (const [at,before,after] of lobbyEdits) {
    if (!image.subarray(at,at+before.length).equals(restore ? after : before))
      throw Error('Unsupported game build.');
  }
  const out=restore ? Buffer.from(image) : image;
  for (const [at,before,after] of lobbyEdits) (restore ? before : after).copy(out,at);
  return out;
}

// Steam 743506. Reuse the UI Kit loader after its settings-only preamble.
// The grid owns the click only once ZanFrame has been resolved. Before that
// the original selection handler remains available. No change to other tabs.
const bookLayout=[
  [0x70521,callAt(0x70521,0x470547),callAt(0x70521,0x5a4945)],
  [0x704fd,callAt(0x704fd,0x47037d),callAt(0x704fd,0x5a3fe5)],
  [0x1a3fe5,Buffer.alloc(26),Buffer.concat([
    Buffer.from('833d70fa610001760c6a0756ff1570fa61005959c3','hex'),
    jumpAt(0x1a3ffa,0x47037d)])],
];
function fairyBookLayout(image,restore) {
  const match=([at,before,after])=>image.subarray(at,at+before.length).equals(restore?after:before);
  if(restore && !match(bookLayout[0]))return image;
  if(!bookLayout.every(match) || !image.subarray(0x1a4945,0x1a494c).equals(Buffer.from('60833d70fa6100','hex')))
    throw Error('Unsupported game build.');
  const result=restore?Buffer.from(image):image;
  for(const [at,before,after] of bookLayout)(restore?before:after).copy(result,at);
  return result;
}

function compose(base,flags,modes,tools) {
  const image=require('./ui-cache').install(composeDisplay(base,flags,modes,tools));
  if (flags.display && !flags.menu) {
    if (!image.subarray(titlePos,titlePos+stockNext.length).equals(stockNext)) throw Error('Unsupported game build.');
    centeredNext.copy(image,titlePos);
  }
  // Both the built-in display patch and older Tools adapters scale the HUD.
  if (hud.every(([p,data])=>image.subarray(p,p+data.length).equals(data))) {
    if (image.readFloatLE(0x1a6508)!==0.75 || flareReads.some(([at,data])=>
      image.readUInt16LE(at)!==data.readUInt16LE(0) || image.readUInt32LE(at+2)!==0x5a5fcc))
      throw Error('Unsupported game build.');
    for (const [at,data] of flareReads) data.copy(image,at);
  }
  if (flags.menu && tools?.acceptsPreset?.(flags.overhaul)) tools.finishPreset(image,flags.overhaul);
  else if (flags.menu && [overhaul1424,overhaul1423,overhaul1422,overhaul1421,overhaul1420,overhaul1419,overhaul1418,overhaul1417,overhaul1414].includes(sha(flags.overhaul)) && image.readUInt16LE(0x136)===9) {
    for (const [at,expected,body] of JSON.parse(flags.overhaul).afterCache) {
      if (image.subarray(at,at+expected.length/2).toString('hex')!==expected) throw Error('Unsupported game build.');
      image.write(body,at,'hex');
    }
  }
  lobbyLayout(image,false);
  if(flags.tools && flags.book)fairyBookLayout(image,false);
  return flags.state ? require('./state-hooks').install(image,flags.verbose,flags.fairyGuard) : image;
}
function composeDisplay(base,flags,modes,tools) {
  if (!flags.menu) return apply(base,flags,modes,tools);
  if (tools?.acceptsPreset?.(flags.overhaul)) return tools.applyPreset(base,flags,modes);
  if (!tools || !approved(flags.overhaul)) throw Error('Unsupported game build.');
  // The engine still validates the original base package. Only allow the
  // exact reviewed bundle to supply additional post-display byte ranges.
  const bundle=[overhaul1424,overhaul1423,overhaul1422,overhaul1421,overhaul1420,overhaul1419,overhaul1418,overhaul1417,overhaul1414,overhaul1412,overhaul1411,overhaul1410,overhaul149,overhaul148,overhaul147,overhaul146,overhaul145,overhaul144,overhaul143,overhaul142,overhaul141,overhaul14,overhaul13,overhaul12].includes(sha(flags.overhaul)) ? JSON.parse(flags.overhaul) : undefined;
  const data=bundle ? Buffer.from(JSON.stringify(bundle.base)+'\n') : flags.overhaul;
  if (!tools.approved(data)) throw Error('Unsupported game build.');
  const out=tools.apply(base,{...flags,overhaul:data},modes);
  if (bundle) {
    const edits=bundle.afterDisplay.find(group=>group.every(([at,expected])=>
      out.subarray(at,at+expected.length/2).toString('hex')===expected));
    if (!edits) throw Error('Unsupported game build.');
    // Quarantine the overlapping 1.4 intro layer even on a downgrade.
    // The first nine edits are the complete, verified 1.3 layer.
    const safe=sha(flags.overhaul)===overhaul14 ? edits.slice(0,9) : edits;
    for (const [at,,hex] of safe) out.write(hex,at,'hex');
  }
  return out;
}

// Reverse the verified 1.3, 1.2 and earlier preview layouts even after purge.
function undoPreview(clean,original) {
  if(clean[0xa2103]===0xe9){
    const intro={ranges:[[0xa2103,5],[0x3fb27,5],[0x77ab2,3],[0x1a7200,4],[0x1a4cba,25],[0x1a4bc0,62],[0x1a43b0,80],[0x1a42dc,29],[0x1a48d4,25],[0x1a4cd4,41],[0x1a40dc,28],[0x1a46dc,25]],
      sha:'336a5ef9629930b9c9d8fe13ecafeb8a9d41b916b11c1804e0af3dd39f85604d'};
    const fixed={ranges:intro.ranges.map(r=>r[0]===0x1a43b0?[0x1a43b4,76]:r),
      sha:'a38178287f622a358223ca20ac938f8bdc6f675b63d0b6da8870c44d5abad8bb'};
    const movement={ranges:[...fixed.ranges,[0x1f9a3,1]],
      sha:'bc87d9ddac3bffd8968c44e9292d7eb44ade8aa5beb7b41b06ada90ff9bd1d4e'};
    const entry={ranges:[...movement.ranges,[0x1f007,1]],
      sha:'8159586d9e1aac25f1ad236e11b25ba130419db4e0fe60987277436b28c94bbb'};
    const instant={ranges:[...entry.ranges,[0x1efcd,6],[0x1efe5,6]],
      sha:'0c264c678315da0a8edca65480d5ee79adc58eb08e24606586286abc0d6d65f2'};
    // 1.4.8 overrides the legacy menu key as well as the intro key.
    if(clean[0x1a42dd]!==clean[0x1a464a])throw Error('Unsupported game build.');
    if(clean[0x1a42dd]===0x10){
      if(clean[0x62475]===0xe9){
        const ranges=[...instant.ranges,[0xa3ea6,5],[0x62475,8],[0x1a410c,20],[0x1a4243,29],[0x1a477b,37],[0x1a4863,29],[0x1a48ed,19]];
        if(clean[0x1a42e7]===0x78){
          const titleRanges=ranges.map(([at,n])=>[at,at===0x1a43b4?68:at===0x1a42dc?35:n]);
          titleRanges.push([0x1a492a,22],[0x1a49d0,16],[0x1a4ac8,24],[0x1a4c00,186]);
          const loading=Buffer.from(clean.subarray(0x1a4c00,0x1a4cba));
          if(clean[0x621ca]===0xdd){
            const lengths=new Map([[0x1a4cd4,40],[0x1a40dc,33],[0x1a46dc,34]]);
            const buttonRanges=titleRanges.map(([at,n])=>[at,lengths.get(at)??n]);
            buttonRanges.push([0x621ca,49]);
            if(!restoreGroup(clean,original,{ranges:buttonRanges,sha:'32f2e26d5bd2b789035804ca31c3d56b13a3089073be1ce0839beefcffd9057f'}))throw Error('Unsupported game build.');
          }else if(!restoreGroup(clean,original,{ranges:titleRanges,sha:'d0fefc6c0c6022028b0aa751d9440fb3e9e89068bdf3393425ed957c424ef74b',
            previous:'5279d205eaf69c638f4186ac724dad184b3c064e9d5abc0aaffa32fe2dd541a9'}))throw Error('Unsupported game build.');
          // Undo the independent title preference before checking the loading layer.
          loading[48]=0x57;
          loading[52]=0;
          loading.copy(clean,0x1a4c00);
        }else if(!restoreGroup(clean,original,{ranges,sha:'7fda7dcb0b926cb34d76137b843973bcc61387e8f0b5efa5d3c3ddd34f454987'}))throw Error('Unsupported game build.');
        // Restore the underlying movie and title layers before their checks.
        callAt(0xa3ea6,0x5a4f70).copy(clean,0xa3ea6);
        clean.write('5beb17',0x62475,'hex');
      }else if(!restoreGroup(clean,original,{ranges:instant.ranges,
        sha:'024821b692da0dd1b2eb39a043c73e52709a5ec03c4f0b829b02387cf0d3e338'}))throw Error('Unsupported game build.');
      clean[0x1a464a]=0x11;
    }else if(!restoreGroup(clean,original,instant) && !restoreGroup(clean,original,entry) && !restoreGroup(clean,original,movement) &&
       !restoreGroup(clean,original,fixed) && !restoreGroup(clean,original,intro))throw Error('Unsupported game build.');
    jumpAt(0x3fb27,0x5a3f3f).copy(clean,0x3fb27);
  }
  const size=clean.readUInt32LE(0x258);
  if (size!==0xe00 && size!==0x1000) return;
  const story=size===0x1000;
  const scaled=story && clean[0x1a4fdf]===1;
  const ranges=[[0x258,4],[0x28280,5],[0x1a4c00,186]];
  if(story)ranges.push([0x1a4d00,736],[0x2239a,5],[0x70fc9,5],[0xa3ea6,5],[0x64234,5],[0x6518f,5]);
  const digest=!story?'f8f66e7fd327880c613e5860db2cf6a6399b2ed4b5d6335e8496999faaf5e3d9'
    : scaled?'7ec9d347065442735bbdb00c22e0e5f8063cfab5d8a85bfcf749498a36d82809'
    :'eb81087c3ed15f94470df6b31ec3edd9c5495ab27d8fa32995e6241cab3419b7';
  const current=scaled?'59bfe8578483527a42417fc90bdbff268cd2a902ea50c75d5883ac52bd6e8db1'
    :'6bcf441e5fa4961104b04bf3be841c843f0256aa6cb013581898c9e3ce54f091';
  const keyboard=scaled?'3af64cc724709e28281e749b24dcc29532b05df0af22dda2b0b2c792abefcc5c'
    :'db027d347fb1942d5e464faf37a9695a5edcb03b14d3f6fe44c4efa80abe9b0d';
  const kitStory=scaled?'22524b732eabfc73849e11b83edfb8045a08a8dcbcc8a844ff70d616530027b7'
    :'1f0c8adc34ec6dfce860710c98464f544858e2f1a59ca72f619ede7b71b71094';
  const storyRanges=[...ranges,[0x2d0,4],[0x1ac24,5]];
  const conversation=scaled?'341c65b0814cf450d785d3e8552f5736cfe72ea381115822cd26fa23e5c16208':'eed9384a07f9585223c19b8cb171365a5e553576bdac96097c0ec24e7af51c47';
  const dialogue=scaled?'5d3a60dd00e5202586e98fd8120a12327cb2ea71ea639d9cd082ae19e6f29117':'5d5a2b5e614613da2ca5b0b1dfed9c98a644d8e4d4a6e813f51bfcaa16eb1e0b';
  const dialogueRanges=[...storyRanges.map(([at,n])=>[at,at===0x1a4d00?768:n]),[0x6afa2,5]];
  if(story&&clean[0x6afa2]===0xd1){
    if(!restoreGroup(clean,original,{ranges:dialogueRanges,sha:dialogue,previous:scaled?'08cdf2f01173b99e3d778c51ded1ec469e2bf674d6208b5d528f4b91790af06c':'dbd663225913615438481f67778285930f18f57ab1fa91e5a06ed6ac513048b8'}))throw Error('Unsupported dialogue patch.');
    clean.writeUInt32LE(0x2a74,0x2d0);
  }else if(story && (restoreGroup(clean,original,{ranges:storyRanges,sha:kitStory,previous:keyboard})
      || restoreGroup(clean,original,{ranges:storyRanges.map(([at,n])=>[at,at===0x1a4d00?768:n]),sha:conversation}))){
    clean.writeUInt32LE(0x2a74,0x2d0);
  }else if(!restoreGroup(clean,original,{ranges,sha:story?current:digest,previous:digest}))throw Error('Unsupported game build.');
  clean.writeUInt32LE(0xc00,0x258);
  // The preview overlaid Overhaul's startup call, not the stock call.
  clean.write('e80bbd1700',0x28280,'hex');
  if(scaled)callAt(0x2239a,0x640740).copy(clean,0x2239a);
}

function split(current, original) {
  if(original)current=lobbyLayout(restoreNativeRetreat(fairyBookLayout(current,true)),true);
  // Reverse the authenticated post-cache layer before validating state and UI ownership.
  if (original && [0x2c00,0x2bfc,0x2bf8,0x2bf4,0x2bf0].includes(current.readUInt32LE(0x2d0))) {
    const ranges=[[720, 4], [2173984, 992], [493248, 5], [414290, 5], [413627, 5], [671689, 5], [293114, 5]];
    const withButton=current.readUInt32LE(0x2d0)===0x2c00;
    const withStartup=withButton||current.readUInt32LE(0x2d0)===0x2bfc;
    const withLabel=withStartup||current.readUInt32LE(0x2d0)===0x2bf8;
    const withEscape=withLabel||current.readUInt32LE(0x2d0)===0x2bf4;
    if(withEscape)ranges.push([0x27efb,5]);
    if(withLabel)ranges.push([0x212930,0xd0],[0x29b88,5],[0x34262,8]);
    if(withStartup)ranges.push([0x212700,401],[0x1106b,6],[0x1141,6]);
    if(withButton)ranges.push([0x2126a0,96],[0x6974b,6]);
    const skipLoading=withButton && current[0x1a4c1a]===0xe9;
    if(skipLoading)ranges.push([0x1a4c1a,7],[0x212898,97],[0xa3dd5,5],[0xa9eb0,5]);
    const plain=skipLoading && current[0x6534d]===0xe9;
    if(plain)ranges.push([0x6534d,10]);
    const skipOption=plain && current[0x6afa2]===0xe8;
    const relocated=skipOption && current.readUInt32LE(0x280)===0x1df08;
    if(skipOption)ranges.push([0x280,4],[relocated?0x1c2ef0:0x1c21f8,24],[0x21268c,20],[0x212921,15],[0x6afa2,5],[0x1a4dc0,94]);
    const expected=relocated?'8583d03d9e896a8d808043f6ba857eb3299db490619285aa27540bfe59ee074e':skipOption?'55f904df53b40cf0f2082dfa0ee7782d9481ed67fc2116d626735b46c417ab59':plain?'1ae0a12c7c311ad80844494611d0aeec848839cf67176ddbfcf184d70c697926':skipLoading?'1d30d7109153508b2d0b6b63a2098f5b8ff2d9b6f7813249a8374c07405531b8'
      :withButton?'974314074a4e216e9b85246a52063b90b0fd8eafbee0f5de0d127dfd52901693'
      :withStartup?'5c1b14b0e4cd4532737320c8b92e2ded51a9b754715c818121a612ca405646cd'
      :withLabel?'53654c8fa336701380eacb3db19f5d172394ffbcbada775fac8f30506f926202'
      :withEscape?'e6315f3e6eda947894e8dd3f278902a172e1d01df97117d4243b2513aa9ab812'
      :'75dee2c50e265690ca60ae47f2dbe3747292e7428a4741ab7619218764a92325';
    if (sha(Buffer.concat(ranges.map(([at,n])=>current.subarray(at,at+n))))!==expected)
      throw Error('Unsupported game build.');
    current=Buffer.from(current);
    current.writeUInt32LE(0x2bc0,0x2d0);
    current.fill(0,0x212c20,0x213000);
    for(const [at,n] of ranges.slice(2)){
      // Restore the verified pre-cache dialogue code before checking that layer.
      if(relocated && at===0x280)current.writeUInt32LE(0x1def0,at);
      else if(at===0x6afa2)current.write('d1e883c050',at,'hex');
      else if(at===0x1a4dc0)current.write(
        '8b86fc00000085c0740983f802754c6a04eb026a018b4e10e88c38edff85c0743a80780c00743489c78b571403571c'+
        '83c20a8b4f188b4610538b584029d33b5f1c73118b584429cb3b5f2073075bb802000000c35bb801000000c331c0c3',at,'hex');
      else if(at===0x21268c||at===0x212921)current.fill(0,at,at+n);
      else if(at===0x1a4c1a)current.write('803d57fa610002',at,'hex');
      else if(at===0x212898||at===0x212930||at===0x212700||at===0x2126a0)current.fill(0,at,at+n);
      else original.copy(current,at,at,at+n);
    }
    callAt(0x65252,0x640ef7).copy(current,0x65252);
  }
  const clean = Buffer.from(original ? require('./ui-cache').remove(require('./state-hooks').remove(current)) : current);
  let oldPreset = false;
  const flags = { labels:false, invert:false, menu:false };
  if (original) {
    if(clean[0x65303]===0xe9 && [0xf00,0x1000].includes(clean.readUInt32LE(0x320))){
      const updated=clean.readUInt32LE(0x320)===0x1000;
      const ranges=updated ? [[197557,7],[126988,4],[412500,6],[187973,8],[160760,6],[137204,5],[414290,5],[419121,5],[499731,66],[134681,5],[135109,5],[126686,5],[126943,4],[127020,4],[13309,8],[135863,12],[136832,12],[414467,10]].filter(([at])=>at!==0x66531 || clean[0x1a4fdf]===1) : [[134681,5],[135109,5],[126686,5],[126943,4],[127020,4],[13309,8],[135863,12],[136832,12],[414467,10]];
      const payload=clean.subarray(0x211900,updated?0x212000:0x211f00);
      const parts=ranges.map(([at,n])=>clean.subarray(at,at+n));
      const legacyDigest=(updated?(clean[0x1a4fdf]===1?'dcbd6945f01b3865e24ef4edf958cc9e797cb178b0a0f4e87b9b60eb98a6e755':'922b3ffdad2112f541261da2a72c9e676362e0086afdf49a9b8a0eee2905f482'):'a00997a23949a58d64afe9ebceda86089d25f3422a2e90607ca1003db014130f');
      const conversationDigest=clean[0x1a4fdf]===1?'78d4697427eff9f7c4354586566549bf2e9724e2bff79cbb90b806b116e97469':'6960da73ee4e5c9a16e277202b017e41dcf03dee01b45f5d3cb5f53a7a1431f6';
      const actual=sha(Buffer.concat([...parts,payload]));
      if(clean.readUInt32LE(0x2d0)!==0x2bc0 || (actual!==legacyDigest && (!updated || actual!==conversationDigest)))throw Error('Unsupported game build.');
      payload.fill(0);
      for(const [at,n] of ranges)original.copy(clean,at,at,at+n);
      clean.writeUInt32LE(0x2b75,0x2d0);
      const full=clean[0x1a4fdf]===1;
      const hd=clean.subarray(0x3564c,0x35651).equals(callAt(0x3564c,0x640300));
      clean.writeUInt32LE(full?0x900:hd?0x600:clean[0x211100]!==0?0x300:0x100,0x320);
    }
    // Foundation 1.8.90 widens Amy's facing check only under the UX preset.
    // Older presets leave the original operand intact.
    if(clean[0x1f9a3]===0xeb && ['d81d005e5a00','d81da05d5a00'].includes(clean.toString('hex',0x27a16,0x27a1c)) &&
        original.toString('hex',0x27a16,0x27a1c)==='d81d045e5a00')
      original.copy(clean,0x27a16,0x27a16,0x27a1c);
    undoPreview(clean,original);
    if (clean.subarray(titlePos,titlePos+centeredNext.length).equals(centeredNext)
        && original.subarray(titlePos,titlePos+stockNext.length).equals(stockNext))
      stockNext.copy(clean,titlePos);
    const full=undoSheets(clean);
    if(full)flags.fullUI=full;
    // Normalize only the exact old layout after undoing the full UI overlay.
    if(clean.subarray(0x211100,0x211300).equals(legacyViewportCode))uiCode.copy(clean,0x211100);
    const hd = undoTitle(clean);
    if(hd) flags.upscale=hd;
    scaleSettings(clean,true);
    const remove = edits => {
      if (!edits.every(([p,data]) => clean.subarray(p,p+data.length).equals(data))) return false;
      for (const [p,data] of edits) original.copy(clean,p,p,p+data.length);
      return true;
    };
    restoreGroup(clean,original,groups[1]);
    remove(inventoryUX);
    remove(notificationUX);
    if (restoreGroup(clean,original,groups[0]) || remove(keyboardUX)) {
      clean.writeUInt32LE(clean[0x422cc]===0xe9 ? 0xa00 : 0x8e0,0x258);
    }
    if (remove(toolsLayout)) {
      flags.tools = true;
      clean.writeUInt32LE(0x2a70,0x2d0);
      if (clean[0x11078]===0xe9 && clean.readInt32LE(0x11079)===0x193493)
        clean.writeUInt32LE(0x8e0,0x258);
    }
    remove(interact);
    remove(skipScreens);
    remove(equalAxes);
    remove(orbit);
    if (!remove(preset)) oldPreset = remove(previousPreset);
    remove(focus);
    // Earlier widescreen deployments have the HUD edits alone.
    if (remove(hud)) remove(flareReads);
    flags.labels = remove(labels);
    if (current[flag] <= 1 && (remove(startupLayout) || remove(launchLayout) || remove(navigationLayout) || remove(persistentLayout) || remove(layout) || remove(previousLayout) || remove(previousMenu))) {
      flags.menu = true;
      flags.invert = current[flag] === 1;
      clean[flag] = original[flag];
    } else {
      if (remove(display)) flags.display = true;
      flags.invert = remove(legacy);
    }
  }
  return { clean, flags, oldPreset };
}

// Text database UID, field count, string column and length-prefixed text.
// Only the deployed game UI determines the label language, including overlays.
const probes = new Map([
  [0xc1173521,'Mouse Inversion'], [0x17732521,'Mouse Speed'],
  [0x18ed3121,'Mouse Smoothing'], [0x96021121,'Run forwards'],
  [0x869e1121,'Run backwards'], [0x3c351521,'Jump/Fly'],
]);
function englishUI(bytes) {
  let matches = 0;
  for (const [uid, expected] of probes) {
    const key = Buffer.alloc(16);
    key.writeUInt32LE(uid);
    key.writeUInt32LE(3,4);
    const pos = bytes.indexOf(key);
    if (pos < 0 || pos+20 > bytes.length) continue;
    const length = bytes.readUInt32LE(pos+16);
    if (length < 2 || length > 512 || pos+20+length > bytes.length) continue;
    const value = bytes.toString('latin1',pos+20,pos+20+length).replace(/\0+$/, '').trim();
    if (value.toLowerCase() === expected.toLowerCase()) matches++;
  }
  return matches >= 4;
}

module.exports = { compose, approved, overhaul, apply, split, englishUI, modernBindings };

