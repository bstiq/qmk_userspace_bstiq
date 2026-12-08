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

// Template for your own settings: copy this module, rename it, and read
// values[] wherever your code needs a setting. The webapp lists and edits them.

#include QMK_KEYBOARD_H
#include "bk_user_settings.h"

static const char *const enum_options[] = {"Option A", "Option B", "Option C"};

static const argos_user_setting_t settings[] = {
    {.name = "Example number", .type = ARGOS_USER_NUMBER, .min = 0, .max = 1000, .def = 500, .step = 1},
    {.name = "Example signed", .type = ARGOS_USER_NUMBER, .is_signed = true, .min = -50, .max = 50, .def = 0, .step = 5},
    {.name = "Example toggle", .type = ARGOS_USER_TOGGLE, .max = 1, .def = 1},
    {.name = "Example slider", .type = ARGOS_USER_SLIDER, .max = 100, .def = 50, .step = 10},
    {.name = "Example enum", .type = ARGOS_USER_ENUM, .options = enum_options, .max = ARRAY_SIZE(enum_options) - 1},
};

static uint32_t values[ARRAY_SIZE(settings)];

// Called before a value from the webapp is stored. Argos has already checked
// range and step. Change *value to clamp it, or return false to reject it.
static bool on_set(uint8_t index, uint32_t *value) {
    if (settings[index].is_signed) {
        uprintf("user example: %u %s = %ld\n", index, settings[index].name, (int32_t)*value);
    } else {
        uprintf("user example: %u %s = %lu\n", index, settings[index].name, *value);
    }
    return true;
}

static argos_user_group_t group = {settings, values, ARRAY_SIZE(settings), on_set};

void keyboard_post_init_bk_user_example(void) {
    argos_user_register(&group);
}
