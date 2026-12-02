// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "util.h"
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
// Must be a literal: MODE_LAST is an enum constant, which the preprocessor
// evaluates as 0, so `#if COACH_POINTER_MODE_COUNT > 0` would drop all
// pointer mode tracking. The assert keeps it in sync with the enum.
#    define COACH_POINTER_MODE_COUNT 14
_Static_assert(COACH_POINTER_MODE_COUNT == MODE_LAST, "COACH_POINTER_MODE_COUNT must match MODE_LAST");
#else
#    define COACH_POINTER_MODE_COUNT 0
#endif

#define COACH_LAYER_COUNT DYNAMIC_KEYMAP_LAYER_COUNT
#define COACH_MACRO_COUNT DYNAMIC_KEYMAP_MACRO_COUNT

// Accumulated duration, packed into 5 bytes. Hours saturate at
// BK_COACH_TIME_HOURS_MAX (~30 years), so a timer never wraps.
typedef struct PACKED {
    uint64_t ms      : 10; // 0-999
    uint64_t seconds : 6;  // 0-59
    uint64_t minutes : 6;  // 0-59
    uint64_t hours   : 18; // 0-262143
} bk_coach_time_t;

_Static_assert(sizeof(bk_coach_time_t) == 5, "bk_coach_time_t must pack into 5 bytes");

#define BK_COACH_TIME_HOURS_MAX ((1UL << 18) - 1)

// Phase 1: RAM only, no EEPROM. Everything is recorded on the USB half.
typedef struct {
    uint32_t        key_presses[MATRIX_ROWS][MATRIX_COLS]; // physical presses, both halves
    bk_coach_time_t layer_time[COACH_LAYER_COUNT];         // active time on each (highest) layer; [0] unused, base layer is not timed
    uint32_t        layer_triggers[COACH_LAYER_COUNT];     // times each layer became the highest active layer; [0] unused
#if COACH_POINTER_MODE_COUNT > 0
    bk_coach_time_t pointer_mode_time[COACH_POINTER_MODE_COUNT];     // active time in each pointer mode; [MODE_NORMAL] unused, normal mode is not timed
    uint32_t        pointer_mode_triggers[COACH_POINTER_MODE_COUNT]; // times each pointer mode became active; [MODE_NORMAL] unused
#endif
#if COACH_COMBO_COUNT > 0
    uint16_t combo_triggers[COACH_COMBO_COUNT];
#endif
    uint16_t macro_triggers[COACH_MACRO_COUNT];
} coach_stats_t;

// Argos sub-commands, sent as [ARGOS_CMD_PREFIX, argos_id_coach, sub, payload...].
// All values are big-endian.
//
// Key press read (single key, matrix position):
//   request  payload[0]    = matrix row, payload[1] = matrix col
//   response payload[0..1] = row, col (echoed), payload[2..5] = uint32 count
//            (count is 0 for an out-of-range position)
//
// Single time reads (layer, pointer mode):
//   request  payload[0]    = layer / pointer mode index
//   response payload[0]    = index (echoed)
//            payload[1..2] = ms (uint16, 0-999)
//            payload[3]    = seconds (0-59)
//            payload[4]    = minutes (0-59)
//            payload[5..7] = hours (uint24)
//            (all zero for an out-of-range index)
//
// Single count reads (combo, macro):
//   request  payload[0]    = combo / macro index
//   response payload[0]    = index (echoed), payload[1..2] = uint16 count
//            (count is 0 for an out-of-range index)
//
// Trigger reads (layer, pointer mode):
//   request  payload[0]    = layer / pointer mode index
//   response payload[0]    = index (echoed), payload[1..4] = uint32 count
//            (count is 0 for an out-of-range index)
enum argos_coach_command_id {
    argos_id_coach_get_key_presses          = 0x01, // u32, single key (row, col)
    argos_id_coach_get_layer_time           = 0x02, // single layer
    argos_id_coach_get_pointer_mode_time    = 0x03, // single pointer mode
    argos_id_coach_get_combo_trigger        = 0x04, // u16, single combo
    argos_id_coach_get_macro_trigger        = 0x05, // u16, single macro
    argos_id_coach_reset                    = 0x06,
    argos_id_coach_get_layer_trigger        = 0x07, // u32, single layer
    argos_id_coach_get_pointer_mode_trigger = 0x08, // u32, single pointer mode
};

const coach_stats_t *bk_coach_stats_get(void);
void                 bk_coach_stats_reset(void);
bool                 bk_coach_dispatch_command(uint8_t *command_id, uint8_t *command_data);
