// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

/*
 * Keep split transaction IDs stable across optional modules with a 31-slot
 * protocol that reserves room for future features.
 *
 * argos/post_config.h is force-included before normal source includes. Include
 * QMK's enum here with each supported enumerator temporarily defined as an
 * assignment, rather than copying the enum and drifting from upstream. IDs
 * 21-24 and 26-30 are reserved for future, explicitly numbered transactions.
 * Slot 30 is an unused fencepost that fixes NUM_TOTAL_TRANSACTIONS at 31.
 *
 * Migrating the old 26-slot table to 31 changes the serial handshake. Every
 * half must be manually flashed once with this firmware before auto-cloning.
 */
#if defined(SPLIT_KEYBOARD) && !defined(__ASSEMBLER__)

/* Reject entries for which this protocol has no permanent assignment. */
#    if defined(USE_I2C)
#        error "Frozen split IDs: I2C_EXECUTE_CALLBACK needs an explicit permanent ID"
#    endif
#    if defined(BACKLIGHT_ENABLE)
#        error "Frozen split IDs: PUT_BACKLIGHT needs an explicit permanent ID"
#    endif
#    if defined(RGBLIGHT_ENABLE) && defined(RGBLIGHT_SPLIT)
#        error "Frozen split IDs: PUT_RGBLIGHT needs an explicit permanent ID"
#    endif
#    if defined(LED_MATRIX_ENABLE) && defined(LED_MATRIX_SPLIT)
#        error "Frozen split IDs: PUT_LED_MATRIX needs an explicit permanent ID"
#    endif
#    if defined(WPM_ENABLE) && defined(SPLIT_WPM_ENABLE)
#        error "Frozen split IDs: PUT_WPM needs an explicit permanent ID"
#    endif
#    if defined(OLED_ENABLE) && defined(SPLIT_OLED_ENABLE)
#        error "Frozen split IDs: PUT_OLED needs an explicit permanent ID"
#    endif
#    if defined(ST7565_ENABLE) && defined(SPLIT_ST7565_ENABLE)
#        error "Frozen split IDs: PUT_ST7565 needs an explicit permanent ID"
#    endif
#    if defined(DIGITIZER_ENABLE) && defined(SPLIT_DIGITIZER_ENABLE)
#        error "Frozen split IDs: split digitizer transactions need explicit permanent IDs"
#    endif
#    if defined(SPLIT_WATCHDOG_ENABLE)
#        error "Frozen split IDs: PUT_WATCHDOG needs an explicit permanent ID"
#    endif
#    if defined(HAPTIC_ENABLE) && defined(SPLIT_HAPTIC_ENABLE)
#        error "Frozen split IDs: PUT_HAPTIC needs an explicit permanent ID"
#    endif
#    if defined(SPLIT_ACTIVITY_ENABLE)
#        error "Frozen split IDs: PUT_ACTIVITY needs an explicit permanent ID"
#    endif
#    if defined(SPLIT_TRANSACTION_IDS_USER)
#        error "Frozen split IDs: user transactions need explicit permanent IDs in this header"
#    endif
#    if defined(OS_DETECTION_ENABLE) && defined(SPLIT_DETECTED_OS_ENABLE)
#        error "Frozen split IDs: PUT_DETECTED_OS needs an explicit permanent ID"
#    endif

/* Permanent values. These match the deployed, fully-featured Procyon map. */
#    define BK_TID_GET_SLAVE_MATRIX_CHECKSUM 0
#    define BK_TID_GET_SLAVE_MATRIX_DATA 1
#    define BK_TID_PUT_MASTER_MATRIX 2
#    define BK_TID_GET_ENCODERS_CHECKSUM 3
#    define BK_TID_GET_ENCODERS_DATA 4
#    define BK_TID_CMD_ENCODER_DRAIN 5
#    define BK_TID_PUT_SYNC_TIMER 6
#    define BK_TID_PUT_LAYER_STATE 7
#    define BK_TID_PUT_DEFAULT_LAYER_STATE 8
#    define BK_TID_PUT_LED_STATE 9
#    define BK_TID_PUT_MODS 10
#    define BK_TID_PUT_RGB_MATRIX 11
#    define BK_TID_GET_POINTING_CHECKSUM 12
#    define BK_TID_GET_POINTING_DATA 13
#    define BK_TID_PUT_POINTING_CPI 14
#    define BK_TID_PUT_RPC_INFO 15
#    define BK_TID_PUT_RPC_REQ_DATA 16
#    define BK_TID_EXECUTE_RPC 17
#    define BK_TID_GET_RPC_RESP_DATA 18
#    define BK_TID_RPC_ID_RGB_SYNC 19
#    define BK_TID_RPC_ID_LED_MATRIX_SYNC 20
/* IDs 21-24 and 26-29 are reserved; slot 30 is the fixed-count fencepost. */
#    define BK_TID_PUT_BK_SPLIT_FLASH 25
#    define BK_TID_RESERVED_30 30
#    define BK_TID_NUM_TOTAL_TRANSACTIONS 31

/* Optional features only control presence, never numbering. */
#    define GET_SLAVE_MATRIX_CHECKSUM GET_SLAVE_MATRIX_CHECKSUM = BK_TID_GET_SLAVE_MATRIX_CHECKSUM
#    define GET_SLAVE_MATRIX_DATA GET_SLAVE_MATRIX_DATA = BK_TID_GET_SLAVE_MATRIX_DATA
#    define PUT_MASTER_MATRIX PUT_MASTER_MATRIX = BK_TID_PUT_MASTER_MATRIX
#    define GET_ENCODERS_CHECKSUM GET_ENCODERS_CHECKSUM = BK_TID_GET_ENCODERS_CHECKSUM
#    define GET_ENCODERS_DATA GET_ENCODERS_DATA = BK_TID_GET_ENCODERS_DATA
#    define CMD_ENCODER_DRAIN CMD_ENCODER_DRAIN = BK_TID_CMD_ENCODER_DRAIN
#    define PUT_SYNC_TIMER PUT_SYNC_TIMER = BK_TID_PUT_SYNC_TIMER
#    define PUT_LAYER_STATE PUT_LAYER_STATE = BK_TID_PUT_LAYER_STATE
#    define PUT_DEFAULT_LAYER_STATE PUT_DEFAULT_LAYER_STATE = BK_TID_PUT_DEFAULT_LAYER_STATE
#    define PUT_LED_STATE PUT_LED_STATE = BK_TID_PUT_LED_STATE
#    define PUT_MODS PUT_MODS = BK_TID_PUT_MODS
#    define PUT_RGB_MATRIX PUT_RGB_MATRIX = BK_TID_PUT_RGB_MATRIX
#    define GET_POINTING_CHECKSUM GET_POINTING_CHECKSUM = BK_TID_GET_POINTING_CHECKSUM
#    define GET_POINTING_DATA GET_POINTING_DATA = BK_TID_GET_POINTING_DATA
#    define PUT_POINTING_CPI PUT_POINTING_CPI = BK_TID_PUT_POINTING_CPI
#    define PUT_RPC_INFO PUT_RPC_INFO = BK_TID_PUT_RPC_INFO
#    define PUT_RPC_REQ_DATA PUT_RPC_REQ_DATA = BK_TID_PUT_RPC_REQ_DATA
#    define EXECUTE_RPC EXECUTE_RPC = BK_TID_EXECUTE_RPC
#    define GET_RPC_RESP_DATA GET_RPC_RESP_DATA = BK_TID_GET_RPC_RESP_DATA
#    define RPC_ID_RGB_SYNC RPC_ID_RGB_SYNC = BK_TID_RPC_ID_RGB_SYNC
#    define RPC_ID_LED_MATRIX_SYNC RPC_ID_LED_MATRIX_SYNC = BK_TID_RPC_ID_LED_MATRIX_SYNC
#    define PUT_BK_SPLIT_FLASH PUT_BK_SPLIT_FLASH = BK_TID_PUT_BK_SPLIT_FLASH
#    define BK_SPLIT_TRANSACTION_RESERVED_30 BK_SPLIT_TRANSACTION_RESERVED_30 = BK_TID_RESERVED_30

/* NUM_TOTAL_TRANSACTIONS derives from the final ID and is asserted below. */
#    include "transaction_id_define.h"

/* Do not let the enum-rewriting macros leak into ordinary source includes. */
#    undef GET_SLAVE_MATRIX_CHECKSUM
#    undef GET_SLAVE_MATRIX_DATA
#    undef PUT_MASTER_MATRIX
#    undef GET_ENCODERS_CHECKSUM
#    undef GET_ENCODERS_DATA
#    undef CMD_ENCODER_DRAIN
#    undef PUT_SYNC_TIMER
#    undef PUT_LAYER_STATE
#    undef PUT_DEFAULT_LAYER_STATE
#    undef PUT_LED_STATE
#    undef PUT_MODS
#    undef PUT_RGB_MATRIX
#    undef GET_POINTING_CHECKSUM
#    undef GET_POINTING_DATA
#    undef PUT_POINTING_CPI
#    undef PUT_RPC_INFO
#    undef PUT_RPC_REQ_DATA
#    undef EXECUTE_RPC
#    undef GET_RPC_RESP_DATA
#    undef RPC_ID_RGB_SYNC
#    undef RPC_ID_LED_MATRIX_SYNC
#    undef PUT_BK_SPLIT_FLASH
#    undef BK_SPLIT_TRANSACTION_RESERVED_30

/* Sum equals union only when every pinned value occurs exactly once. */
#    define BK_TID_MASK                                                                                                                 \
        ((1ULL << BK_TID_GET_SLAVE_MATRIX_CHECKSUM) | (1ULL << BK_TID_GET_SLAVE_MATRIX_DATA) | (1ULL << BK_TID_PUT_MASTER_MATRIX) | \
         (1ULL << BK_TID_GET_ENCODERS_CHECKSUM) | (1ULL << BK_TID_GET_ENCODERS_DATA) | (1ULL << BK_TID_CMD_ENCODER_DRAIN) |         \
         (1ULL << BK_TID_PUT_SYNC_TIMER) | (1ULL << BK_TID_PUT_LAYER_STATE) | (1ULL << BK_TID_PUT_DEFAULT_LAYER_STATE) |            \
         (1ULL << BK_TID_PUT_LED_STATE) | (1ULL << BK_TID_PUT_MODS) | (1ULL << BK_TID_PUT_RGB_MATRIX) |                              \
         (1ULL << BK_TID_GET_POINTING_CHECKSUM) | (1ULL << BK_TID_GET_POINTING_DATA) | (1ULL << BK_TID_PUT_POINTING_CPI) |          \
         (1ULL << BK_TID_PUT_RPC_INFO) | (1ULL << BK_TID_PUT_RPC_REQ_DATA) | (1ULL << BK_TID_EXECUTE_RPC) |                          \
         (1ULL << BK_TID_GET_RPC_RESP_DATA) | (1ULL << BK_TID_RPC_ID_RGB_SYNC) | (1ULL << BK_TID_RPC_ID_LED_MATRIX_SYNC) |          \
         (1ULL << BK_TID_PUT_BK_SPLIT_FLASH) | (1ULL << BK_TID_RESERVED_30))
#    define BK_TID_SUM                                                                                                                  \
        ((1ULL << BK_TID_GET_SLAVE_MATRIX_CHECKSUM) + (1ULL << BK_TID_GET_SLAVE_MATRIX_DATA) + (1ULL << BK_TID_PUT_MASTER_MATRIX) + \
         (1ULL << BK_TID_GET_ENCODERS_CHECKSUM) + (1ULL << BK_TID_GET_ENCODERS_DATA) + (1ULL << BK_TID_CMD_ENCODER_DRAIN) +         \
         (1ULL << BK_TID_PUT_SYNC_TIMER) + (1ULL << BK_TID_PUT_LAYER_STATE) + (1ULL << BK_TID_PUT_DEFAULT_LAYER_STATE) +            \
         (1ULL << BK_TID_PUT_LED_STATE) + (1ULL << BK_TID_PUT_MODS) + (1ULL << BK_TID_PUT_RGB_MATRIX) +                              \
         (1ULL << BK_TID_GET_POINTING_CHECKSUM) + (1ULL << BK_TID_GET_POINTING_DATA) + (1ULL << BK_TID_PUT_POINTING_CPI) +          \
         (1ULL << BK_TID_PUT_RPC_INFO) + (1ULL << BK_TID_PUT_RPC_REQ_DATA) + (1ULL << BK_TID_EXECUTE_RPC) +                          \
         (1ULL << BK_TID_GET_RPC_RESP_DATA) + (1ULL << BK_TID_RPC_ID_RGB_SYNC) + (1ULL << BK_TID_RPC_ID_LED_MATRIX_SYNC) +          \
         (1ULL << BK_TID_PUT_BK_SPLIT_FLASH) + (1ULL << BK_TID_RESERVED_30))

STATIC_ASSERT(PUT_BK_SPLIT_FLASH == 25, "PUT_BK_SPLIT_FLASH must remain transaction 25");
STATIC_ASSERT(BK_SPLIT_TRANSACTION_RESERVED_30 == 30, "The split table fencepost must remain at transaction 30");
STATIC_ASSERT(NUM_TOTAL_TRANSACTIONS == 31, "The split protocol must retain 31 slots for forward-compatible cloning");
STATIC_ASSERT(BK_TID_SUM == BK_TID_MASK, "Duplicate pinned split transaction IDs");
STATIC_ASSERT((BK_TID_MASK >> NUM_TOTAL_TRANSACTIONS) == 0, "A pinned split transaction ID is outside the transaction table");
STATIC_ASSERT(GET_RPC_RESP_DATA < RPC_ID_RGB_SYNC, "Core RPC entries collide with Argos RPC IDs");
STATIC_ASSERT(RPC_ID_RGB_SYNC != RPC_ID_LED_MATRIX_SYNC, "Argos RPC IDs must be distinct");
STATIC_ASSERT(RPC_ID_RGB_SYNC != PUT_BK_SPLIT_FLASH && RPC_ID_LED_MATRIX_SYNC != PUT_BK_SPLIT_FLASH, "Argos RPC IDs collide with split flash");

#endif
