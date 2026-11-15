// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once

// Declares this module's split transaction id. The generated
// split_transaction_id_community_modules.inc expands it into the
// serial_transaction_id enum as PUT_BK_SPLIT_FLASH, and its presence turns on
// SPLIT_TRANSACTION_RPC, which provides the shared-memory buffers we reuse
// (a module has no buffer of its own).
// #define SPLIT_TRANSACTION_IDS_MODULE_BK_SPLIT_FLASH PUT_BK_SPLIT_FLASH

// The chunk is carried in the RPC m2s shared-memory buffer (a module has no
// buffer of its own), so that buffer must hold one full-size chunk. The default
// is 32 bytes.
#define RPC_M2S_BUFFER_SIZE 240

// The clone streams a new image while the secondary still runs the old one, so
// both must agree on the whole split transaction table, not just on the frozen
// PUT_BK_SPLIT_FLASH id: QMK's regular split sync (matrix, layers, mods, RPC...)
// keeps running between chunks, and a shifted id makes the two halves expect
// different payload sizes, which desyncs the link and fails the stream with
// `reason=tx`. QMK numbers those ids from feature flags, so any flag that only
// some modules turn on must be forced on here. bk_led_matrix enables
// SPLIT_MODS_ENABLE (adds PUT_MODS, shifting every later id by one).
#ifndef SPLIT_MODS_ENABLE
#    define SPLIT_MODS_ENABLE
#endif

// The master's firmware fingerprint (whole-image CRC-32, 4 bytes) is stored in
// the argos EEPROM block at ARGOS_OFFSET_SPLIT_FLASH_CONFIG; see
// argos/post_config.h.
