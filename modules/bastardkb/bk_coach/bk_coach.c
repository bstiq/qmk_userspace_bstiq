// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#include QMK_KEYBOARD_H

#include <string.h>
#include "bk_coach.h"
#include "action_layer.h"
#include "timer.h"

#ifdef COMMUNITY_MODULE_ARGOS_ENABLE
#    include "argos_combo.h"
#endif

#ifdef CONSOLE_ENABLE
#    include "print.h"
#    define COACH_LOG(...) uprintf(__VA_ARGS__)
#else
#    define COACH_LOG(...) \
        do {               \
        } while (0)
#endif

ASSERT_COMMUNITY_MODULES_MIN_API_VERSION(1, 1, 0); // 1.1.0 for pointing_device_task

// Argos raw HID packets are 32 bytes: prefix, command id, sub-command, payload.
#define COACH_HID_PAYLOAD_SIZE 29

static coach_stats_t coach_stats;

static uint32_t coach_last_input_ms;
static uint32_t coach_last_tick_ms;
static bool     coach_has_input; // no time is counted before the first input
static uint8_t  coach_last_layer = UINT8_MAX;
#if COACH_POINTER_MODE_COUNT > 0
static uint8_t coach_last_pointer_mode = UINT8_MAX;
#endif

const coach_stats_t *bk_coach_stats_get(void) {
    return &coach_stats;
}

void bk_coach_stats_reset(void) {
    memset(&coach_stats, 0, sizeof(coach_stats));
    COACH_LOG("coach: stats reset\n");
}

static void bk_coach_note_input(void) {
    coach_last_input_ms = timer_read32();
    coach_has_input     = true;
}

static bool bk_coach_is_active(void) {
    return coach_has_input && timer_elapsed32(coach_last_input_ms) < COACH_IDLE_TIMEOUT_MS;
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

// Runs before combos and tap-hold resolution, so every physical press is counted
// exactly once, including keys that end up consumed by a combo.
bool pre_process_record_bk_coach(uint16_t keycode, keyrecord_t *record) {
    if (record->event.type != KEY_EVENT || !record->event.pressed) {
        return true;
    }
    const keypos_t key = record->event.key;
    // Skips Argos' magic tap dance/combo position (240, 240).
    if (key.row < MATRIX_ROWS && key.col < MATRIX_COLS) {
        coach_stats.key_presses[key.row][key.col]++;
        bk_coach_note_input();
        COACH_LOG("coach: key r%u c%u presses=%lu\n", key.row, key.col, (unsigned long)coach_stats.key_presses[key.row][key.col]);
    }
    return true;
}

#if COACH_COMBO_COUNT > 0
// Argos combos always carry a result keycode, so QMK never tells us the combo
// index: count against the first enabled combo with that keycode.
static void bk_coach_record_combo(uint16_t keycode) {
    for (uint8_t i = 0; i < COACH_COMBO_COUNT; i++) {
        combo_t combo = argos_combo_get(i);
        if (!combo.disabled && combo.keycode == keycode) {
            coach_stats.combo_triggers[i]++;
            COACH_LOG("coach: combo %u\n", i);
            return;
        }
    }
}
#endif

bool process_record_bk_coach(uint16_t keycode, keyrecord_t *record) {
    if (!record->event.pressed) {
        return true;
    }
#if COACH_COMBO_COUNT > 0
    if (record->event.type == COMBO_EVENT) {
        bk_coach_record_combo(keycode);
    }
#endif
    if (keycode >= QK_MACRO && keycode <= QK_MACRO_MAX) {
        uint8_t id = keycode - QK_MACRO;
        if (id < COACH_MACRO_COUNT) {
            coach_stats.macro_triggers[id]++;
            COACH_LOG("coach: macro %u\n", id);
        }
    }
    return true;
}

#ifdef POINTING_DEVICE_ENABLE
report_mouse_t pointing_device_task_bk_coach(report_mouse_t mouse_report) {
    if (mouse_report.x != 0 || mouse_report.y != 0 || mouse_report.h != 0 || mouse_report.v != 0) {
        bk_coach_note_input();
    }
    return mouse_report;
}
#endif

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------

void housekeeping_task_bk_coach(void) {
    // Layer state and pointer mode only exist on the USB half.
    if (!is_keyboard_master()) {
        return;
    }

    uint32_t elapsed = timer_elapsed32(coach_last_tick_ms);
    if (elapsed == 0) {
        return; // keep the sub-millisecond remainder for the next tick
    }
    coach_last_tick_ms += elapsed;

    // The elapsed time belongs to the layer/mode that was active during it,
    // i.e. the one seen on the previous tick, so add it before looking for a change.
    if (bk_coach_is_active()) {
        // Layer 0 is the base layer: its time is not tracked.
        if (coach_last_layer > 0 && coach_last_layer < COACH_LAYER_COUNT) {
            coach_stats.layer_ms[coach_last_layer] += elapsed;
        }
#if COACH_POINTER_MODE_COUNT > 0
        if (coach_last_pointer_mode < COACH_POINTER_MODE_COUNT) {
            coach_stats.pointer_mode_ms[coach_last_pointer_mode] += elapsed;
        }
#endif
    }

    uint8_t layer = get_highest_layer(layer_state | default_layer_state);
    if (layer != coach_last_layer) {
        if (coach_last_layer > 0 && coach_last_layer < COACH_LAYER_COUNT) {
            COACH_LOG("coach: layer %u -> %u, layer %u total=%lums\n", coach_last_layer, layer, coach_last_layer, (unsigned long)coach_stats.layer_ms[coach_last_layer]);
        } else {
            COACH_LOG("coach: layer %u -> %u\n", coach_last_layer, layer);
        }
        coach_last_layer = layer;
    }
#if COACH_POINTER_MODE_COUNT > 0
    uint8_t mode = bkpd_mode_get_active_id();
    if (mode != coach_last_pointer_mode) {
        if (coach_last_pointer_mode < COACH_POINTER_MODE_COUNT) {
            COACH_LOG("coach: pointer mode %u -> %u, mode %u total=%lums\n", coach_last_pointer_mode, mode, coach_last_pointer_mode, (unsigned long)coach_stats.pointer_mode_ms[coach_last_pointer_mode]);
        } else {
            COACH_LOG("coach: pointer mode -> %u\n", mode);
        }
        coach_last_pointer_mode = mode;
    }
#endif
}

void suspend_power_down_bk_coach(void) {
    // Stop counting until the next input after wake-up.
    coach_has_input = false;
}

void suspend_wakeup_init_bk_coach(void) {
    // Do not attribute the time spent asleep to the next tick.
    coach_last_tick_ms = timer_read32();
}

void keyboard_post_init_bk_coach(void) {
    bk_coach_stats_reset();
    coach_last_tick_ms = timer_read32();
}

// ---------------------------------------------------------------------------
// Argos command
// ---------------------------------------------------------------------------

static void bk_coach_put_u16(uint8_t *dst, uint16_t value) {
    dst[0] = (value >> 8) & 0xFF;
    dst[1] = value & 0xFF;
}

static void bk_coach_put_u32(uint8_t *dst, uint32_t value) {
    dst[0] = (value >> 24) & 0xFF;
    dst[1] = (value >> 16) & 0xFF;
    dst[2] = (value >> 8) & 0xFF;
    dst[3] = value & 0xFF;
}

// Writes as many entries from offset as fit; payload[0] = entries written.
static void bk_coach_fill_u32(uint8_t *payload, const uint32_t *values, uint16_t count) {
    uint16_t offset = (payload[0] << 8) | payload[1];
    uint8_t  n      = 0;
    while (offset + n < count && 1 + (n + 1) * 4 <= COACH_HID_PAYLOAD_SIZE) {
        bk_coach_put_u32(&payload[1 + n * 4], values[offset + n]);
        n++;
    }
    payload[0] = n;
}

// Called by Argos with command_id pointing at argos_id_coach.
// Returns true when a response should be sent back.
bool bk_coach_dispatch_command(uint8_t *command_id, uint8_t *command_data) {
    (void)command_id;
    uint8_t  sub     = command_data[0];
    uint8_t *payload = &command_data[1];

    switch (sub) {
        case argos_id_coach_get_key_presses:
            bk_coach_fill_u32(payload, &coach_stats.key_presses[0][0], COACH_KEY_COUNT);
            break;
        case argos_id_coach_get_layer_ms:
            bk_coach_fill_u32(payload, coach_stats.layer_ms, COACH_LAYER_COUNT);
            break;
        case argos_id_coach_get_pointer_mode_ms:
#if COACH_POINTER_MODE_COUNT > 0
            bk_coach_fill_u32(payload, coach_stats.pointer_mode_ms, COACH_POINTER_MODE_COUNT);
#else
            payload[0] = 0;
#endif
            break;
        case argos_id_coach_get_combo_trigger: {
            // payload[0] = combo index, left in place as an echo
            uint16_t count = 0;
#if COACH_COMBO_COUNT > 0
            if (payload[0] < COACH_COMBO_COUNT) {
                count = coach_stats.combo_triggers[payload[0]];
            }
#endif
            bk_coach_put_u16(&payload[1], count);
            break;
        }
        case argos_id_coach_get_macro_trigger: {
            // payload[0] = macro index, left in place as an echo
            uint16_t count = 0;
            if (payload[0] < COACH_MACRO_COUNT) {
                count = coach_stats.macro_triggers[payload[0]];
            }
            bk_coach_put_u16(&payload[1], count);
            break;
        }
        case argos_id_coach_reset:
            bk_coach_stats_reset();
            break;
        default:
            return false;
    }
    return true;
}
