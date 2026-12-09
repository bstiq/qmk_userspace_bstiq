# Layer names: reading and setting layer names over raw HID

This document is for building the webapp side of BastardKB **layer names**.

The keyboard stores one name per layer, up to 16 bytes each. It doesn't read or display
them: it keeps the bytes the webapp sends and returns them. Encoding, character rules and
display are up to the webapp.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- **Keep only one request in flight at a time.** Replies have no request ID.
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Request layout

```
[0]      0x90   Argos prefix (BastardKB's extension on top of VIA)
[1]      0x20   layer names
[2]      sub    0x01 get, 0x02 set
[3]      layer  layer index, echoed back
[4..19]  name   16 bytes (set only; 0 for get)
```

The reply is the same 32-byte buffer sent back, with bytes `[4..19]` holding the name
as stored on the keyboard.

## Detecting support

The Argos protocol version was **not** raised for this feature. To check whether the
firmware supports layer names, send a get for layer 0. If the reply's byte `[0]` is
**`0xFF`** (VIA's "unhandled command"), the firmware has no layer names: hide the feature.

## Layer count

Names exist for layers `0 .. layer_count - 1`, where `layer_count` is VIA's layer count
(`id_dynamic_keymap_get_layer_count`, `0x11`; currently 8). A get or set on a higher layer
saves nothing and replies with an all-zero name.

## Name format

- 16 bytes, padded with `0`. A name that uses all 16 bytes has **no terminating zero**.
- All zeros means "no name".
- The keyboard accepts any bytes. Encode as **UTF-8**, and limit names to **16 bytes, not
  16 characters**: accented letters take 2 bytes, emoji 4. Don't cut a multi-byte
  character in half; measure with `new TextEncoder().encode(name).length`.

Decoding:

```js
function decodeName(reply) {           // reply: Uint8Array(32)
  const bytes = reply.slice(4, 20);
  const end = bytes.indexOf(0);
  const used = end === -1 ? bytes : bytes.slice(0, end);
  try {
    const name = new TextDecoder('utf-8', { fatal: true }).decode(used);
    return /[\u0000-\u001F\u007F]/.test(name) ? '' : name;
  } catch {
    return '';                          // not valid UTF-8
  }
}
```

**Treat anything that doesn't decode cleanly as "no name".** On keyboards that were
updated from older firmware, the storage for names may hold leftover bytes until a name
is set. The check above hides that junk. Setting a name (or an empty one) overwrites it.

## get (sub `0x01`)

Request: `[0x90, 0x20, 0x01, layer]`.

| Reply byte | Value |
|---|---|
| 3 | layer (echoed) |
| 4..19 | stored name |

## set (sub `0x02`)

Request: `[0x90, 0x20, 0x02, layer, name[0..15]]`, name zero-padded to 16 bytes.
Send 16 zero bytes to clear a name.

| Reply byte | Value |
|---|---|
| 3 | layer (echoed) |
| 4..19 | the name as stored, read back after saving |

Compare the reply's name with what you sent to confirm the save. If they differ (for
example, all zeros because the layer was out of range), nothing was saved.

Each set writes to the keyboard's flash storage. Send it when the user confirms a
name (blur, Enter, Save), **not on every keystroke**.

## Example

Set layer 2 to `Nav`, then read it back:

```
→ 90 20 02 02 4E 61 76 00 00 00 00 00 00 00 00 00 00 00 00 00 ...
← 90 20 02 02 4E 61 76 00 00 00 00 00 00 00 00 00 00 00 00 00 ...

→ 90 20 01 02 00 ...
← 90 20 01 02 4E 61 76 00 00 00 00 00 00 00 00 00 00 00 00 00 ...
```
