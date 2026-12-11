import type { RemoteControlEvent } from '@aysdesk/shared';

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PointStruct {
  x: number;
  y: number;
}

let user32: {
  GetSystemMetrics: (nIndex: number) => number;
  GetCursorPos: (lpPoint: PointStruct) => boolean;
  SetCursorPos: (x: number, y: number) => boolean;
  mouse_event: (dwFlags: number, dx: number, dy: number, dwData: number, dwExtraInfo: number) => void;
  keybd_event: (bVk: number, bScan: number, dwFlags: number, dwExtraInfo: number) => void;
  SendInput: (cInputs: number, pInputs: unknown[], cbSize: number) => number;
  VkKeyScanW: (ch: number) => number;
  SetWindowDisplayAffinity: (hwnd: unknown, dwAffinity: number) => boolean;
  SendMessageW: (hwnd: number, msg: number, wParam: number, lParam: number) => number;
} | null = null;

let inputStructSize = 40; // x64 sizeof(INPUT) = 40, x86 = 28

let kernel32: {
  SetThreadExecutionState: (esFlags: number) => number;
} | null = null;

function ensureWinApis() {
  if (user32 || process.platform !== 'win32') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });

    // Win32 KEYBDINPUT inside INPUT union (40 bytes on x64, 28 bytes on x86)
    const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
      wVk: 'uint16',
      wScan: 'uint16',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
      _pad1: 'uint64',
    });
    const INPUT_KBD = koffi.struct('INPUT_KBD', {
      type: 'uint32',
      ki: KEYBDINPUT,
    });
    inputStructSize = koffi.sizeof(INPUT_KBD);

    const u32 = koffi.load('user32.dll');
    user32 = {
      GetSystemMetrics: u32.func('int __stdcall GetSystemMetrics(int nIndex)'),
      GetCursorPos: u32.func('bool __stdcall GetCursorPos(_Out_ POINT *lpPoint)'),
      SetCursorPos: u32.func('bool __stdcall SetCursorPos(int X, int Y)'),
      mouse_event: u32.func(
        'void __stdcall mouse_event(uint32 dwFlags, uint32 dx, uint32 dy, int32 dwData, uintptr dwExtraInfo)',
      ),
      keybd_event: u32.func(
        'void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr dwExtraInfo)',
      ),
      SendInput: u32.func('uint32 __stdcall SendInput(uint32 cInputs, INPUT_KBD *pInputs, int cbSize)'),
      VkKeyScanW: u32.func('short __stdcall VkKeyScanW(uint16 ch)'),
      SetWindowDisplayAffinity: u32.func(
        'bool __stdcall SetWindowDisplayAffinity(uintptr hWnd, uint32 dwAffinity)',
      ),
      SendMessageW: u32.func(
        'intptr __stdcall SendMessageW(uintptr hWnd, uint32 Msg, uintptr wParam, intptr lParam)',
      ),
    };
    const k32 = koffi.load('kernel32.dll');
    kernel32 = {
      SetThreadExecutionState: k32.func('uint32 __stdcall SetThreadExecutionState(uint32 esFlags)'),
    };
  } catch {
    user32 = null;
    kernel32 = null;
  }
}

const SM_CXSCREEN = 0;
const SM_CYSCREEN = 1;
const SM_XVIRTUALSCREEN = 76;
const SM_YVIRTUALSCREEN = 77;
const SM_CXVIRTUALSCREEN = 78;
const SM_CYVIRTUALSCREEN = 79;

const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;
const MOUSEEVENTF_VIRTUALDESK = 0x4000;
const MOUSEEVENTF_ABSOLUTE = 0x8000;

const INPUT_KEYBOARD = 1;
const KEYEVENTF_EXTENDEDKEY = 0x0001;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;

const VK_SHIFT = 0x10;
const VK_CONTROL = 0x11;
const VK_MENU = 0x12;
const VK_LSHIFT = 0xa0;
const VK_RSHIFT = 0xa1;
const VK_LCONTROL = 0xa2;
const VK_RCONTROL = 0xa3;
const VK_LMENU = 0xa4;
const VK_RMENU = 0xa5;
const VK_LWIN = 0x5b;
const VK_RWIN = 0x5c;
const VK_TAB = 0x09;
const VK_ESCAPE = 0x1b;

const WDA_EXCLUDEFROMCAPTURE = 0x00000011;
const ES_CONTINUOUS = 0x80000000;
const ES_SYSTEM_REQUIRED = 0x00000001;
const ES_DISPLAY_REQUIRED = 0x00000002;

const SPECIAL_VK: Record<string, number> = {
  Backspace: 0x08,
  Tab: 0x09,
  Enter: 0x0d,
  Shift: VK_SHIFT,
  Control: VK_CONTROL,
  Alt: VK_MENU,
  AltGraph: VK_RMENU,
  Escape: VK_ESCAPE,
  ' ': 0x20,
  PageUp: 0x21,
  PageDown: 0x22,
  End: 0x23,
  Home: 0x24,
  ArrowLeft: 0x25,
  ArrowUp: 0x26,
  ArrowRight: 0x27,
  ArrowDown: 0x28,
  Delete: 0x2e,
  Meta: VK_LWIN,
};

const EXTENDED_VKS = new Set([
  0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2e, VK_LWIN, VK_RWIN, VK_RMENU, VK_RCONTROL,
]);

const ALL_MODIFIERS = [
  VK_SHIFT,
  VK_LSHIFT,
  VK_RSHIFT,
  VK_CONTROL,
  VK_LCONTROL,
  VK_RCONTROL,
  VK_MENU,
  VK_LMENU,
  VK_RMENU,
  VK_LWIN,
  VK_RWIN,
];

export function releaseAllModifiers(): void {
  ensureWinApis();
  if (!user32) return;
  for (const vk of ALL_MODIFIERS) {
    const ext = EXTENDED_VKS.has(vk) ? KEYEVENTF_EXTENDEDKEY : 0;
    user32.keybd_event(vk, 0, ext | KEYEVENTF_KEYUP, 0);
  }
}

function sendUnicodeChar(ch: string, isDown: boolean): boolean {
  if (!user32 || ch.length !== 1) return false;
  try {
    const code = ch.charCodeAt(0);
    const flags = KEYEVENTF_UNICODE | (isDown ? 0 : KEYEVENTF_KEYUP);
    const sent = user32.SendInput(
      1,
      [{ type: INPUT_KEYBOARD, ki: { wVk: 0, wScan: code, dwFlags: flags, time: 0, dwExtraInfo: 0, _pad1: 0 } }],
      inputStructSize,
    );
    return sent > 0;
  } catch {
    return false;
  }
}

function sendCharViaVkKeyScan(key: string, isDown: boolean): boolean {
  if (!user32 || key.length !== 1) return false;
  const res = user32.VkKeyScanW(key.charCodeAt(0));
  if (res === -1) return false;
  const vk = res & 0xff;
  const shiftState = (res >> 8) & 0xff;
  const needShift = Boolean(shiftState & 1);
  const needCtrl = Boolean(shiftState & 2);
  const needAlt = Boolean(shiftState & 4);

  if (isDown) {
    if (needCtrl) user32.keybd_event(VK_CONTROL, 0, 0, 0);
    if (needAlt) user32.keybd_event(VK_MENU, 0, 0, 0);
    if (needShift) user32.keybd_event(VK_SHIFT, 0, 0, 0);
    user32.keybd_event(vk, 0, 0, 0);
  } else {
    user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
    if (needShift) user32.keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0);
    if (needAlt) user32.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
    if (needCtrl) user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0);
  }
  return true;
}

function keyToSpecialVk(key: string): number | null {
  if (SPECIAL_VK[key]) return SPECIAL_VK[key];
  if (/^F([1-9]|1[0-2])$/.test(key)) {
    return 0x6f + Number(key.slice(1));
  }
  return null;
}

function sendShortcut(name: 'alt-tab' | 'win' | 'win-d' | 'task-manager' | 'ctrl-alt-del'): void {
  if (!user32) return;
  releaseAllModifiers();
  if (name === 'win') {
    user32.keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY, 0);
    user32.keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
  } else if (name === 'win-d') {
    user32.keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY, 0);
    user32.keybd_event(0x44, 0, 0, 0); // 'D'
    user32.keybd_event(0x44, 0, KEYEVENTF_KEYUP, 0);
    user32.keybd_event(VK_LWIN, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
  } else if (name === 'alt-tab') {
    user32.keybd_event(VK_MENU, 0, 0, 0);
    user32.keybd_event(VK_TAB, 0, 0, 0);
    user32.keybd_event(VK_TAB, 0, KEYEVENTF_KEYUP, 0);
    user32.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
  } else if (name === 'task-manager') {
    user32.keybd_event(VK_CONTROL, 0, 0, 0);
    user32.keybd_event(VK_SHIFT, 0, 0, 0);
    user32.keybd_event(VK_ESCAPE, 0, 0, 0);
    user32.keybd_event(VK_ESCAPE, 0, KEYEVENTF_KEYUP, 0);
    user32.keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0);
    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0);
  }
}

export function excludeWindowFromCapture(nativeHandleBuf: Buffer): boolean {
  ensureWinApis();
  if (!user32 || !nativeHandleBuf || nativeHandleBuf.length < 4) return false;
  try {
    const hwnd =
      nativeHandleBuf.length >= 8
        ? Number(nativeHandleBuf.readBigUInt64LE(0))
        : nativeHandleBuf.readUInt32LE(0);
    return user32.SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE);
  } catch {
    return false;
  }
}

export function wakeDisplay(): void {
  ensureWinApis();
  try {
    kernel32?.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED);
    user32?.SendMessageW(0xffff, 0x0112, 0xf170, -1);
    user32?.mouse_event(MOUSEEVENTF_MOVE, 1, 0, 0, 0);
    user32?.mouse_event(MOUSEEVENTF_MOVE, -1, 0, 0, 0);
  } catch {
    // ignore
  }
}

let isRemoteDragging = false;
let savedLocalCursor: PointStruct | null = null;
let lastInjectedCursor: PointStruct | null = null;
let restoreCursorTimer: ReturnType<typeof setTimeout> | null = null;

export function resetRemoteInputState(): void {
  isRemoteDragging = false;
  releaseAllModifiers();
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  if (savedLocalCursor && user32) {
    const restore = savedLocalCursor;
    savedLocalCursor = null;
    lastInjectedCursor = null;
    user32.SetCursorPos(restore.x, restore.y);
  } else {
    savedLocalCursor = null;
    lastInjectedCursor = null;
  }
}

function captureLocalCursorIfIdle(): void {
  if (!user32) return;
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  if (!savedLocalCursor) {
    const pt: PointStruct = { x: 0, y: 0 };
    if (user32.GetCursorPos(pt)) {
      savedLocalCursor = { x: pt.x, y: pt.y };
    }
  }
}

function scheduleRestoreLocalCursor(delayMs = 35): void {
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  if (!savedLocalCursor) return;
  restoreCursorTimer = setTimeout(() => {
    restoreCursorTimer = null;
    if (!isRemoteDragging && savedLocalCursor && user32) {
      const restore = savedLocalCursor;
      const expected = lastInjectedCursor;
      savedLocalCursor = null;
      lastInjectedCursor = null;
      // Host kullanıcısı fareyi kendisi hareket ettirdiyse onun elinden geri çekme
      const curr: PointStruct = { x: 0, y: 0 };
      if (expected && user32.GetCursorPos(curr)) {
        if (Math.abs(curr.x - expected.x) > 8 || Math.abs(curr.y - expected.y) > 8) {
          return;
        }
      }
      user32.SetCursorPos(restore.x, restore.y);
    }
  }, delayMs);
}

function moveAbsolutePhysical(p: PointStruct): void {
  if (!user32) return;
  lastInjectedCursor = p;
  user32.SetCursorPos(p.x, p.y);
  // Virtual Desktop mutlak MOVE olayı göndererek Windows Taskbar / Start Menu hit-test'ini uyandır
  const vx = user32.GetSystemMetrics(SM_XVIRTUALSCREEN) || 0;
  const vy = user32.GetSystemMetrics(SM_YVIRTUALSCREEN) || 0;
  const vw = user32.GetSystemMetrics(SM_CXVIRTUALSCREEN) || user32.GetSystemMetrics(SM_CXSCREEN) || 1920;
  const vh = user32.GetSystemMetrics(SM_CYVIRTUALSCREEN) || user32.GetSystemMetrics(SM_CYSCREEN) || 1080;
  const absX = Math.max(0, Math.min(65535, Math.round(((p.x - vx) * 65535) / Math.max(1, vw - 1))));
  const absY = Math.max(0, Math.min(65535, Math.round(((p.y - vy) * 65535) / Math.max(1, vh - 1))));
  user32.mouse_event(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, absX, absY, 0, 0);
}

function toPhysicalPoint(normX: number, normY: number, bounds?: DisplayBounds): PointStruct {
  const bx = bounds ? bounds.x : 0;
  const by = bounds ? bounds.y : 0;
  const bw = bounds ? bounds.width : user32?.GetSystemMetrics(SM_CXSCREEN) || 1920;
  const bh = bounds ? bounds.height : user32?.GetSystemMetrics(SM_CYSCREEN) || 1080;
  const clampedX = Math.max(0, Math.min(1, normX));
  const clampedY = Math.max(0, Math.min(1, normY));
  return {
    x: Math.round(bx + clampedX * Math.max(1, bw - 1)),
    y: Math.round(by + clampedY * Math.max(1, bh - 1)),
  };
}

export function injectRemoteInput(evt: RemoteControlEvent, bounds?: DisplayBounds): void {
  ensureWinApis();
  if (!user32) return;

  if (evt.type === 'release-modifiers') {
    releaseAllModifiers();
    return;
  }

  if (evt.type === 'shortcut') {
    sendShortcut(evt.name);
    return;
  }

  if (evt.type === 'mouse-move') {
    if (isRemoteDragging) {
      moveAbsolutePhysical(toPhysicalPoint(evt.x, evt.y, bounds));
    }
  } else if (evt.type === 'mouse-down') {
    captureLocalCursorIfIdle();
    isRemoteDragging = true;
    moveAbsolutePhysical(toPhysicalPoint(evt.x, evt.y, bounds));
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTDOWN
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEDOWN
          : MOUSEEVENTF_LEFTDOWN;
    user32.mouse_event(flag, 0, 0, 0, 0);
  } else if (evt.type === 'mouse-up') {
    isRemoteDragging = false;
    moveAbsolutePhysical(toPhysicalPoint(evt.x, evt.y, bounds));
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTUP
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEUP
          : MOUSEEVENTF_LEFTUP;
    user32.mouse_event(flag, 0, 0, 0, 0);
    scheduleRestoreLocalCursor(35);
  } else if (evt.type === 'mouse-wheel') {
    const delta = evt.deltaY > 0 ? -120 : 120;
    if (typeof evt.x === 'number' && typeof evt.y === 'number') {
      captureLocalCursorIfIdle();
      moveAbsolutePhysical(toPhysicalPoint(evt.x, evt.y, bounds));
      user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
      scheduleRestoreLocalCursor(35);
    } else {
      user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
    }
  } else if (evt.type === 'key-down') {
    const special = keyToSpecialVk(evt.key);
    if (special !== null) {
      const ext = EXTENDED_VKS.has(special) ? KEYEVENTF_EXTENDEDKEY : 0;
      user32.keybd_event(special, 0, ext, 0);
    } else if (evt.key.length === 1 && !evt.ctrl && !evt.alt && !evt.meta) {
      // Unicode enjeksiyonu: klavye düzeni / takılı AltGr olmadan (t->₺, s->ß engellenir) birebir karakter yazar
      if (!sendUnicodeChar(evt.key, true)) {
        sendCharViaVkKeyScan(evt.key, true);
      }
    } else {
      sendCharViaVkKeyScan(evt.key, true);
    }
  } else if (evt.type === 'key-up') {
    const special = keyToSpecialVk(evt.key);
    if (special !== null) {
      const ext = EXTENDED_VKS.has(special) ? KEYEVENTF_EXTENDEDKEY : 0;
      user32.keybd_event(special, 0, ext | KEYEVENTF_KEYUP, 0);
    } else if (evt.key.length === 1) {
      if (!sendUnicodeChar(evt.key, false)) {
        sendCharViaVkKeyScan(evt.key, false);
      }
    }
  }
}
