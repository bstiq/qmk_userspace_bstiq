// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

// Radial menu: hold RADIAL1, roll the ball toward a slot, release to tap it.
// One hardcoded ring of 4 slots, RAM only. The webapp can follow it live.

#include QMK_KEYBOARD_H
#include <math.h>
#include "argos.h" // argos module is required for radimenu to work
#include "bk_radimenu.h"
#include "introspection.h"
#include "raw_hid.h"
#include "usb_descriptor.h"
#include "usb_main.h"

#define SLOT_COUNT 4
#define HISTORY_SIZE 8
#define PUSH_INTERVAL_MS 20 // pace of pushes that only move the ball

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

// Live push to the webapp.
static bool     live;
static bool     pending;    // open, close or slot change not pushed yet
static bool     moved;      // x/y changed since the last push
static int8_t   fired = -1; // slot the close push reports, -1 = cancelled
static uint16_t last_push;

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
        fired = slot_before_window();
        if (fired < 0) {
            uprintf("radimenu: cancel\n");
        } else {
            uprintf("radimenu: fire slot %d\n", fired);
            argos_keycode_tap(slots[fired]);
        }
        open = false;
        x    = 0;
        y    = 0;
    }
    pending = true;
    return false;
}

report_mouse_t pointing_device_task_bk_radimenu(report_mouse_t report) {
    if (!open) {
        return report;
    }
    if (report.x || report.y) {
        moved = true;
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
        pending = true;
        uprintf("radimenu: slot %d (x %d, y %d)\n", s, x, y);
    }
    // Swallow motion; buttons pass through.
    report.x = 0;
    report.y = 0;
    return report;
}

// Pushes [menu, ring, slot, x, y]: menu 0xFF = closed, slot 0xFF = none. On
// close, slot is the one that fired. A skipped push stays owed, so the close
// push is delayed, never lost.
void housekeeping_task_bk_radimenu(void) {
    if (!live || !is_keyboard_master()) {
        return;
    }
    if (!pending && !(moved && timer_elapsed(last_push) >= PUSH_INTERVAL_MS)) {
        return;
    }
    // Skip while the host hasn't collected the previous report: raw_hid_send
    // would otherwise block the main loop for up to 100 ms once the queue fills.
    if (usbGetTransmitStatusI(&USB_DRIVER, RAW_IN_EPNUM)) {
        return;
    }
    // Only menu, slot and ball position leave the keyboard, never keycodes.
    uint8_t report[RAW_EPSIZE] = {ARGOS_CMD_PREFIX, argos_id_radial, argos_id_radial_state, open ? 0 : 0xFF, 0, open ? slot : fired, x >> 8, x, y >> 8, y};
    raw_hid_send(report, sizeof(report));
    pending   = false;
    moved     = false;
    last_push = timer_read();
}

void bk_radimenu_stop_live(void) {
    live = false;
}

bool bk_radimenu_dispatch_command(uint8_t *data) {
    switch (data[0]) {
        case argos_id_radial_get_info: // menu count, max rings, max slots per ring
            data[1] = 1;
            data[2] = 1;
            data[3] = SLOT_COUNT;
            return true;
        case argos_id_radial_set_live: // data[1] = enable, echoed back
            live    = data[1];
            pending = live; // start the webapp in sync
            uprintf("radimenu: live %u\n", live);
            return true;
        default:
            return false;
    }
}
