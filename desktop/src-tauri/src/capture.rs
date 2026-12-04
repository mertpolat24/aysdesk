use crate::win_input::DisplayBounds;
use jpeg_encoder::{ColorType, Encoder};

#[cfg(windows)]
pub fn capture_monitor_jpeg(bounds: &DisplayBounds, quality: u8) -> Option<Vec<u8>> {
    use std::mem::size_of;
    use std::ptr::null_mut;
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };

    let w = bounds.width;
    let h = bounds.height;
    if w <= 0 || h <= 0 {
        return None;
    }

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
        let hbm = CreateCompatibleBitmap(hdc_screen, w, h);
        if hbm.is_null() {
            DeleteDC(hdc_mem);
            ReleaseDC(null_mut(), hdc_screen);
            return None;
        }

        let old = SelectObject(hdc_mem, hbm);
        // CAPTUREBLT (0x40000000) Windows 10/11 DWM & katmanlı pencerelerin siyah çıkmasını önler
        const CAPTUREBLT: u32 = 0x4000_0000;
        let ok = BitBlt(hdc_mem, 0, 0, w, h, hdc_screen, bounds.x, bounds.y, SRCCOPY | CAPTUREBLT);

        let mut bgra = vec![0u8; (w as usize) * (h as usize) * 4];
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down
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
                h as u32,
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

        // BGRA -> RGB (jpeg-encoder 65% quality = ~3-4ms, ~45-80KB per frame)
        let pixel_count = (w as usize) * (h as usize);
        let mut rgb = Vec::with_capacity(pixel_count * 3);
        for chunk in bgra.chunks_exact(4) {
            rgb.push(chunk[2]); // R
            rgb.push(chunk[1]); // G
            rgb.push(chunk[0]); // B
        }

        let mut jpeg = Vec::with_capacity(64 * 1024);
        let encoder = Encoder::new(&mut jpeg, quality);
        encoder.encode(&rgb, w as u16, h as u16, ColorType::Rgb).ok()?;
        Some(jpeg)
    }
}
