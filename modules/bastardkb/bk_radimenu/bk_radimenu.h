// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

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

// Called by Argos on USB reset: the host has to send set_live(1) again.
void bk_radimenu_stop_live(void);
