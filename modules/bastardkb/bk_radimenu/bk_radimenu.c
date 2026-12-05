// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

// Radial menu, phase 0 proof of concept: hold RADIAL1, roll the ball toward a
// slot, release to tap it. One hardcoded ring of 4 slots, RAM only.

#include QMK_KEYBOARD_H
#include <math.h>
#include "argos.h" // argos module is required for radimenu to work
#include "introspection.h"

#define SLOT_COUNT 4
#define HISTORY_SIZE 8

// Clockwise from up, so the result is obvious in a text editor.
static const uint16_t slots[SLOT_COUNT] = {KC_N, KC_E, KC_S, KC_W};

typedef struct {
    uint16_t time;
    int8_t   slot;
} slot_change_t;

static bool    open;
static int16_t x, y;
static int8_t  slot; // -1 = inside the dead zone

// Ring buffer of the last slot changes since the menu opened.
static slot_change_t history[HISTORY_SIZE];
static uint8_t       history_next, history_count;

static int8_t slot_from_buffer(void) {
    if ((int32_t)x * x + (int32_t)y * y < (int32_t)RADIAL_DEAD_ZONE * RADIAL_DEAD_ZONE) {
        return -1;
    }
    // 0 = up, clockwise; mouse y grows downward.
    float angle = atan2f(x, -y) * 180.0f / (float)M_PI;
    // Shift by half a slot so slot 0 is centred on up.
    angle += 180.0f / SLOT_COUNT;
    if (angle < 0) angle += 360.0f;
    return (int8_t)((int)(angle * SLOT_COUNT / 360.0f) % SLOT_COUNT);
}

// The slot that was current RADIAL_RELEASE_WINDOW_MS ago. If the ring buffer
// has dropped that change, cancel rather than guess.
static int8_t slot_before_window(void) {
    uint16_t now = timer_read();
    for (uint8_t i = 1; i <= history_count; i++) {
        slot_change_t *c = &history[(history_next + HISTORY_SIZE - i) % HISTORY_SIZE];
        if (TIMER_DIFF_16(now, c->time) >= RADIAL_RELEASE_WINDOW_MS) {
            return c->slot;
        }
    }
    return -1;
}

bool process_record_bk_radimenu(uint16_t keycode, keyrecord_t *record) {
    if (keycode != RADIAL1) {
        return true;
    }
    if (record->event.pressed) {
        open          = true;
        x             = 0;
        y             = 0;
        slot          = -1;
        history_next  = 0;
        history_count = 0;
        uprintf("radimenu: open\n");
    } else {
        int8_t fired = slot_before_window();
        if (fired < 0) {
            uprintf("radimenu: cancel\n");
        } else {
            uprintf("radimenu: fire slot %d\n", fired);
            argos_keycode_tap(slots[fired]);
        }
        open = false;
    }
    return false;
}

report_mouse_t pointing_device_task_bk_radimenu(report_mouse_t report) {
    if (!open) {
        return report;
    }
    x += report.x;
    y += report.y;
    int32_t length2 = (int32_t)x * x + (int32_t)y * y;
    if (length2 > (int32_t)RADIAL_CLAMP * RADIAL_CLAMP) {
        float scale = RADIAL_CLAMP / sqrtf(length2);
        x           = x * scale;
        y           = y * scale;
    }
    int8_t s = slot_from_buffer();
    if (s != slot) {
        slot                  = s;
        history[history_next] = (slot_change_t){timer_read(), s};
        history_next          = (history_next + 1) % HISTORY_SIZE;
        if (history_count < HISTORY_SIZE) history_count++;
        uprintf("radimenu: slot %d (x %d, y %d)\n", s, x, y);
    }
    // Swallow motion; buttons pass through.
    report.x = 0;
    report.y = 0;
    return report;
}
