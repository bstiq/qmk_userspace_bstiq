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

#include QMK_KEYBOARD_H
#include <stddef.h>
#include <string.h>
#include "argos.h"
#include "bk_user_settings.h"

#define MAX_SETTINGS 32

// The name hash makes a reordered or renamed setting fall back to its default
// instead of picking up another setting's value.
typedef struct PACKED {
    uint16_t hash;
    uint32_t value;
} record_t;

static argos_user_group_t *groups;
static uint8_t             count; // settings registered, may pass MAX_SETTINGS

// FNV-1a, folded to 16 bits.
static uint16_t name_hash(const char *name) {
    uint32_t h = 2166136261u;
    while (*name) {
        h = (h ^ (uint8_t)*name++) * 16777619u;
    }
    return h ^ h >> 16;
}

static uint32_t clamp(const argos_user_setting_t *s, uint32_t v) {
    if (s->is_signed ? (int32_t)v < (int32_t)s->min : v < s->min) {
        return s->min;
    }
    if (s->is_signed ? (int32_t)v > (int32_t)s->max : v > s->max) {
        return s->max;
    }
    return v;
}

static uint16_t record_offset(uint8_t i) {
    return ARGOS_OFFSET_USER_SETTINGS + i * sizeof(record_t);
}

void argos_user_register(argos_user_group_t *group) {
    argos_user_group_t **tail = &groups;
    while (*tail) {
        tail = &(*tail)->next;
    }
    *tail = group;

    for (uint8_t l = 0; l < group->count; l++, count++) {
        const argos_user_setting_t *s = &group->settings[l];
        group->values[l]              = s->def;
        if (count >= MAX_SETTINGS) {
            uprintf("user settings: %s not saved, more than %u settings\n", s->name, MAX_SETTINGS);
            continue;
        }
        // Only the master reads and saves settings.
        if (!is_keyboard_master()) {
            continue;
        }
        uint16_t hash = name_hash(s->name);
        record_t r;
        argos_read_eeprom(record_offset(count), &r, sizeof(r));
        if (r.hash == hash) {
            group->values[l] = clamp(s, r.value);
        } else {
            r = (record_t){hash, s->def};
            argos_write_eeprom(record_offset(count), &r, sizeof(r));
        }
    }
}

// Global index to its group, and the index within that group.
static argos_user_group_t *find(uint8_t i, uint8_t *local) {
    for (argos_user_group_t *g = groups; g; g = g->next) {
        if (i < g->count) {
            *local = i;
            return g;
        }
        i -= g->count;
    }
    return NULL;
}

// NUL-padded, cut to size - 1 chars.
static void copy_name(uint8_t *out, const char *name, uint8_t size) {
    strncpy((char *)out, name, size - 1);
    out[size - 1] = 0;
}

// data is the 30 bytes after [ARGOS_CMD_PREFIX, argos_id_user].
bool argos_user_dispatch_command(uint8_t *data) {
    const uint8_t               i = data[1]; // index, echoed back untouched
    uint8_t                     local;
    argos_user_group_t         *g = i < MAX_SETTINGS ? find(i, &local) : NULL;
    const argos_user_setting_t *s = g ? &g->settings[local] : NULL;

    uint32_t words[4] = {0}; // reply words, written big-endian after the switch
    uint8_t  n        = 1;
    uint8_t *out      = &data[2];

    switch (data[0]) {
        case argos_id_user_get_count: // no index: the count replaces it
            data[1] = MIN(count, MAX_SETTINGS);
            return true;
        case argos_id_user_get_info: // type, is_signed, min, max, def, step
            data[2] = s ? s->type : 0;
            data[3] = s ? s->is_signed : 0;
            if (s) {
                words[0] = s->min;
                words[1] = s->max;
                words[2] = s->def;
                words[3] = s->step;
            }
            n   = 4;
            out = &data[4];
            break;
        case argos_id_user_get_name: // name, up to 27 chars
            copy_name(&data[2], s ? s->name : "", 28);
            return true;
        case argos_id_user_get_option_name: { // data[2] = option, echoed; name, up to 26 chars
            bool valid = s && s->type == ARGOS_USER_ENUM && s->options && data[2] <= s->max;
            copy_name(&data[3], valid ? s->options[data[2]] : "", 27);
            return true;
        }
        case argos_id_user_set_value:
        case argos_id_user_get_value: { // value; set rejects out of range, off step, or refused by on_set
            if (s && data[0] == argos_id_user_set_value) {
                uint32_t v    = (uint32_t)data[2] << 24 | (uint32_t)data[3] << 16 | data[4] << 8 | data[5];
                uint32_t step = s->step ? s->step : 1;
                if (clamp(s, v) == v && (v - s->min) % step == 0 && (!g->on_set || g->on_set(local, &v))) {
                    g->values[local] = v;
                    argos_write_eeprom(record_offset(i) + offsetof(record_t, value), &v, sizeof(v));
                }
            }
            words[0] = s ? g->values[local] : 0;
            break;
        }
        default:
            return false;
    }

    for (uint8_t b = 0; b < n * 4; b++) {
        out[b] = words[b / 4] >> (24 - 8 * (b % 4));
    }
    return true;
}
