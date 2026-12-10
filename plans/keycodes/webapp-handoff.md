# Keycode discovery: reading the custom keycodes over raw HID

This document is for building the webapp side of BastardKB **keycode discovery**.

The webapp currently has the BastardKB custom keycodes (pointing modes, radial menus)
hardcoded. With this feature, the keyboard reports which custom keycodes it has, what
they're called and **what number each one has**. It covers the pointing device and radial
menu keycodes. The LED matrix keycode (`LM_ANIM`, `0x7E21`) and the keymap's own custom
keycodes are **not** reported: keep handling those as today.

## Keycode numbers are no longer fixed

On older firmware these keycodes had fixed numbers (`0x7E00`-`0x7E1F` pointing,
`0x7E22`-`0x7E29` radial). On firmware with discovery they're **numbered at build time**,
in the `0x77C0`-`0x77FF` range, and the numbers change with the firmware's module list. For
example, one build has `RADIAL1` = `0x77C0` and `DPI_MOD` = `0x77C8`, but a build with
different modules may not.

- **The only source of these numbers is discovery.** Never write a `0x7Exx` pointing or
  radial code to firmware that supports discovery.
- Refer to these keycodes **by name** inside the webapp (defaults, presets, saved layouts,
  import/export), and turn a name into a number with the discovered list of the board that
  is connected.
- Keep the old hardcoded `0x7Exx` table only for firmware that doesn't support discovery
  (see "Detecting support"), and for `LM_ANIM`.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- **Keep only one request in flight at a time.** Replies have no request ID. Send these
  requests through the same queue as all other HID traffic.
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Request layout

```
[0]  0x90   Argos prefix (BastardKB's extension on top of VIA)
[1]  0x21   keycode discovery
[2]  batch  batch number, echoed back
```

The rest of the request is zero.

## Reply layout

```
[0]      0x90
[1]      0x21
[2]      batch     echoed
[3]      last      1 = this is the last batch, stop asking
[4]      count     number of names in this batch (0 = empty batch)
[5..6]   first     keycode of the first name, big-endian
[7..31]  names     `count` names, each followed by a 0 byte
```

- Name `i` (counting from 0) is keycode **`first + i`**.
- Names are ASCII, at most 24 characters. They're the firmware's keycode names, e.g.
  `DPI_MOD`, `SNP_TOG`, `RADIAL1`.
- A name is never split across two batches.
- **Read exactly `count` names.** The bytes after the last name are undefined and may hold
  leftovers.
- A batch can be empty (`count` 0) and still not be the last one. Skip it and keep going.

## Walking the batches

Ask batch `0`, then `1`, `2`, ... until a reply has `last` = 1. Today that is batch
`0x3F`, so a full load is 64 requests. The batch numbers are reserved per module:

| Batches | Owner |
|---|---|
| `0x00`-`0x0F` | Argos core (none yet, all empty) |
| `0x10`-`0x2F` | pointing device: `DPI_MOD` ... `INVY` (32 keycodes) |
| `0x30`-`0x3F` | radial menus: `RADIAL1` ... `RADIAL8` |

**Don't hardcode this table, or the value `0x3F`.** Rely on `last` and `count` only: new
modules will get new ranges, and `last` will move. A module that isn't in the firmware
(e.g. a board without a pointing device) just replies `count` 0 for its batches.

## Detecting support

The Argos protocol version was **not** raised for this feature. Send batch `0`. If the
reply's byte `[0]` is **`0xFF`** (VIA's "unhandled command"), the firmware has no keycode
discovery: use the hardcoded list, as today.

## Async load

Don't make the user wait for the keycode list before they can use the app.

1. Start the load **after the connect handshake** (Argos `get_kb_info`, keymap read), as a
   background task. Don't `await` it in the connect path.
2. Until it finishes, a key holding a code in `0x77C0`-`0x77FF` renders as its hex value
   (or a "loading" placeholder), and the picker hides the pointing and radial keycodes.
   `0x7Exx` codes keep their hardcoded labels.
3. When the load finishes, **add the discovered list in one go** and re-render the keymap
   and the picker. Don't show a half-loaded list.
4. Other HID requests (keymap edits, settings) can interleave with the load, because each
   batch is a separate request through the shared queue. Don't hold the queue for all 64
   batches.
5. **Cancel the load on disconnect**, and start a fresh one on the next connect: the user
   may have flashed different firmware in between. Make sure a load from a previous
   connection can't write its result into the current one (check a connection id or an
   `AbortSignal` before you commit).

### The one place to wait: writing keycodes after a flash

A flash erases the keymap, and the webapp then writes the keymap (and any combos, tap
dances or radial slots) itself. If anything it writes contains a pointing or radial
keycode, **wait for discovery to finish first**, and map each name to the discovered
number. If discovery failed, don't write those keys with a guessed number: retry
discovery, and if it still fails, tell the user and leave those keys unset.

## Retries

- **Timeout per request: 500 ms.** The keyboard replies straight away, so a missing reply
  means it was lost.
- **Up to 3 attempts per batch**, then give up on the whole load.
- **Match the reply**: byte `[0]` = `0x90`, `[1]` = `0x21`, `[2]` = the batch you asked for.
  A reply that doesn't match is a stray reply to something else. Ignore it and keep
  waiting until the timeout.
- **`0xFF` at byte `[0]`** is not a failure to retry: the firmware is older and doesn't
  support the command. Stop and use the hardcoded `0x7Exx` list, which is correct for that
  firmware.
- **If the load gives up**, log a warning, keep showing `0x77C0`-`0x77FF` codes as hex, and
  try again on the next connect. **Don't fall back to the hardcoded list**: its numbers are
  wrong for this firmware. Don't use a partial list either: a missing batch would hide
  keycodes.
- **Sanity checks** that also count as a failed load: fewer than `count` 0-terminated
  names in bytes `[7..31]`, a non-ASCII name, or more than 256 batches without `last`.

## Example code

Assumes the app's HID queue offers `request(bytes, { timeout, match })`. It sends one
report, resolves with the first reply where `match(reply)` is true, rejects on timeout,
and keeps one request in flight.

```js
const ARGOS = 0x90, KEYCODES = 0x21, UNHANDLED = 0xFF;

class Unsupported extends Error {}

async function requestBatch(hid, batch, signal) {
  const req = new Uint8Array(32);
  req.set([ARGOS, KEYCODES, batch]);
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    try {
      const reply = await hid.request(req, {
        timeout: 500,
        match: r => r[0] === UNHANDLED || (r[0] === ARGOS && r[1] === KEYCODES && r[2] === batch),
      });
      if (reply[0] === UNHANDLED) throw new Unsupported();
      return reply;
    } catch (e) {
      if (e instanceof Unsupported || attempt === 3) throw e;
    }
  }
}

function parseBatch(reply) {
  const count = reply[4];
  const first = (reply[5] << 8) | reply[6];
  const keycodes = [];
  let pos = 7;
  for (let i = 0; i < count; i++) {
    const end = reply.indexOf(0, pos);
    if (end === -1) throw new Error('truncated name');
    const name = String.fromCharCode(...reply.slice(pos, end));
    if (!/^[\x21-\x7E]+$/.test(name)) throw new Error('bad name');
    keycodes.push({ code: first + i, name });
    pos = end + 1;
  }
  return { last: reply[3] === 1, keycodes };
}

// Resolves with { status: 'ok', keycodes }, { status: 'unsupported' } (older firmware:
// use the hardcoded 0x7Exx list) or { status: 'failed' } (show 0x77xx codes as hex).
async function loadCustomKeycodes(hid, signal) {
  const all = [];
  try {
    for (let batch = 0; batch < 256; batch++) {
      const { last, keycodes } = parseBatch(await requestBatch(hid, batch, signal));
      all.push(...keycodes);
      if (last) return { status: 'ok', keycodes: all };
    }
    throw new Error('no last batch');
  } catch (e) {
    if (e instanceof Unsupported) return { status: 'unsupported' };
    if (!signal.aborted) console.warn('keycode discovery failed', e);
    return { status: 'failed' };
  }
}

// On connect, after the handshake (not awaited). Keep the promise: the
// post-flash keymap write awaits it.
// const ctrl = new AbortController();               // abort it on disconnect
// const discovery = loadCustomKeycodes(hid, ctrl.signal);
// discovery.then(result => {
//   if (!ctrl.signal.aborted) applyDiscovery(result);  // add list + re-render
// });
```

## Displaying the names

The names are code identifiers, not polished labels (`S_D_MOD`, `PCUSTOM3_TOG`). Show
them as they are. If you keep a nicer label or tooltip for some of them, key it by
**name**, never by keycode number, and fall back to the raw name for anything you don't
know. That way new firmware keycodes show up without a webapp update.

## Example

Batch `0x10` (first pointing batch), then an empty batch and the last one. The numbers
are from one build (charybdis 3x5); yours may differ:

```
→ 90 21 10 00 ...
← 90 21 10 00 03 77 C8  44 50 49 5F 4D 4F 44 00  44 50 49 5F 52 4D 4F 44 00  53 5F 44 5F 4D 4F 44 00
                        D  P  I  _  M  O  D      D  P  I  _  R  M  O  D      S  _  D  _  M  O  D
   → 0x77C8 DPI_MOD, 0x77C9 DPI_RMOD, 0x77CA S_D_MOD

→ 90 21 00 00 ...
← 90 21 00 00 00 ...        empty, keep going

→ 90 21 3F 00 ...
← 90 21 3F 01 00 ...        empty and last: done
```
