# PiP: push layer changes to the configurator (ARGOS 0x1D)

The configurator's "Visualize" window shows the active layer live. It never
polls: once the host opts in, the keyboard pushes layer changes over raw HID.
Ships with Coach in protocol 0x008, so the version number stays as it is.

The host side already exists. The firmware must match it byte for byte.

## Protocol

Master command `HOST_EVENTS = 0x1D`. Reports are 32 bytes, zero-padded.

| Sub  | Name          | Direction                   | Bytes |
|------|---------------|-----------------------------|-------|
| 0x01 | LAYER_CHANGED | keyboard → host, unsolicited | `90 1D 01 ls3 ls2 ls1 ls0 dl3 dl2 dl1 dl0` |
| 0x02 | SET_PIP_MODE  | host → keyboard, with reply | request `90 1D 02 enable`, reply `90 1D 02 enable` |

- `ls` is `layer_state` and `dl` is `default_layer_state`, both 32-bit big-endian.
- `enable` is 1 when the window opens and 0 when it closes.
- The host never sends 0x01. It routes every report starting `90 1D 01` to its
  event handler, so pushes must use exactly that prefix.
- Only layer state ever leaves the keyboard. Never key presses, positions or
  keycodes: anything that can open raw HID could otherwise keylog.

## Where the code goes

PiP lives in the Coach module. Argos only routes the command.

| File | Change |
|---|---|
| `modules/bastardkb/argos/argos.h` | `argos_id_host_events = 0x1D` in the master enum, comment "sub-command, see bk_coach.h" |
| `modules/bastardkb/argos/argos.c` | in the existing `COMMUNITY_MODULE_BK_COACH_ENABLE` block: `case argos_id_host_events: send_data = bk_coach_dispatch_host_events(command_data);` |
| `modules/bastardkb/bk_coach/bk_coach.h` | sub enum (`layer_changed = 0x01`, `set_pip_mode = 0x02`), one-line note on the format, `bool bk_coach_dispatch_host_events(uint8_t *data);` |
| `modules/bastardkb/bk_coach/bk_coach.c` | state, dispatch, push from housekeeping, USB reset hook |

No new files, no `rules.mk` change, no EEPROM.

## Firmware behaviour

### State (`static`, RAM only)

- `pip_mode_enabled`: false at boot.
- `pip_push_pending`: set on enable, so the first push always goes out.
- The last `(layer_state, default_layer_state)` pair sent.

### SET_PIP_MODE

`bk_coach_dispatch_host_events` handles it:

1. Set `pip_mode_enabled` from `enable`.
2. When enabling, set `pip_push_pending`.
3. Return true. The buffer already holds `90 1D 02 enable`, and Argos sends it
   as the reply from `argos_handle_command`. The reply must always go out: the
   host treats no reply within 5 s as a dead connection.

Any other sub returns false and gets no reply. This matches 0x1A and 0x1C.

### Push

At the end of `housekeeping_task_bk_coach`, after its `is_keyboard_master()`
check, so only the USB half ever sends:

1. Stop if PiP is off.
2. Stop if `pip_push_pending` is clear and the globals match the last pair sent.
3. Stop if the raw HID endpoint is still busy (see "Never block the main loop").
4. Build `90 1D 01` + `layer_state` + `default_layer_state`, big-endian, in a
   zeroed 32-byte buffer. Call `raw_hid_send`.
5. Store the pair as last sent and clear `pip_push_pending`.

Why housekeeping instead of `layer_state_set_*`:

- It runs after every layer hook has returned, so it reads the final state.
  Module hooks run before `_kb` and `_user`, which can still change it.
- Bursts within one loop collapse into one push.
- It already runs after the SET_PIP_MODE reply has gone out, so no
  ordering code is needed.
- A skipped push is retried on the next tick, because the cache only updates
  after a send.

### USB reset

Override `notify_usb_device_state_change_kb`:

- Clear `pip_mode_enabled` when the state is not `USB_DEVICE_STATE_CONFIGURED`.
- Chain to `notify_usb_device_state_change_user`.

Nothing in `bastardkb-qmk` or this userspace defines the `_kb` version.

An unplug resets RAM anyway. Suspend leaves PiP on: pushes are skipped while
nobody reads.

Stock VIA/Vial hosts never send 0x1D, so they never receive a push.

## Never block the main loop

On ChibiOS, `raw_hid_send` copies the report into one of 4 endpoint buffers. If
all 4 are full, it waits up to 100 ms for the host to collect one, and that
wait freezes the matrix scan.

**Example:** Chrome is killed while Visualize is open, so `enable=0` never
arrives. Linux stops polling the raw HID endpoint. The next 4 layer changes
fill the buffers, and the 5th freezes the keyboard for up to 100 ms.

**Fix:** skip the push while the endpoint still holds an uncollected report:

```c
// Skip while the host hasn't collected the previous report: raw_hid_send
// would otherwise block the main loop for up to 100 ms once the queue fills.
if (usbGetTransmitStatusI(&USB_DRIVER, RAW_IN_EPNUM)) {
    return;
}
```

- `usbGetTransmitStatusI` is a public ChibiOS HAL macro. `USB_DRIVER` comes
  from `usb_main.h` and `RAW_IN_EPNUM` from `usb_descriptor.h`.
- QMK only starts the next report once the previous one is collected. So an
  idle endpoint means an empty queue, and `raw_hid_send` returns immediately.
- With nobody reading, at most one report sits in the buffer and every later
  push is skipped. There is never a stall.
- With the host reading, the endpoint clears within about 1 ms. Skipped pushes
  are retried on the next tick, so the host always gets the final state.
- This is ChibiOS-only, which is fine for the RP2040 boards. AVR/LUFA builds
  would need `#ifdef PROTOCOL_CHIBIOS`, not added for now.

## Build check

- Compile one split keyboard with Argos and Coach through WSL.
- Check the `.map` in `~/bastardkb-qmk/.build` for
  `notify_usb_device_state_change_kb` coming from `bk_coach.o`.

## Acceptance checks

1. `90 1D 02 01` gets the reply `90 1D 02 01`, followed by one `90 1D 01 …`
   with the current state.
2. Holding or releasing MO/LT, toggling TG and switching DF each give one push
   with correct big-endian values. Unchanged state gives no duplicates.
3. `90 1D 02 00` gets the reply `90 1D 02 00`, and no pushes follow.
4. After unplug/replug or a USB reset, nothing is pushed until PiP is
   enabled again.
5. With PiP on and nobody reading raw HID, typing never stalls. Test: enable
   PiP, kill the browser on Linux, then tap a layer key 10+ times.
6. A stock VIA session never receives an unsolicited report.

## Out of scope

- Key events
- Polling commands
- A protocol version change
- Host-side changes
