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
  VkKeyScanW: (ch: number) => number;
  SetWindowDisplayAffinity: (hwnd: unknown, dwAffinity: number) => boolean;
  SendMessageW: (hwnd: number, msg: number, wParam: number, lParam: number) => number;
} | null = null;

let kernel32: {
  SetThreadExecutionState: (esFlags: number) => number;
} | null = null;

function ensureWinApis() {
  if (user32 || process.platform !== 'win32') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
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

const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;
const KEYEVENTF_KEYUP = 0x0002;
const VK_SHIFT = 0x10;
const VK_CONTROL = 0x11;
const VK_MENU = 0x12;

const WDA_EXCLUDEFROMCAPTURE = 0x00000011;
const ES_CONTINUOUS = 0x80000000;
const ES_SYSTEM_REQUIRED = 0x00000001;
const ES_DISPLAY_REQUIRED = 0x00000002;

const SPECIAL_VK: Record<string, number> = {
  Backspace: 0x08,
  Tab: 0x09,
  Enter: 0x0d,
  Shift: 0x10,
  Control: 0x11,
  Alt: 0x12,
  Escape: 0x1b,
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
  Meta: 0x5b,
};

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
let restoreCursorTimer: ReturnType<typeof setTimeout> | null = null;

export function resetRemoteInputState(): void {
  isRemoteDragging = false;
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  if (savedLocalCursor && user32) {
    const restore = savedLocalCursor;
    savedLocalCursor = null;
    user32.SetCursorPos(restore.x, restore.y);
  } else {
    savedLocalCursor = null;
  }
}

function captureLocalCursorIfIdle(): void {
  if (!user32) return;
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  // Çift tıklama / ardışık tıklamada daha önce kaydettiğimiz gerçek yerel konumu koru!
  if (!savedLocalCursor) {
    const pt: PointStruct = { x: 0, y: 0 };
    if (user32.GetCursorPos(pt)) {
      savedLocalCursor = { x: pt.x, y: pt.y };
    }
  }
}

function scheduleRestoreLocalCursor(delayMs = 12): void {
  if (restoreCursorTimer) {
    clearTimeout(restoreCursorTimer);
    restoreCursorTimer = null;
  }
  if (!savedLocalCursor) return;
  restoreCursorTimer = setTimeout(() => {
    restoreCursorTimer = null;
    if (!isRemoteDragging && savedLocalCursor && user32) {
      const restore = savedLocalCursor;
      savedLocalCursor = null;
      user32.SetCursorPos(restore.x, restore.y);
    }
  }, delayMs);
}

function toPhysicalPoint(normX: number, normY: number, bounds?: DisplayBounds): PointStruct {
  const bx = bounds ? bounds.x : 0;
  const by = bounds ? bounds.y : 0;
  const bw = bounds ? bounds.width : user32?.GetSystemMetrics(0) || 1920;
  const bh = bounds ? bounds.height : user32?.GetSystemMetrics(1) || 1080;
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

  if (evt.type === 'mouse-move') {
    if (isRemoteDragging) {
      const p = toPhysicalPoint(evt.x, evt.y, bounds);
      user32.SetCursorPos(p.x, p.y);
    }
  } else if (evt.type === 'mouse-down') {
    captureLocalCursorIfIdle();
    isRemoteDragging = true;
    const p = toPhysicalPoint(evt.x, evt.y, bounds);
    user32.SetCursorPos(p.x, p.y);
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTDOWN
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEDOWN
          : MOUSEEVENTF_LEFTDOWN;
    user32.mouse_event(flag, 0, 0, 0, 0);
  } else if (evt.type === 'mouse-up') {
    isRemoteDragging = false;
    const p = toPhysicalPoint(evt.x, evt.y, bounds);
    user32.SetCursorPos(p.x, p.y);
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTUP
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEUP
          : MOUSEEVENTF_LEFTUP;
    user32.mouse_event(flag, 0, 0, 0, 0);
    scheduleRestoreLocalCursor(12);
  } else if (evt.type === 'mouse-wheel') {
    const delta = evt.deltaY > 0 ? -120 : 120;
    if (typeof evt.x === 'number' && typeof evt.y === 'number') {
      captureLocalCursorIfIdle();
      const p = toPhysicalPoint(evt.x, evt.y, bounds);
      user32.SetCursorPos(p.x, p.y);
      user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
      scheduleRestoreLocalCursor(12);
    } else {
      user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
    }
  } else if (evt.type === 'key-down') {
    const special = keyToSpecialVk(evt.key);
    if (special !== null) {
      user32.keybd_event(special, 0, 0, 0);
    } else {
      sendCharViaVkKeyScan(evt.key, true);
    }
  } else if (evt.type === 'key-up') {
    const special = keyToSpecialVk(evt.key);
    if (special !== null) {
      user32.keybd_event(special, 0, KEYEVENTF_KEYUP, 0);
    } else {
      sendCharViaVkKeyScan(evt.key, false);
    }
  }
}
