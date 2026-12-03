// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

#include <stdbool.h>
#include <stdint.h>

// Argos sub-commands, sent as [ARGOS_CMD_PREFIX, argos_id_coach, sub, request...].
// The reply reuses the request: the index is echoed, then the value follows,
// big-endian. An out-of-range index replies 0.
//
//   sub                        request       reply
//   get_key_presses            [row, col]    [row, col, u32 count]
//   get_layer_time             [layer]       [layer, u32 seconds, u16 ms]
//   get_pointer_mode_time      [mode]        [mode, u32 seconds, u16 ms]
//   get_combo_trigger          [combo]       [combo, u16 count]
//   get_macro_trigger          [macro]       [macro, u16 count]
//   reset                      []            []
//   get_layer_trigger          [layer]       [layer, u32 count]
//   get_pointer_mode_trigger   [mode]        [mode, u32 count]
//
// Layer 0 and pointer mode 0 (normal) are never timed or counted.
enum argos_coach_command_id {
    argos_id_coach_get_key_presses          = 0x01,
    argos_id_coach_get_layer_time           = 0x02,
    argos_id_coach_get_pointer_mode_time    = 0x03,
    argos_id_coach_get_combo_trigger        = 0x04,
    argos_id_coach_get_macro_trigger        = 0x05,
    argos_id_coach_reset                    = 0x06,
    argos_id_coach_get_layer_trigger        = 0x07,
    argos_id_coach_get_pointer_mode_trigger = 0x08,
};

// data[0] is the sub-command. Returns true when the reply should be sent.
bool bk_coach_dispatch_command(uint8_t *data);
