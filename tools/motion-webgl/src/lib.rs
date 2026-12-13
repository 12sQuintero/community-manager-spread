//! Motor de motion graphics de demostración: Rust → Wasm. Genera cada fotograma como triángulos coloreados
//! (x, y, r, g, b, a) en píxeles del lienzo 1080×1920; JavaScript los sube a WebGL2 y dibuja. Sin dependencias.
#![no_std]
use core::f32::consts::PI;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }

const MAXV: usize = 60_000;
static mut V: [f32; MAXV * 6] = [0.0; MAXV * 6];
static mut N: usize = 0;
static mut SER: [f32; 512] = [0.0; 512];
static mut SN: usize = 0;

#[no_mangle] pub extern "C" fn verts() -> *const f32 { core::ptr::addr_of!(V) as *const f32 }
#[no_mangle] pub extern "C" fn series() -> *mut f32 { core::ptr::addr_of_mut!(SER) as *mut f32 }
/// Cámara actual (para que Canvas 2D coloque los rótulos en el mismo sitio que WebGL).
#[no_mangle] pub extern "C" fn cam_s() -> f32 { unsafe { CAM.s } }
#[no_mangle] pub extern "C" fn cam_x() -> f32 { unsafe { CAM.cx } }
#[no_mangle] pub extern "C" fn cam_y() -> f32 { unsafe { CAM.cy } }
#[no_mangle] pub extern "C" fn pt_x(i: usize) -> f32 { pt(i).0 }
#[no_mangle] pub extern "C" fn pt_y(i: usize) -> f32 { pt(i).1 }
#[no_mangle] pub extern "C" fn min_i() -> usize { argmin() }
#[no_mangle] pub extern "C" fn set_len(n: usize) { unsafe { SN = n.min(512) } }

type C = [f32; 4];
fn hex(h: u32, a: f32) -> C { [((h >> 16) & 255) as f32 / 255.0, ((h >> 8) & 255) as f32 / 255.0, (h & 255) as f32 / 255.0, a] }

struct Cam { s: f32, cx: f32, cy: f32 }
static mut CAM: Cam = Cam { s: 1.0, cx: 540.0, cy: 960.0 };
fn cam(x: f32, y: f32) -> (f32, f32) { unsafe { ((x - CAM.cx) * CAM.s + 540.0, (y - CAM.cy) * CAM.s + 960.0) } }

fn push(x: f32, y: f32, c: C) {
    unsafe {
        if N >= MAXV { return; }
        let i = N * 6;
        V[i] = x; V[i + 1] = y; V[i + 2] = c[0]; V[i + 3] = c[1]; V[i + 4] = c[2]; V[i + 5] = c[3];
        N += 1;
    }
}
fn tri(a: (f32, f32), b: (f32, f32), c: (f32, f32), ca: C, cb: C, cc: C) { push(a.0, a.1, ca); push(b.0, b.1, cb); push(c.0, c.1, cc); }
/// Cuadrilátero en coordenadas de mundo (pasa por la cámara) o de pantalla.
fn quad(x: f32, y: f32, w: f32, h: f32, c: C, world: bool) {
    let f = |px: f32, py: f32| if world { cam(px, py) } else { (px, py) };
    let (a, b, cc, d) = (f(x, y), f(x + w, y), f(x + w, y + h), f(x, y + h));
    tri(a, b, cc, c, c, c); tri(a, cc, d, c, c, c);
}
fn seg(p: (f32, f32), q: (f32, f32), w: f32, c: C) {
    let (a, b) = (cam(p.0, p.1), cam(q.0, q.1));
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let l = libm_sqrt(dx * dx + dy * dy).max(0.001);
    let (nx, ny) = (-dy / l * w / 2.0, dx / l * w / 2.0);
    tri((a.0 + nx, a.1 + ny), (b.0 + nx, b.1 + ny), (b.0 - nx, b.1 - ny), c, c, c);
    tri((a.0 + nx, a.1 + ny), (b.0 - nx, b.1 - ny), (a.0 - nx, a.1 - ny), c, c, c);
}
fn ring(x: f32, y: f32, r: f32, w: f32, c: C) {
    let (cx, cy) = cam(x, y);
    let s = unsafe { CAM.s };
    let n = 48;
    for k in 0..n {
        let (a0, a1) = (k as f32 / n as f32 * 2.0 * PI, (k + 1) as f32 / n as f32 * 2.0 * PI);
        let (r0, r1) = ((r - w / 2.0) * s, (r + w / 2.0) * s);
        let p = |a: f32, rr: f32| (cx + cosf(a) * rr, cy + sinf(a) * rr);
        tri(p(a0, r0), p(a1, r0), p(a1, r1), c, c, c); tri(p(a0, r0), p(a1, r1), p(a0, r1), c, c, c);
    }
}
fn disc(x: f32, y: f32, r: f32, c: C) {
    let (cx, cy) = cam(x, y);
    let s = unsafe { CAM.s };
    let n = 32;
    for k in 0..n {
        let (a0, a1) = (k as f32 / n as f32 * 2.0 * PI, (k + 1) as f32 / n as f32 * 2.0 * PI);
        tri((cx, cy), (cx + cosf(a0) * r * s, cy + sinf(a0) * r * s), (cx + cosf(a1) * r * s, cy + sinf(a1) * r * s), c, c, c);
    }
}

// trigonometría y raíz sin std (series cortas suficientes para gráficos)
fn sinf(x: f32) -> f32 { let mut x = x % (2.0 * PI); if x > PI { x -= 2.0 * PI } if x < -PI { x += 2.0 * PI }
    let x2 = x * x; x * (1.0 - x2 / 6.0 * (1.0 - x2 / 20.0 * (1.0 - x2 / 42.0 * (1.0 - x2 / 72.0)))) }
fn cosf(x: f32) -> f32 { sinf(x + PI / 2.0) }
fn libm_sqrt(x: f32) -> f32 { if x <= 0.0 { return 0.0 } let mut g = x; for _ in 0..12 { g = 0.5 * (g + x / g) } g }

fn clamp01(x: f32) -> f32 { if x < 0.0 { 0.0 } else if x > 1.0 { 1.0 } else { x } }
fn ease(x: f32) -> f32 { let x = clamp01(x); if x < 0.5 { 2.0 * x * x } else { 1.0 - (-2.0 * x + 2.0) * (-2.0 * x + 2.0) / 2.0 } }
fn back(x: f32) -> f32 { let x = clamp01(x); let c = 2.2; 1.0 + (c + 1.0) * (x - 1.0) * (x - 1.0) * (x - 1.0) + c * (x - 1.0) * (x - 1.0) }
fn lerp(a: f32, b: f32, k: f32) -> f32 { a + (b - a) * k }

// geometría del gráfico (mundo)
const GX: f32 = 120.0; const GW: f32 = 840.0; const GY: f32 = 700.0; const GH: f32 = 520.0;
fn pt(i: usize) -> (f32, f32) {
    unsafe {
        let n = SN.max(2);
        let (mut lo, mut hi) = (f32::MAX, f32::MIN);
        for k in 0..n { lo = lo.min(SER[k]); hi = hi.max(SER[k]); }
        (GX + i as f32 / (n - 1) as f32 * GW, GY + GH - (SER[i] - lo) / (hi - lo).max(0.001) * GH)
    }
}
fn argmin() -> usize { unsafe { let mut m = 0; for k in 0..SN { if SER[k] < SER[m] { m = k } } m } }

/// Fotograma en el instante `t` (s). Devuelve el número de vértices.
#[no_mangle]
pub extern "C" fn frame(t: f32) -> usize {
    unsafe { N = 0; }
    let n = unsafe { SN };
    if n < 2 { return 0; }
    let (lo_i, end_i) = (argmin(), n - 1);
    let (tr, en) = (pt(lo_i), pt(end_i));
    // cámara por tramos: plano general → mínimo → final → abre
    let mid = (540.0, 960.0);
    let keys: [(f32, (f32, f32), f32); 5] = [(1.6, mid, 1.0), (2.6, tr, 1.45), (4.6, en, 1.45), (6.8, mid, 1.0), (99.0, mid, 1.0)];
    let mut prev = (0.0, mid, 1.0);
    let (mut c, mut s) = (mid, 1.0);
    for &(at, p, z) in keys.iter() {
        if t < at { let k = ease((t - prev.0) / 0.9); c = (lerp(prev.1 .0, p.0, k), lerp(prev.1 .1, p.1, k)); s = lerp(prev.2, z, k); break; }
        prev = (at, p, z); c = p; s = z;
    }
    unsafe { CAM = Cam { s, cx: c.0, cy: c.1 }; }

    // fondo: degradado terminal y rejilla tenue
    let (b0, b1) = (hex(0x0b0e14, 1.0), hex(0x131722, 1.0));
    tri((0.0, 0.0), (1080.0, 0.0), (1080.0, 1920.0), b0, b0, b1); tri((0.0, 0.0), (1080.0, 1920.0), (0.0, 1920.0), b0, b1, b1);
    let g = hex(0xffb000, 0.06);
    let mut y = GY; while y <= GY + GH + 1.0 { seg((GX, y), (GX + GW, y), 2.0, g); y += GH / 4.0; }

    // la línea se dibuja de izquierda a derecha en 1,4 s
    let shown = ((n - 1) as f32 * clamp01(t / 1.4)) as usize;
    let up = hex(0x26a69a, 1.0);
    for i in 0..shown {
        let (a, b) = (pt(i), pt(i + 1));
        // área bajo la curva
        let base = GY + GH;
        let (pa, pb, qa, qb) = (cam(a.0, a.1), cam(b.0, b.1), cam(a.0, base), cam(b.0, base));
        let top = hex(0x26a69a, 0.28); let bot = hex(0x26a69a, 0.0);
        tri(pa, pb, qb, top, top, bot); tri(pa, qb, qa, top, bot, bot);
        seg(a, b, 6.0, up);
    }
    // puntos y ondas cuando la voz los nombra
    if t > 1.5 { disc(tr.0, tr.1, 14.0, hex(0xef5350, 1.0)); }
    if t > 1.5 { disc(en.0, en.1, 14.0, up); }
    for &(at, p) in [(2.7, tr), (4.7, en)].iter() {
        let k = (t - at) / 1.1;
        if k > 0.0 && k < 1.0 { ring(p.0, p.1, 20.0 + 70.0 * k, 6.0, hex(0xffb000, 1.0 - k)); }
    }

    // firma final: el «?» entra con mueca y se endereza (pantalla, sin cámara)
    let ts = 8.6;
    if t > ts {
        let a = clamp01((t - ts) / 0.15);
        quad(0.0, 0.0, 1080.0, 1920.0, hex(0x0b0e14, a), false);
        let grim = t < ts + 0.55;
        let sc = if grim { back((t - ts - 0.05) / 0.35) } else { 1.0 + 0.12 * (1.0 - back((t - ts - 0.55) / 0.3)) };
        let rot = if grim { -9.0 * PI / 180.0 } else { 0.0 };
        mascot(540.0, 860.0, 30.0 * sc, rot, grim);
    }
    unsafe { N }
}

const GRID: [&[u8; 9]; 14] = [b"..XXXXX..", b".XXXXXXX.", b"XXXXXXXXX", b"XXEEXEEXX", b"XXEEXEEXX", b"XXXXXXXXX", b"XXXMMMXXX",
    b"......XXX", b".....XXX.", b"....XXX..", b"....XXX..", b".........", b"....XXX..", b"....XXX.."];
fn mascot(cx: f32, cy: f32, cell: f32, rot: f32, grim: bool) {
    let (cs, sn) = (cosf(rot), sinf(rot));
    let r = |x: f32, y: f32| { let (dx, dy) = (x - cx, y - cy); (cx + dx * cs - dy * sn, cy + dx * sn + dy * cs) };
    let ox = cx - 4.5 * cell; let oy = cy - 7.0 * cell;
    let white = hex(0xffffff, 1.0); let dark = hex(0x0b0e14, 1.0);
    for (y, row) in GRID.iter().enumerate() {
        for (x, ch) in row.iter().enumerate() {
            let col = match ch { b'X' => white, b'E' => if grim { white } else { dark }, b'M' => dark, _ => continue };
            let (x0, y0) = (ox + x as f32 * cell, oy + y as f32 * cell);
            tri(r(x0, y0), r(x0 + cell, y0), r(x0 + cell, y0 + cell), col, col, col);
            tri(r(x0, y0), r(x0 + cell, y0 + cell), r(x0, y0 + cell), col, col, col);
        }
    }
    if grim {
        // ojos entornados y cejas fruncidas
        for &x in [2.0f32, 5.0].iter() {
            let (x0, y0) = (ox + x * cell, oy + 3.8 * cell);
            tri(r(x0, y0), r(x0 + 2.0 * cell, y0), r(x0 + 2.0 * cell, y0 + 0.8 * cell), dark, dark, dark);
            tri(r(x0, y0), r(x0 + 2.0 * cell, y0 + 0.8 * cell), r(x0, y0 + 0.8 * cell), dark, dark, dark);
        }
        for &(x, d) in [(1.5f32, 0.7f32), (5.5, -0.7)].iter() {
            let (x0, y0) = (ox + x * cell, oy + 2.1 * cell);
            tri(r(x0, y0 - d * 0.5 * cell), r(x0 + 2.0 * cell, y0 + d * 0.5 * cell), r(x0 + 2.0 * cell, y0 + d * 0.5 * cell + 0.7 * cell), dark, dark, dark);
            tri(r(x0, y0 - d * 0.5 * cell), r(x0 + 2.0 * cell, y0 + d * 0.5 * cell + 0.7 * cell), r(x0, y0 - d * 0.5 * cell + 0.7 * cell), dark, dark, dark);
        }
    }
}
