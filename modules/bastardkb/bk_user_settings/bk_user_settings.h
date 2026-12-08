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

// User settings: a module registers its own 32-bit settings, Argos saves them
// and lets the webapp list, read and edit them. See bk_user_example for a template.
// A toggle uses max = 1. An enum uses min = 0 and max = last option index.
// Values live on the master; the slave half registers too but runs on defaults.

enum argos_user_type { ARGOS_USER_NUMBER, ARGOS_USER_TOGGLE, ARGOS_USER_SLIDER, ARGOS_USER_ENUM };

typedef struct {
    const char        *name;            // up to 27 chars reach the webapp
    const char *const *options;         // enum only: option names (up to 26 chars), value = option index
    uint32_t           min, max, def, step; // read as int32_t when is_signed; step 0 = 1
    uint8_t            type;
    bool               is_signed;
} argos_user_setting_t;

typedef struct argos_user_group {
    const argos_user_setting_t *settings;
    uint32_t                   *values; // filled by argos_user_register, then kept up to date
    uint8_t                     count;
    bool (*on_set)(uint8_t index, uint32_t *value); // optional: may clamp *value, or return false to reject
    struct argos_user_group *next;                  // set by Argos
} argos_user_group_t;

// Call once from the module's keyboard_post_init_*. The group must stay alive (static).
// Settings past the 32nd keep their default and are not shown in the webapp.
void argos_user_register(argos_user_group_t *group);

// Argos sub-commands, sent as [ARGOS_CMD_PREFIX, argos_id_user, sub, index, ...].
// The index is echoed, values are big-endian. An out-of-range index replies zeros.
enum argos_user_command_id {
    argos_id_user_get_count       = 0x01,
    argos_id_user_get_info        = 0x02,
    argos_id_user_get_name        = 0x03,
    argos_id_user_get_option_name = 0x04,
    argos_id_user_get_value       = 0x05,
    argos_id_user_set_value       = 0x06,
};

// data[0] is the sub-command. Returns true when the reply should be sent.
bool argos_user_dispatch_command(uint8_t *data);
