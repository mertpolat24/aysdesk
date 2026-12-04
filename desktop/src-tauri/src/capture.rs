use crate::win_input::DisplayBounds;
use jpeg_encoder::{ColorType, Encoder};
use std::sync::Mutex;
use std::time::{Duration, Instant};

struct CaptureBuffers {
    bgra: Vec<u8>,
    rgb: Vec<u8>,
    jpeg: Vec<u8>,
    last_hash: u64,
    last_sent: Option<Instant>,
}

static BUFFERS: Mutex<CaptureBuffers> = Mutex::new(CaptureBuffers {
    bgra: Vec::new(),
    rgb: Vec::new(),
    jpeg: Vec::new(),
    last_hash: 0,
    last_sent: None,
});

pub fn reset_capture_diff() {
    if let Ok(mut b) = BUFFERS.lock() {
        b.last_hash = 0;
        b.last_sent = None;
    }
}

#[cfg(windows)]
pub fn capture_monitor_jpeg(
    bounds: &DisplayBounds,
    quality: u8,
    max_width: i32,
    force_keyframe: bool,
) -> Option<Vec<u8>> {
    use std::mem::size_of;
    use std::ptr::null_mut;
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, SetBrushOrgEx, SetStretchBltMode, StretchBlt,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        DrawIconEx, GetCursorInfo, GetIconInfo, CURSORINFO, CURSOR_SHOWING, DI_NORMAL, ICONINFO,
    };

    let src_w = bounds.width;
    let src_h = bounds.height;
    if src_w <= 0 || src_h <= 0 {
        return None;
    }

    let cap_w = max_width.clamp(1024, 1920);
    // Orijinal genişlik <= cap_w ise 1:1 BitBlt (sıfır bozulma, en yüksek netlik ve hız);
    // daha büyükse HALFTONE + SetBrushOrgEx ile keskin ölçekleme (asla COLORONCOLOR piksel atlama yok)
    let (dst_w, dst_h) = if src_w > cap_w {
        let scale = cap_w as f64 / src_w as f64;
        (cap_w, ((src_h as f64 * scale).round() as i32).max(1))
    } else {
        (src_w, src_h)
    };

    unsafe {
        let hdc_screen = GetDC(null_mut());
        if hdc_screen.is_null() {
            return None;
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        if hdc_mem.is_null() {
            ReleaseDC(null_mut(), hdc_screen);
            return None;
        }
        let hbm = CreateCompatibleBitmap(hdc_screen, dst_w, dst_h);
        if hbm.is_null() {
            DeleteDC(hdc_mem);
            ReleaseDC(null_mut(), hdc_screen);
            return None;
        }

        let old = SelectObject(hdc_mem, hbm);
        let ok = if dst_w == src_w && dst_h == src_h {
            BitBlt(hdc_mem, 0, 0, dst_w, dst_h, hdc_screen, bounds.x, bounds.y, SRCCOPY)
        } else {
            SetStretchBltMode(hdc_mem, HALFTONE as i32);
            SetBrushOrgEx(hdc_mem, 0, 0, null_mut());
            StretchBlt(
                hdc_mem,
                0,
                0,
                dst_w,
                dst_h,
                hdc_screen,
                bounds.x,
                bounds.y,
                src_w,
                src_h,
                SRCCOPY,
            )
        };

        // Birebir AnyDesk davranışı: kontrol host'tayken host'un imlecini kareye çiz;
        // kontrol bağlanandayken çizme (çift imleç oluşmaz).
        if ok != 0 && crate::win_input::is_host_owning_cursor() {
            let mut ci: CURSORINFO = std::mem::zeroed();
            ci.cbSize = size_of::<CURSORINFO>() as u32;
            if GetCursorInfo(&mut ci) != 0 && (ci.flags & CURSOR_SHOWING) != 0 && !ci.hCursor.is_null() {
                let cx = ci.ptScreenPos.x;
                let cy = ci.ptScreenPos.y;
                if cx >= bounds.x
                    && cx < bounds.x + src_w
                    && cy >= bounds.y
                    && cy < bounds.y + src_h
                {
                    let mut ii: ICONINFO = std::mem::zeroed();
                    let (hx, hy) = if GetIconInfo(ci.hCursor, &mut ii) != 0 {
                        if !ii.hbmMask.is_null() {
                            DeleteObject(ii.hbmMask);
                        }
                        if !ii.hbmColor.is_null() {
                            DeleteObject(ii.hbmColor);
                        }
                        (ii.xHotspot as i32, ii.yHotspot as i32)
                    } else {
                        (0, 0)
                    };
                    let sx = dst_w as f64 / src_w as f64;
                    let sy = dst_h as f64 / src_h as f64;
                    let draw_x = ((cx - bounds.x - hx) as f64 * sx).round() as i32;
                    let draw_y = ((cy - bounds.y - hy) as f64 * sy).round() as i32;
                    DrawIconEx(hdc_mem, draw_x, draw_y, ci.hCursor, 0, 0, 0, null_mut(), DI_NORMAL);
                }
            }
        }

        let mut bufs = BUFFERS.lock().ok()?;
        let pixel_count = (dst_w as usize) * (dst_h as usize);
        let bgra_len = pixel_count * 4;
        if bufs.bgra.len() != bgra_len {
            bufs.bgra.resize(bgra_len, 0);
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: dst_w,
                biHeight: -dst_h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed(); 1],
        };

        let lines = if ok != 0 {
            GetDIBits(
                hdc_mem,
                hbm,
                0,
                dst_h as u32,
                bufs.bgra.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(hdc_mem, old);
        DeleteObject(hbm);
        DeleteDC(hdc_mem);
        ReleaseDC(null_mut(), hdc_screen);

        if lines == 0 {
            return None;
        }

        // Hızlı FNV-1a örnekleme hash'i: ekran değişmediyse 0 byte gönder (ağ tıkanmasını ve bufferbloat'u önler)
        let mut h: u64 = 0xcbf29ce484222325;
        let step = 64 * 4; // her 64. piksel (~0.04ms)
        let mut idx = 0usize;
        while idx + 3 < bgra_len {
            let v = u32::from_le_bytes([
                bufs.bgra[idx],
                bufs.bgra[idx + 1],
                bufs.bgra[idx + 2],
                0,
            ]) as u64;
            h ^= v;
            h = h.wrapping_mul(0x100000001b3);
            idx += step;
        }
        let now = Instant::now();
        let due_keyframe = bufs
            .last_sent
            .map(|t| now.duration_since(t) >= Duration::from_secs(2))
            .unwrap_or(true);
        if !force_keyframe && !due_keyframe && h == bufs.last_hash {
            return None;
        }
        bufs.last_hash = h;
        bufs.last_sent = Some(now);

        let rgb_len = pixel_count * 3;
        if bufs.rgb.len() != rgb_len {
            bufs.rgb.resize(rgb_len, 0);
        }
        let CaptureBuffers { bgra, rgb, jpeg, .. } = &mut *bufs;
        for (src, dst) in bgra.chunks_exact(4).zip(rgb.chunks_exact_mut(3)) {
            dst[0] = src[2];
            dst[1] = src[1];
            dst[2] = src[0];
        }

        jpeg.clear();
        let q = quality.clamp(35, 85);
        let encoder = Encoder::new(&mut *jpeg, q);
        encoder.encode(rgb, dst_w as u16, dst_h as u16, ColorType::Rgb).ok()?;

        if jpeg.len() > 420 * 1024 && q > 48 {
            jpeg.clear();
            let enc2 = Encoder::new(&mut *jpeg, 48);
            enc2.encode(rgb, dst_w as u16, dst_h as u16, ColorType::Rgb).ok()?;
        }
        Some(jpeg.clone())
    }
}
