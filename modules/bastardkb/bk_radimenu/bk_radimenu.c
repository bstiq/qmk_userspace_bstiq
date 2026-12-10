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

// Radial menu: hold RADIALn, roll the ball or slide a finger toward a slot,
// release to tap it.
// 8 menus of 1–2 rings, stored in the Argos EEPROM slot. The webapp can read
// and change them and follow the open menu live.

#include QMK_KEYBOARD_H
#include <math.h>
#include "argos.h" // argos module is required for radimenu to work
#include "bk_radimenu.h"
#include "raw_hid.h"
#include "split_util.h"
#include "transactions.h"
#include "usb_descriptor.h"
#include "usb_main.h"

#define MENU_COUNT 8
#define RING_COUNT 2
#define SLOT_COUNT 12
#define NONE 0xFF // no menu open, no ring or slot selected
#define HISTORY_SIZE 8
#define PUSH_INTERVAL_MS 20 // pace of pushes that only move the ball

// software_id and action are only for the webapp; the firmware taps keycode.
typedef struct {
    uint16_t keycode, software_id, action;
} radial_slot_t;

// rotation 0: slot 0 centred on up. 1: shifted half a slot clockwise.
typedef struct {
    uint8_t       slot_count, rotation;
    radial_slot_t slots[SLOT_COUNT];
} radial_ring_t;

// ring_distance[r] is ring r's width.
typedef struct {
    uint16_t dead_zone, ring_distance[RING_COUNT];
} geometry_t;

// ring_count 0 = menu unused. A menu that isn't customized uses the global
// geometry; its own is kept for when it is customized again.
typedef struct {
    uint8_t       ring_count;
    bool          customized;
    geometry_t    geometry;
    radial_ring_t rings[RING_COUNT];
} radial_menu_t;

typedef struct {
    uint8_t ring, slot;
} pick_t;

typedef struct {
    uint16_t time;
    pick_t   pick;
} pick_change_t;

// Everything the webapp configures, stored as is in the Argos EEPROM slot.
typedef struct {
    uint16_t      release_window_ms;
    geometry_t    global_geometry;
    radial_menu_t menus[MENU_COUNT];
} radial_t;

// A test set covering each shape, clockwise from up. Letters and digits only,
// so testing types visible text and never triggers the browser. The 12-slot
// menu is customized with a wider ring, since its slots are narrow.
// Loaded when the EEPROM holds no valid menus (first boot, EEPROM reset).
static const radial_t defaults = {
    RADIAL_RELEASE_WINDOW_MS,
    {RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}},
    {
        {1, false, {RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}}, {{4, 0, {{KC_N}, {KC_E}, {KC_S}, {KC_W}}}}},
        {2, false, {RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}}, {{4, 1, {{KC_1}, {KC_2}, {KC_3}, {KC_4}}}, {8, 0, {{KC_M}, {KC_N}, {KC_O}, {KC_P}, {KC_Q}, {KC_R}, {KC_S}, {KC_NO}}}}},
        {1, true, {RADIAL_DEAD_ZONE, {2 * RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}}, {{12, 0, {{KC_A}, {KC_B}, {KC_C}, {KC_D}, {KC_E}, {KC_F}, {KC_G}, {KC_H}, {KC_I}, {KC_J}, {KC_K}, {KC_L}}}}},
        {1, false, {RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}}, {{2, 1, {{KC_Y}, {KC_Z}}}}},
        [4 ... MENU_COUNT - 1] = {0, false, {RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}}},
    },
};

static radial_t radial; // loaded at post-init, on the USB half only

_Static_assert(sizeof(radial) <= ARGOS_SIZE_RADIAL, "radial menus overflow their Argos EEPROM slot");

static uint8_t open_menu = NONE;
static int16_t x, y;
static pick_t  current = {NONE, NONE};

// Ring buffer of the last pick changes since the menu opened.
static pick_change_t history[HISTORY_SIZE];
static uint8_t       history_next, history_count;

// Live push to the webapp.
static bool     live;
static bool     pending;                // open, close or pick change not pushed yet
static bool     moved;                  // x/y changed since the last push
static pick_t   fired = {NONE, NONE};   // what the close push reports
static uint16_t last_push;

// What the LED compass shows, painted the same way on both halves. The master
// works out the angle and sends the whole struct: the menus live on its side only.
enum { LED_OFF, LED_CENTRE, LED_AIM, LED_FLASH };
typedef struct {
    uint8_t  state, ring;
    uint16_t angle; // the slot's centre, degrees clockwise from up
} radial_led_t;

static radial_led_t led, led_sent;
static uint16_t     flash_start;

static const geometry_t *geometry_of(const radial_menu_t *menu) {
    return menu->customized ? &menu->geometry : &radial.global_geometry;
}

// Each distance must be ≥ 1. x/y are int16 and take one report's motion
// before clamping, so the sum keeps headroom.
static bool geometry_valid(const geometry_t *g) {
    return g->dead_zone && g->ring_distance[0] && g->ring_distance[1] && (uint32_t)g->dead_zone + g->ring_distance[0] + g->ring_distance[1] <= INT16_MAX / 2;
}

// Rings in use need 2+ slots; slot data past the counts is kept. The geometry
// is checked even for unused or non-customized menus, so every menu always
// holds a valid one.
static bool menu_valid(const radial_menu_t *m) {
    bool valid = m->ring_count <= RING_COUNT && geometry_valid(&m->geometry);
    for (uint8_t r = 0; r < RING_COUNT; r++) {
        uint8_t slots = m->rings[r].slot_count;
        valid &= slots <= SLOT_COUNT && (r >= m->ring_count || slots >= 2);
    }
    return valid;
}

// Writes one part of radial to its place in the EEPROM slot.
static void write_menu_eeprom(const void *part, uint16_t size) {
    argos_write_eeprom(ARGOS_OFFSET_RADIAL + ((const uint8_t *)part - (const uint8_t *)&radial), part, size);
}

// The other half paints what the master sends.
static void led_sync_handler(uint8_t in_size, const void *in, uint8_t out_size, void *out) {
    if (in_size == sizeof(led)) {
        memcpy(&led, in, sizeof(led));
    }
}

void keyboard_post_init_bk_radimenu(void) {
    transaction_register_rpc(RPC_ID_RADIAL_SYNC, led_sync_handler);
    // Menus are only opened and configured on the USB half.
    if (!is_keyboard_master()) {
        return;
    }
    argos_read_eeprom(ARGOS_OFFSET_RADIAL, &radial, sizeof(radial));
    // Erased (all zeros) or stale data would break the selection maths.
    bool valid = geometry_valid(&radial.global_geometry);
    for (uint8_t m = 0; m < MENU_COUNT; m++) {
        valid &= menu_valid(&radial.menus[m]);
    }
    if (!valid) {
        radial = defaults;
        write_menu_eeprom(&radial, sizeof(radial));
        uprintf("radimenu: defaults loaded\n");
    }
}

static pick_t pick_from_buffer(void) {
    const radial_menu_t *menu  = &radial.menus[open_menu];
    const geometry_t    *g     = geometry_of(menu);
    int32_t              d2    = (int32_t)x * x + (int32_t)y * y;
    int32_t              inner = g->dead_zone;
    int32_t              outer = inner + g->ring_distance[0];
    // A webapp write can empty the open menu: its slot counts may then be 0.
    if (!menu->ring_count || d2 < inner * inner) {
        return (pick_t){NONE, NONE};
    }
    uint8_t              r    = menu->ring_count > 1 && d2 >= outer * outer;
    const radial_ring_t *ring = &menu->rings[r];
    // 0 = up, clockwise; mouse y grows downward.
    float angle = atan2f(x, -y) * 180.0f / (float)M_PI;
    // Aligned rings centre slot 0 on up, so shift by half a slot.
    if (!ring->rotation) angle += 180.0f / ring->slot_count;
    if (angle < 0) angle += 360.0f;
    return (pick_t){r, (int)(angle * ring->slot_count / 360.0f) % ring->slot_count};
}

// The pick that was current release_window_ms ago. If the ring buffer has
// dropped that change, cancel rather than guess.
static pick_t pick_before_window(void) {
    uint16_t now = timer_read();
    for (uint8_t i = 1; i <= history_count; i++) {
        pick_change_t *c = &history[(history_next + HISTORY_SIZE - i) % HISTORY_SIZE];
        if (TIMER_DIFF_16(now, c->time) >= radial.release_window_ms) {
            return c->pick;
        }
    }
    return (pick_t){NONE, NONE};
}

// Point the LED compass at a pick of the open menu; no slot lights the centre.
static void led_show(pick_t p, uint8_t state) {
    if (p.slot == NONE) {
        led = (radial_led_t){LED_CENTRE};
        return;
    }
    const radial_ring_t *ring = &radial.menus[open_menu].rings[p.ring];
    led = (radial_led_t){state, p.ring, (2 * p.slot + ring->rotation) * 180 / ring->slot_count};
}

bool process_record_bk_radimenu(uint16_t keycode, keyrecord_t *record) {
    if (keycode < RADIAL1 || keycode >= RADIAL1 + MENU_COUNT) {
        return true;
    }
    uint8_t menu = keycode - RADIAL1;
    if (record->event.pressed) {
        // One menu at a time; unused menus do nothing.
        if (open_menu != NONE || !radial.menus[menu].ring_count) {
            return false;
        }
        open_menu     = menu;
        x             = 0;
        y             = 0;
        current       = (pick_t){NONE, NONE};
        history_next  = 0;
        history_count = 0;
        led           = (radial_led_t){LED_CENTRE};
        uprintf("radimenu: open %u\n", menu);
    } else {
        if (menu != open_menu) {
            return false;
        }
        fired = pick_before_window();
        if (fired.slot == NONE) {
            led = (radial_led_t){LED_OFF};
            uprintf("radimenu: cancel\n");
        } else {
            led_show(fired, LED_FLASH);
            flash_start = timer_read();
            uprintf("radimenu: fire ring %u slot %u\n", fired.ring, fired.slot);
            argos_keycode_tap(radial.menus[menu].rings[fired.ring].slots[fired.slot].keycode);
        }
        open_menu = NONE;
        x         = 0;
        y         = 0;
    }
    pending = true;
    return false;
}

// Adds ball or finger motion to the open menu's position and follows the pick.
static void move(int16_t dx, int16_t dy) {
    if (dx || dy) {
        moved = true;
    }
    x += dx;
    y += dy;
    // Clamp just past the outer ring, so moving back responds right away.
    const radial_menu_t *menu  = &radial.menus[open_menu];
    const geometry_t    *g     = geometry_of(menu);
    int32_t              clamp = g->dead_zone + g->ring_distance[0];
    if (menu->ring_count > 1) clamp += g->ring_distance[1];
    int32_t length2 = (int32_t)x * x + (int32_t)y * y;
    if (length2 > clamp * clamp) {
        float scale = clamp / sqrtf(length2);
        x           = x * scale;
        y           = y * scale;
    }
    pick_t p = pick_from_buffer();
    if (p.ring != current.ring || p.slot != current.slot) {
        current               = p;
        history[history_next] = (pick_change_t){timer_read(), p};
        history_next          = (history_next + 1) % HISTORY_SIZE;
        if (history_count < HISTORY_SIZE) history_count++;
        led_show(p, LED_AIM);
        pending = true;
        uprintf("radimenu: ring %u slot %u (x %d, y %d)\n", p.ring, p.slot, x, y);
    }
}

report_mouse_t pointing_device_task_bk_radimenu(report_mouse_t report) {
    if (open_menu == NONE) {
        return report;
    }
    move(report.x, report.y);
    // Swallow motion; buttons pass through.
    report.x = 0;
    report.y = 0;
    return report;
}

#ifdef POINTING_DEVICE_DRIVER_digitizer
// Trackpads send absolute contacts that the host turns into motion, so the
// mouse hook above sees none. Feed one finger's motion to the menu instead, and
// hide every contact from the host while the menu is open and until the fingers
// lift after it closes: no cursor motion, no jump, no stray tap.
bool bk_radimenu_digitizer_task(digitizer_t *state) {
    static bool     hiding;
    static uint8_t  finger = NONE; // the contact moving the menu
    static uint16_t finger_x, finger_y;
    static int16_t  rest_x, rest_y; // finger motion left over by the divisor
    uint8_t         touch = NONE;   // first contact down
    for (uint8_t i = 0; i < DIGITIZER_CONTACT_COUNT && touch == NONE; i++) {
        if (state->contacts[i].tip) touch = i;
    }
    hiding = open_menu != NONE || (hiding && touch != NONE);
    if (!hiding) {
        return false;
    }
    if (open_menu == NONE) {
        finger = NONE;
    } else if (finger != NONE && state->contacts[finger].tip) {
        // Keep the remainder, so slow motion still adds up.
        rest_x += state->contacts[finger].x - finger_x;
        rest_y += state->contacts[finger].y - finger_y;
        move(rest_x / RADIAL_DIGITIZER_DIVISOR, rest_y / RADIAL_DIGITIZER_DIVISOR);
        rest_x %= RADIAL_DIGITIZER_DIVISOR;
        rest_y %= RADIAL_DIGITIZER_DIVISOR;
    } else if ((finger = touch) != NONE) {
        // Each new touch starts back at the centre.
        x      = 0;
        y      = 0;
        rest_x = 0;
        rest_y = 0;
        moved  = true;
        move(0, 0);
    }
    if (finger != NONE) {
        finger_x = state->contacts[finger].x;
        finger_y = state->contacts[finger].y;
    }
    for (uint8_t i = 0; i < DIGITIZER_CONTACT_COUNT; i++) {
        state->contacts[i].tip = false;
    }
    return true;
}
#endif

// Pushes [menu, ring, slot, x, y]: menu 0xFF = closed, ring/slot 0xFF = none.
// On close, ring/slot are the ones that fired. A skipped push stays owed, so
// the close push is delayed, never lost.
void housekeeping_task_bk_radimenu(void) {
    if (!is_keyboard_master()) {
        return;
    }
    if (led.state == LED_FLASH && timer_elapsed(flash_start) >= RADIAL_FLASH_MS) {
        led.state = LED_OFF;
    }
    // A failed send is retried next tick. With the other half unplugged, each
    // send would wait for the transport timeout, so don't try.
    if (memcmp(&led, &led_sent, sizeof(led)) && is_transport_connected() && transaction_rpc_send(RPC_ID_RADIAL_SYNC, sizeof(led), &led)) {
        led_sent = led;
    }
    if (!live) {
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
    // Only menu, pick and ball position leave the keyboard, never keycodes.
    pick_t  p                  = open_menu == NONE ? fired : current;
    uint8_t report[RAW_EPSIZE] = {ARGOS_CMD_PREFIX, argos_id_radial, argos_id_radial_state, open_menu, p.ring, p.slot, x >> 8, x, y >> 8, y};
    raw_hid_send(report, sizeof(report));
    pending   = false;
    moved     = false;
    last_push = timer_read();
}

void bk_radimenu_stop_live(void) {
    live = false;
}

#ifdef RGB_MATRIX_ENABLE
// The key around the centre whose direction is closest to led.angle. Positions
// come from the LED layout, so the mirrored half and column stagger just work.
static uint8_t compass_key(uint8_t row, uint8_t centre) {
    const led_point_t *c    = &g_led_config.point[centre];
    uint8_t            best = NO_LED;
    float              best_diff = 360.0f;
    for (uint8_t r = row - 1; r <= row + 1; r++) {
        for (uint8_t col = RADIAL_COMPASS_COL - 1; col <= RADIAL_COMPASS_COL + 1; col++) {
            uint8_t i = g_led_config.matrix_co[r][col];
            if (i == NO_LED || i == centre) continue;
            // 0 = up, clockwise; LED y grows downward.
            float angle = atan2f(g_led_config.point[i].x - c->x, c->y - g_led_config.point[i].y) * 180.0f / (float)M_PI;
            float diff  = fabsf(fmodf(angle - led.angle + 540.0f, 360.0f) - 180.0f);
            if (diff < best_diff) {
                best      = i;
                best_diff = diff;
            }
        }
    }
    return best;
}

bool bk_radimenu_rgb_indicators(uint8_t led_min, uint8_t led_max) {
    if (led.state == LED_OFF) {
        return false;
    }
    hsv_t hsv = led.state == LED_FLASH ? (hsv_t){HSV_WHITE} : led.ring ? (hsv_t){RADIAL_RING1_HSV} : (hsv_t){RADIAL_RING0_HSV};
    hsv.v     = rgb_matrix_get_val();
    rgb_t rgb = hsv_to_rgb(hsv);
    for (uint8_t i = led_min; i < led_max; i++) {
        rgb_matrix_set_color(i, 0, 0, 0);
    }
    // Same compass on both halves; each half only paints its own LEDs.
    for (uint8_t row = RADIAL_COMPASS_ROW; row < MATRIX_ROWS; row += MATRIX_ROWS / 2) {
        uint8_t centre = g_led_config.matrix_co[row][RADIAL_COMPASS_COL];
        if (centre == NO_LED) continue;
        uint8_t lit = led.state == LED_CENTRE ? centre : compass_key(row, centre);
        if (lit >= led_min && lit < led_max) {
            rgb_matrix_set_color(lit, rgb.r, rgb.g, rgb.b);
        }
    }
    return true;
}
#endif

// Geometry on the wire: dead_zone, ring 0 width, ring 1 width, u16 BE each.
static geometry_t read_geometry(const uint8_t *p) {
    return (geometry_t){p[0] << 8 | p[1], {p[2] << 8 | p[3], p[4] << 8 | p[5]}};
}

static void write_geometry(uint8_t *p, const geometry_t *g) {
    p[0] = g->dead_zone >> 8;
    p[1] = g->dead_zone;
    p[2] = g->ring_distance[0] >> 8;
    p[3] = g->ring_distance[0];
    p[4] = g->ring_distance[1] >> 8;
    p[5] = g->ring_distance[1];
}

// Keycode discovery: names in the order of qmk_module.json.
void bk_radimenu_keycode_batch(uint8_t batch, uint8_t *data) {
    static const char *const names[MENU_COUNT] = {"RADIAL1", "RADIAL2", "RADIAL3", "RADIAL4", "RADIAL5", "RADIAL6", "RADIAL7", "RADIAL8"};
    argos_pack_keycode_names(batch, RADIAL1, names, MENU_COUNT, data);
}

bool bk_radimenu_dispatch_command(uint8_t *data) {
    switch (data[0]) {
        case argos_id_radial_get_info: // menu count, max rings, max slots per ring
            data[1] = MENU_COUNT;
            data[2] = RING_COUNT;
            data[3] = SLOT_COUNT;
            return true;
        // Each set stores and write_menu_eeproms only a fully valid request, then replies like its get.
        case argos_id_radial_set_settings:
        case argos_id_radial_get_settings: { // release_window_ms (any value), global geometry
            geometry_t g = read_geometry(&data[3]);
            if (data[0] == argos_id_radial_set_settings && geometry_valid(&g)) {
                radial.release_window_ms = data[1] << 8 | data[2];
                radial.global_geometry   = g;
                write_menu_eeprom(&radial, offsetof(radial_t, menus));
            }
            data[1] = radial.release_window_ms >> 8;
            data[2] = radial.release_window_ms;
            write_geometry(&data[3], &radial.global_geometry);
            return true;
        }
        case argos_id_radial_set_menu:
        case argos_id_radial_get_menu: { // data[1] = menu; ring_count, slot_count + rotation per ring, own geometry, customized
            if (data[1] >= MENU_COUNT) {
                return false;
            }
            radial_menu_t *m = &radial.menus[data[1]];
            if (data[0] == argos_id_radial_set_menu) {
                radial_menu_t c = *m; // keeps the slots
                c.ring_count    = data[2];
                c.geometry      = read_geometry(&data[7]);
                c.customized    = data[13] != 0;
                for (uint8_t r = 0; r < RING_COUNT; r++) {
                    c.rings[r].slot_count = data[3 + r * 2];
                    c.rings[r].rotation   = data[4 + r * 2] != 0;
                }
                if (menu_valid(&c)) {
                    *m = c;
                    write_menu_eeprom(m, sizeof(*m));
                }
            }
            data[2] = m->ring_count;
            for (uint8_t r = 0; r < RING_COUNT; r++) {
                data[3 + r * 2] = m->rings[r].slot_count;
                data[4 + r * 2] = m->rings[r].rotation;
            }
            write_geometry(&data[7], &m->geometry);
            data[13] = m->customized;
            return true;
        }
        case argos_id_radial_set_slot:
        case argos_id_radial_get_slot: { // data[1..3] = menu, ring, slot; keycode, software_id, action
            if (data[1] >= MENU_COUNT || data[2] >= RING_COUNT || data[3] >= SLOT_COUNT) {
                return false;
            }
            radial_slot_t *s = &radial.menus[data[1]].rings[data[2]].slots[data[3]];
            if (data[0] == argos_id_radial_set_slot) {
                *s = (radial_slot_t){data[4] << 8 | data[5], data[6] << 8 | data[7], data[8] << 8 | data[9]};
                write_menu_eeprom(s, sizeof(*s));
            }
            data[4] = s->keycode >> 8;
            data[5] = s->keycode;
            data[6] = s->software_id >> 8;
            data[7] = s->software_id;
            data[8] = s->action >> 8;
            data[9] = s->action;
            return true;
        }
        case argos_id_radial_set_live: // data[1] = enable, echoed back
            live    = data[1];
            pending = live; // start the webapp in sync
            uprintf("radimenu: live %u\n", live);
            return true;
        default:
            return false;
    }
}
