/*
 * Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

// WARNING: 100% vibecoded. This file was written entirely by an AI
// assistant. Review it before relying on it.

#pragma once

#include <stdbool.h>
#include <stdint.h>

// Argos sub-commands, sent as [ARGOS_CMD_PREFIX, argos_id_radial, sub, request...].
// The reply reuses the request buffer, big-endian.
// After set_live(1), the keyboard pushes state unsolicited: once on enabling,
// then on every change while a menu is open, and once when it closes.
// Each set_* takes its get_* reply as payload and replies like get_*: the
// state after the write, unchanged if the request was invalid.
enum argos_radial_command_id {
    argos_id_radial_get_info     = 0x01,
    argos_id_radial_get_settings = 0x02,
    argos_id_radial_set_settings = 0x03,
    argos_id_radial_get_menu     = 0x04,
    argos_id_radial_set_menu     = 0x05,
    argos_id_radial_get_slot     = 0x06,
    argos_id_radial_set_slot     = 0x07,
    argos_id_radial_set_live     = 0x08,
    argos_id_radial_state        = 0x09,
};

// data[0] is the sub-command. Returns true when the reply should be sent.
bool bk_radimenu_dispatch_command(uint8_t *data);

// Argos keycode discovery: fills batch (relative to the radial range) with RADIAL1..
void bk_radimenu_keycode_batch(uint8_t batch, uint8_t *data);

// Called by Argos on USB reset: the host has to send set_live(1) again.
void bk_radimenu_stop_live(void);

#ifdef POINTING_DEVICE_DRIVER_digitizer
#    include "digitizer.h"
// Called first in digitizer_task_kb. Returns true when it hid the contacts
// from the host (a menu is open, or a finger is still down after one closed).
bool bk_radimenu_digitizer_task(digitizer_t *state);
#endif

// Called by Argos first in its RGB indicators. Returns true when it painted
// (a menu is open or a fire is flashing), so Argos skips its own.
bool bk_radimenu_rgb_indicators(uint8_t led_min, uint8_t led_max);
