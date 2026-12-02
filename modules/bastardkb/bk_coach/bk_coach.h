// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "matrix.h"
#include "dynamic_keymap.h"

#ifdef COMMUNITY_MODULE_ARGOS_ENABLE
#    include "argos.h"
#    define COACH_COMBO_COUNT ARGOS_COMBO_ENTRIES
#else
#    define COACH_COMBO_COUNT 0
#endif

#ifdef COMMUNITY_MODULE_BK_POINTING_DEVICE_ENABLE
#    include "bk_pointing_modes.h"
#    define COACH_POINTER_MODE_COUNT MODE_LAST
#else
#    define COACH_POINTER_MODE_COUNT 0
#endif

#define COACH_LAYER_COUNT DYNAMIC_KEYMAP_LAYER_COUNT
#define COACH_MACRO_COUNT DYNAMIC_KEYMAP_MACRO_COUNT
#define COACH_KEY_COUNT (MATRIX_ROWS * MATRIX_COLS)

// Phase 1: RAM only, no EEPROM. Everything is recorded on the USB half.
typedef struct {
    uint32_t key_presses[MATRIX_ROWS][MATRIX_COLS]; // physical presses, both halves
    uint32_t layer_ms[COACH_LAYER_COUNT];           // active time on each (highest) layer; [0] unused, base layer is not timed
#if COACH_POINTER_MODE_COUNT > 0
    uint32_t pointer_mode_ms[COACH_POINTER_MODE_COUNT]; // active time in each pointer mode
#endif
#if COACH_COMBO_COUNT > 0
    uint16_t combo_triggers[COACH_COMBO_COUNT];
#endif
    uint16_t macro_triggers[COACH_MACRO_COUNT];
} coach_stats_t;

// Argos sub-commands, sent as [ARGOS_CMD_PREFIX, argos_id_coach, sub, payload...].
// All values are big-endian.
//
// Array reads (key presses, layer ms, pointer mode ms):
//   request  payload[0..1] = uint16 entry offset
//   response payload[0]    = entries returned, then up to 7 uint32 values
//
// Single reads (combo, macro):
//   request  payload[0]    = combo / macro index
//   response payload[0]    = index (echoed), payload[1..2] = uint16 count
//            (count is 0 for an out-of-range index)
enum argos_coach_command_id {
    argos_id_coach_get_key_presses     = 0x01, // u32, index = row * cols + col
    argos_id_coach_get_layer_ms        = 0x02, // u32
    argos_id_coach_get_pointer_mode_ms = 0x03, // u32
    argos_id_coach_get_combo_trigger   = 0x04, // u16, single combo
    argos_id_coach_get_macro_trigger   = 0x05, // u16, single macro
    argos_id_coach_reset               = 0x06,
};

const coach_stats_t *bk_coach_stats_get(void);
void                 bk_coach_stats_reset(void);
bool                 bk_coach_dispatch_command(uint8_t *command_id, uint8_t *command_data);
