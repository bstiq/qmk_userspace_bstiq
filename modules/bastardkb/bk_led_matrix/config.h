// Copyright 2026 Ying Kun Zhan <ying@zhan.co.nl>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

// Held-modifier names are drawn on the panel half, which needn't be the USB half.
#ifndef SPLIT_MODS_ENABLE
#    define SPLIT_MODS_ENABLE
#endif

// Motion style at offset 0, timeouts/idle/cycle mask at 1..5.
#define EECONFIG_MODULE_BK_LED_MATRIX_DATA_SIZE 8
