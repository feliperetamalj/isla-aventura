// Copyright (C) isla-aventura. SPDX-License-Identifier: GPL-3.0-or-later
// Banco del renderizador WebGL2 de wiiparty-recomp: reproduce una grabación FIFO de Dolphin (.dff) con el gx.cpp del
// engine (decodificador + T&L en CPU) y gx_render_gl.cpp portado a WebGL2, sin el juego. La página (banco.js) lee el
// .dff con web/app/isla/gx/dff.js y llama a estas funciones en el mismo orden que FifoPlayer.
#include <emscripten/emscripten.h>

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>

#include "wp/gx.h"
#include "wp/gx_render.h"
#include "wp/memory.h"
#include "wp/video.h"
#ifndef BANCO_CPU
#include "gl_window.h"
#endif

#include "wp/game.h"

namespace wp::gx::render {
extern uint8_t g_tlut[];
}

#ifdef BANCO_CPU   // BANCO_CPU_STUB: el null_render.o del archivo es anterior a draw_indexed
namespace wp::gx::render {
void draw_indexed(const ScreenVertex*, uint32_t, const uint32_t*, uint32_t) {}
void draw_raw(const RawVertex*, uint32_t, const uint32_t*, uint32_t) {}
void flush() {}
}
#endif

// El banco no enlaza el juego: descripción vacía (sin paquetes de texturas)
namespace wp::game {
const Description& description() {
    static const Description empty{};
    return empty;
}
}

namespace {

void push_bytes(const uint8_t* data, size_t size) {
    size_t i = 0;
    for (; i + 8 <= size; i += 8) {
        uint64_t v = 0;
        for (int k = 0; k < 8; k++) v = (v << 8) | data[i + k];
        wp::gx::push(v, 8);
    }
    for (; i < size; i++) wp::gx::push(data[i], 1);
}

void bp(uint8_t reg, uint32_t value) {
    uint8_t c[5] = {0x61, reg, static_cast<uint8_t>(value >> 16), static_cast<uint8_t>(value >> 8), static_cast<uint8_t>(value)};
    push_bytes(c, 5);
}

void cp(uint8_t reg, uint32_t value) {
    uint8_t c[6] = {0x08, reg, static_cast<uint8_t>(value >> 24), static_cast<uint8_t>(value >> 16), static_cast<uint8_t>(value >> 8), static_cast<uint8_t>(value)};
    push_bytes(c, 6);
}

void xf(uint16_t address, const uint32_t* values, uint32_t count) {
    std::vector<uint8_t> c;
    uint32_t header = ((count - 1) << 16) | address;
    c.push_back(0x10);
    for (int k = 3; k >= 0; k--) c.push_back(static_cast<uint8_t>(header >> (8 * k)));
    for (uint32_t i = 0; i < count; i++)
        for (int k = 3; k >= 0; k--) c.push_back(static_cast<uint8_t>(values[i] >> (8 * k)));
    push_bytes(c.data(), c.size());
}

std::vector<uint8_t> g_pixels;

}

extern "C" {

EMSCRIPTEN_KEEPALIVE bool wp_banco_iniciar() {
    if (!wp::g_memory) wp::g_memory = static_cast<uint8_t*>(std::calloc(wp::kMemorySize, 1));
#ifdef BANCO_CPU
    return wp::g_memory != nullptr;   // sin GL: solo decodificación + T&L del gx.cpp (null_render), para medir la CPU
#else
    wp::video::start();   // crea el contexto y compila los programas (render::prepare)
    return wp::g_memory != nullptr && wp::video::make_gl_current();
#endif
}

// Estado inicial de la grabación (registros en little-endian del archivo; mismo orden que FifoPlayer::LoadRegisters)
EMSCRIPTEN_KEEPALIVE void wp_banco_estado(const uint32_t* bpm, const uint32_t* cpm, const uint32_t* xfm, const uint32_t* xfr, const uint8_t* tmem, uint32_t tmem_size) {
    for (int i = 0; i < 256; i++) {
        if (i == 0x45 || i == 0x47 || i == 0x48 || i == 0x52 || i == 0x65 || i == 0x63 || i == 0x67) continue;
        bp(static_cast<uint8_t>(i), bpm[i] & 0xFFFFFF);
    }
    cp(0x30, cpm[0x30]); cp(0x40, cpm[0x40]); cp(0x50, cpm[0x50]); cp(0x60, cpm[0x60]);
    for (int i = 0; i < 8; i++) { cp(0x70 + i, cpm[0x70 + i]); cp(0x80 + i, cpm[0x80 + i]); cp(0x90 + i, cpm[0x90 + i]); }
    for (int i = 0; i < 16; i++) { cp(0xA0 + i, cpm[0xA0 + i]); cp(0xB0 + i, cpm[0xB0 + i]); }
    for (int i = 0; i < 4096; i += 16) xf(static_cast<uint16_t>(i), xfm + i, 16);
    for (int i = 0; i < 88; i++) xf(static_cast<uint16_t>(0x1000 + i), xfr + i, 1);
    std::memcpy(wp::gx::render::g_tlut, tmem, tmem_size > 0x100000 ? 0x100000 : tmem_size);
    wp::gx::process();
}

EMSCRIPTEN_KEEPALIVE void wp_banco_memoria(uint32_t address, const uint8_t* data, uint32_t size) {
    std::memcpy(wp::host(address & wp::kAddressMask), data, size);
}

EMSCRIPTEN_KEEPALIVE void wp_banco_fifo(const uint8_t* data, uint32_t size) {
    push_bytes(data, size);
    wp::gx::process();
}

EMSCRIPTEN_KEEPALIVE void wp_banco_presentar() {
    wp::video::present();
}

// Último XFB copiado (sin escalar), RGBA8 de arriba hacia abajo; devuelve el puntero y deja ancho/alto
EMSCRIPTEN_KEEPALIVE const uint8_t* wp_banco_leer(uint32_t* width, uint32_t* height) {
#ifdef BANCO_CPU
    (void)width; (void)height;
    return nullptr;
#endif
    std::vector<uint32_t> pixels;
    if (!wp::gx::render::read_frame(pixels, *width, *height)) return nullptr;
    g_pixels.resize(pixels.size() * 4);
    for (size_t i = 0; i < pixels.size(); i++) {
        g_pixels[i * 4] = static_cast<uint8_t>(pixels[i] >> 16);
        g_pixels[i * 4 + 1] = static_cast<uint8_t>(pixels[i] >> 8);
        g_pixels[i * 4 + 2] = static_cast<uint8_t>(pixels[i]);
        g_pixels[i * 4 + 3] = 255;
    }
    return g_pixels.data();
}

}
