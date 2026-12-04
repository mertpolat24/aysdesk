use crate::win_input::DisplayBounds;
use jpeg_encoder::{ColorType, Encoder};

#[cfg(windows)]
pub fn capture_monitor_jpeg(bounds: &DisplayBounds, quality: u8) -> Option<Vec<u8>> {
    use std::mem::size_of;
    use std::ptr::null_mut;
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
    };

    let src_w = bounds.width;
    let src_h = bounds.height;
    if src_w <= 0 || src_h <= 0 {
        return None;
    }

    // Max 1280px genişlik: hem 5 kat hızlı hem WebRTC DataChannel (<200KB) sınırına her zaman sığar
    let (dst_w, dst_h) = if src_w > 1280 {
        let scale = 1280.0 / src_w as f64;
        (1280, ((src_h as f64 * scale).round() as i32).max(1))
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
        const CAPTUREBLT: u32 = 0x4000_0000;
        let ok = if dst_w == src_w && dst_h == src_h {
            BitBlt(hdc_mem, 0, 0, dst_w, dst_h, hdc_screen, bounds.x, bounds.y, SRCCOPY | CAPTUREBLT)
        } else {
            SetStretchBltMode(hdc_mem, HALFTONE as i32);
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
                SRCCOPY | CAPTUREBLT,
            )
        };

        let mut bgra = vec![0u8; (dst_w as usize) * (dst_h as usize) * 4];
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
                bgra.as_mut_ptr() as *mut _,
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

        let pixel_count = (dst_w as usize) * (dst_h as usize);
        let mut rgb = Vec::with_capacity(pixel_count * 3);
        for chunk in bgra.chunks_exact(4) {
            rgb.push(chunk[2]);
            rgb.push(chunk[1]);
            rgb.push(chunk[0]);
        }

        let mut jpeg = Vec::with_capacity(64 * 1024);
        let encoder = Encoder::new(&mut jpeg, quality);
        encoder.encode(&rgb, dst_w as u16, dst_h as u16, ColorType::Rgb).ok()?;

        // Çok karmaşık ekranlarda DataChannel sınırını (240KB) aşarsa daha düşük kalitede tekrar sıkıştır
        if jpeg.len() > 220 * 1024 {
            let mut small = Vec::with_capacity(64 * 1024);
            let enc2 = Encoder::new(&mut small, 35);
            if enc2.encode(&rgb, dst_w as u16, dst_h as u16, ColorType::Rgb).is_ok() {
                return Some(small);
            }
        }
        Some(jpeg)
    }
}
