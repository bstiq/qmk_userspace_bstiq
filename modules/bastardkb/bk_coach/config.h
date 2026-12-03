// Copyright 2026 Quentin LEBASTARD <bstkbd@gmail.com>
// SPDX-License-Identifier: GPL-2.0-or-later

#pragma once

// Layer and pointer-mode timers stop accumulating once there has been no key
// press or pointer motion for this long. Suspend also pauses them.
#ifndef COACH_IDLE_TIMEOUT_MS
#    define COACH_IDLE_TIMEOUT_MS 30000
#endif

// A break is a gap between two inputs of at least COACH_BREAK_MIN_MS. Gaps of
// COACH_BREAK_MAX_MS or more mean the user was away, not on a break.
#ifndef COACH_BREAK_MIN_MS
#    define COACH_BREAK_MIN_MS 60000 // 1 minute, for testing
#endif
#ifndef COACH_BREAK_MAX_MS
#    define COACH_BREAK_MAX_MS 7200000 // 2 hours
#endif
