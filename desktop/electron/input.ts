import type { RemoteControlEvent } from '@aysdesk/shared';

// Windows user32.dll native input (koffi üzerinden, C++ derleyici gerektirmez)
let user32: {
  GetSystemMetrics: (nIndex: number) => number;
  SetCursorPos: (x: number, y: number) => boolean;
  mouse_event: (dwFlags: number, dx: number, dy: number, dwData: number, dwExtraInfo: number) => void;
  keybd_event: (bVk: number, bScan: number, dwFlags: number, dwExtraInfo: number) => void;
} | null = null;

function ensureUser32() {
  if (user32 || process.platform !== 'win32') return user32;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    user32 = {
      GetSystemMetrics: lib.func('int __stdcall GetSystemMetrics(int nIndex)'),
      SetCursorPos: lib.func('bool __stdcall SetCursorPos(int X, int Y)'),
      mouse_event: lib.func(
        'void __stdcall mouse_event(uint32 dwFlags, uint32 dx, uint32 dy, int32 dwData, uintptr dwExtraInfo)',
      ),
      keybd_event: lib.func(
        'void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr dwExtraInfo)',
      ),
    };
  } catch {
    user32 = null;
  }
  return user32;
}

const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;
const KEYEVENTF_KEYUP = 0x0002;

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

function keyToVk(key: string): number | null {
  if (SPECIAL_VK[key]) return SPECIAL_VK[key];
  if (key.length === 1) {
    const code = key.toUpperCase().charCodeAt(0);
    if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a)) {
      return code;
    }
  }
  if (/^F([1-9]|1[0-2])$/.test(key)) {
    return 0x6f + Number(key.slice(1));
  }
  return null;
}

export function injectRemoteInput(evt: RemoteControlEvent): void {
  const api = ensureUser32();
  if (!api) return;

  const screenW = api.GetSystemMetrics(0) || 1920;
  const screenH = api.GetSystemMetrics(1) || 1080;

  if (evt.type === 'mouse-move') {
    api.SetCursorPos(Math.round(evt.x * screenW), Math.round(evt.y * screenH));
  } else if (evt.type === 'mouse-down') {
    api.SetCursorPos(Math.round(evt.x * screenW), Math.round(evt.y * screenH));
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTDOWN
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEDOWN
          : MOUSEEVENTF_LEFTDOWN;
    api.mouse_event(flag, 0, 0, 0, 0);
  } else if (evt.type === 'mouse-up') {
    api.SetCursorPos(Math.round(evt.x * screenW), Math.round(evt.y * screenH));
    const flag =
      evt.button === 'right'
        ? MOUSEEVENTF_RIGHTUP
        : evt.button === 'middle'
          ? MOUSEEVENTF_MIDDLEUP
          : MOUSEEVENTF_LEFTUP;
    api.mouse_event(flag, 0, 0, 0, 0);
  } else if (evt.type === 'mouse-wheel') {
    const delta = evt.deltaY > 0 ? -120 : 120;
    api.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
  } else if (evt.type === 'key-down') {
    const vk = keyToVk(evt.key);
    if (vk !== null) api.keybd_event(vk, 0, 0, 0);
  } else if (evt.type === 'key-up') {
    const vk = keyToVk(evt.key);
    if (vk !== null) api.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
  }
}
