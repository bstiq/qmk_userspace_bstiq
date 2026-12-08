# User settings: listing and editing firmware-defined settings over raw HID

This document is for building the webapp side of BastardKB **user settings**.

Firmware modules (the user's own or ours) register their settings on the keyboard. The
keyboard describes each one: name, type, range, default, step. The webapp lists them and
lets the user edit them. **No webapp change is needed when a module adds a setting**: the UI
is built from what the keyboard reports.

Every value is a 32-bit word. Everything needed to talk to the keyboard is below. You don't
need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- Multi-byte values are **big-endian**.
- **Keep only one request in flight at a time.** Replies have no request ID.
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Protocol layers

Every user settings request looks like this:

```
[0]    0x90   Argos prefix (BastardKB's extension on top of VIA)
[1]    0x1F   user settings
[2]    sub    sub-command
[3]    index  setting index, echoed back in the reply (except get_count)
[4..]  payload
```

The reply is the same 32-byte buffer sent back, with the result written after the index.

## Detecting support

1. **Argos version.** Send `[0x90, 0x01]`. Reply bytes `[2..3]` hold the Argos protocol
   version, u16 big-endian. Below **`0x0008`**, the board has no user settings.
2. **User settings compiled in.** The module is enabled per firmware build, and the Argos
   version wasn't raised for it. Send get_count. If the reply comes back with byte
   `[0]` = **`0xFF`**, user settings aren't on this firmware: hide the section.
3. **Anything to show.** get_count can return `0`: the module is built in but nothing
   registered a setting. Hide the section in that case too.

## Sub-commands

Byte offsets are for the full 32-byte report. Unused request bytes should be `0`.

### get_count (sub `0x01`)

Request: `[0x90, 0x1F, 0x01]`.

| Reply byte | Value |
|---|---|
| 3 | number of settings, `0..32` |

There is no index: the count is written where the index would be. Valid indexes are
`0..count-1`.

### get_info (sub `0x02`)

Request: `[0x90, 0x1F, 0x02, index]`.

| Reply byte | Value |
|---|---|
| 3 | index (echoed) |
| 4 | type: `0` number, `1` toggle, `2` slider, `3` enum |
| 5 | `is_signed`: `1` when min, max, default and value are signed |
| 6..9 | min, 32-bit big-endian |
| 10..13 | max |
| 14..17 | default |
| 18..21 | step. **`0` means 1** |

When `is_signed` is `1`, read min, max and default as `int32` (`getInt32`), otherwise as
`uint32` (`getUint32`). The same goes for the value.

### get_name (sub `0x03`)

Request: `[0x90, 0x1F, 0x03, index]`.

| Reply byte | Value |
|---|---|
| 3 | index (echoed) |
| 4..31 | name, NUL-padded, up to 27 characters |

The name is cut at 27 bytes on the keyboard side. Decode with `TextDecoder` (UTF-8, not
fatal) up to the first `0`. A cut can land in the middle of a multi-byte character.

### get_option_name (sub `0x04`), enum only

Request: `[0x90, 0x1F, 0x04, index, option]`.

| Reply byte | Value |
|---|---|
| 3 | index (echoed) |
| 4 | option (echoed) |
| 5..31 | option name, NUL-padded, up to 26 characters |

An enum always has `min = 0`. Its options are `0..max`, so there are `max + 1` of them, and
the value is the option index. Fetch each name with one request.

### get_value (sub `0x05`)

Request: `[0x90, 0x1F, 0x05, index]`.

| Reply byte | Value |
|---|---|
| 3 | index (echoed) |
| 4..7 | current value, 32-bit big-endian (signed when `is_signed`) |

### set_value (sub `0x06`)

Request: `[0x90, 0x1F, 0x06, index, v₀, v₁, v₂, v₃]`. The value goes at bytes `4..7`,
big-endian. For a signed setting, write it with `setInt32` (two's complement).

The reply is laid out like get_value. It holds **the value the keyboard has now**, not an
echo of the request:

- **Accepted**: the reply holds the new value. It's saved right away and survives unplugging.
- **Rejected**: the reply holds the old value. The keyboard rejects a value that is out of
  `min..max`, or off step (`(value - min)` not a multiple of `step`). The firmware module can
  also refuse a value for its own reasons.
- **Adjusted**: the firmware module can change the value before storing it (clamp it to a
  narrower range, for example). The reply holds what was stored.

So compare the reply with what you sent. If they differ, show the reply's value and tell the
user the keyboard didn't take theirs as-is.

## Rendering by type

| Type | Control | Notes |
|---|---|---|
| `0` number | number input | `min`, `max`, `step` |
| `1` toggle | switch | value `0` = off, `1` = on (`max` is `1`) |
| `2` slider | slider | `min`, `max`, `step`; show the current number next to it |
| `3` enum | dropdown | options `0..max`, labels from get_option_name |

If a type comes back that you don't know (a later firmware), fall back to a number input.
Validate range and step in the UI too, so the user sees why a value isn't allowed. The
keyboard still has the final say.

A "Reset to default" button per setting can just send `set_value` with the default from
get_info. The keyboard has no separate reset command.

## Loading sequence

1. get_count.
2. For each index: get_info, get_name, get_value.
3. For each enum: get_option_name for options `0..max`.

That is `3 × count` requests plus one per enum option. For 32 settings, about 100 requests
plus the options. Names, info and options don't change while the keyboard stays plugged in,
so cache them for the session. Re-read only the values when the page is opened again.

## What the user should know

- **Values are saved on the keyboard.** Each accepted change is written right away, so
  there is no "Save" button.
- **Settings return to default after some firmware changes.** If a firmware update renames
  a setting or moves it in the list, that setting goes back to its default. Flashing a new
  firmware can also wipe saved settings, like other Argos data.
- **The firmware can change values itself** (a module might toggle a setting from a key).
  Those changes aren't pushed to the webapp: re-read the values when showing the page.

## Gotchas

- **Indexes aren't stable across firmware builds.** If you keep anything on the webapp side
  (collapsed sections, favourites), key it by name, not by index.
- **An out-of-range index replies zeros after the echo**: type `0`, empty name, value `0`.
  That looks like a valid number setting, so only ask for indexes below get_count.
- **An out-of-range option replies an empty name.** Only ask for options `0..max`.
- **An unknown sub-command gets no reply at all.** Always use a timeout (500 ms).
- **No user settings module** (or no Argos at all) gets a reply with byte `[0] = 0xFF`.
- **Don't send requests in parallel.** Wait for each reply (or its timeout) before
  sending the next.
- **Names aren't guaranteed unique.** Two modules could use the same name. Show them in
  index order, which follows the order the modules registered.

## Test firmware

`charybdis/3x5` `bwpo` is built with an example module that registers these 5 settings:

| Index | Name | Type | Signed | Min | Max | Default | Step |
|---|---|---|---|---|---|---|---|
| 0 | Example number | number | no | 0 | 1000 | 500 | 1 |
| 1 | Example signed | number | yes | -50 | 50 | 0 | 5 |
| 2 | Example orange LEDs | toggle | no | 0 | 1 | 0 | 0 (= 1) |
| 3 | Example slider | slider | no | 0 | 100 | 50 | 10 |
| 4 | Example enum | enum | no | 0 | 2 | 0 | 0 (= 1) |

The enum options are `Option A`, `Option B` and `Option C`. With `qmk console` open, every
accepted set prints a line such as `user example: 1 Example signed = -15`. A rejected set
prints nothing.

Worth testing: a signed negative value, an off-step value (e.g. `7` on index 1), an
out-of-range value, and an unplug and replug to check that the values were saved.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, USER = 0x1f;
const GET_COUNT = 0x01, GET_INFO = 0x02, GET_NAME = 0x03, GET_OPTION = 0x04, GET_VALUE = 0x05, SET_VALUE = 0x06;

async function openKeyboard(): Promise<HIDDevice> {
  const [dev] = await navigator.hid.requestDevice({ filters: [{ usagePage: 0xff60, usage: 0x61 }] });
  if (!dev) throw new Error("no device selected");
  if (!dev.opened) await dev.open();
  return dev;
}

// Sends one 32-byte report and waits for the first reply that `match` accepts.
// Only call this sequentially: one request in flight at a time.
function request(dev: HIDDevice, req: Uint8Array, match: (d: DataView) => boolean): Promise<DataView> {
  const reply = new Promise<DataView>((resolve, reject) => {
    const timer = setTimeout(() => { done(); reject(new Error("timeout")); }, 500);
    function onReport(e: HIDInputReportEvent) {
      const d = e.data;
      if (d.getUint8(0) === 0xff) { done(); reject(new Error("unsupported")); return; }
      if (!match(d)) return;
      done(); resolve(d);
    }
    function done() { clearTimeout(timer); dev.removeEventListener("inputreport", onReport); }
    dev.addEventListener("inputreport", onReport);
  });
  return dev.sendReport(0, req).then(() => reply);
}

// One user settings request. `index` is echoed back at byte 3 (except get_count).
function user(dev: HIDDevice, sub: number, index = 0, payload: number[] = []): Promise<DataView> {
  const req = new Uint8Array(32);
  req.set([ARGOS, USER, sub, index, ...payload]);
  return request(dev, req, d =>
    d.getUint8(0) === ARGOS && d.getUint8(1) === USER && d.getUint8(2) === sub &&
    (sub === GET_COUNT || d.getUint8(3) === index));
}

function readString(d: DataView, from: number): string {
  const bytes = new Uint8Array(d.buffer, d.byteOffset + from, d.byteLength - from);
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
}

type SettingType = "number" | "toggle" | "slider" | "enum";
const TYPES: SettingType[] = ["number", "toggle", "slider", "enum"];

interface Setting {
  index: number;
  name: string;
  type: SettingType;
  isSigned: boolean;
  min: number; max: number; def: number; step: number;
  options: string[]; // enum only
  value: number;
}

function readWord(d: DataView, at: number, isSigned: boolean): number {
  return isSigned ? d.getInt32(at, false) : d.getUint32(at, false);
}

// null when the board has no user settings.
async function readSettings(dev: HIDDevice): Promise<Setting[] | null> {
  let count: number;
  try {
    count = (await user(dev, GET_COUNT)).getUint8(3);
  } catch {
    return null; // "unsupported" (0xFF) or no reply
  }
  const settings: Setting[] = [];
  for (let i = 0; i < count; i++) {
    const info = await user(dev, GET_INFO, i);
    const isSigned = info.getUint8(5) === 1;
    const s: Setting = {
      index: i,
      name: readString(await user(dev, GET_NAME, i), 4),
      type: TYPES[info.getUint8(4)] ?? "number",
      isSigned,
      min: readWord(info, 6, isSigned),
      max: readWord(info, 10, isSigned),
      def: readWord(info, 14, isSigned),
      step: info.getUint32(18, false) || 1,
      options: [],
      value: readWord(await user(dev, GET_VALUE, i), 4, isSigned),
    };
    if (s.type === "enum") {
      for (let o = 0; o <= s.max; o++) {
        s.options.push(readString(await user(dev, GET_OPTION, i, [o]), 5));
      }
    }
    settings.push(s);
  }
  return settings;
}

// Returns the value the keyboard kept. Different from `value` means rejected or adjusted.
async function setValue(dev: HIDDevice, s: Setting, value: number): Promise<number> {
  const word = new DataView(new ArrayBuffer(4));
  if (s.isSigned) word.setInt32(0, value, false); else word.setUint32(0, value, false);
  const d = await user(dev, SET_VALUE, s.index, Array.from(new Uint8Array(word.buffer)));
  s.value = readWord(d, 4, s.isSigned);
  return s.value;
}
```

## Suggested UI (yours to decide)

- One "User settings" section, listing settings in index order. Hide it when get_count is
  `0` or the board doesn't support it.
- Apply each change straight away (debounce sliders, about 200 ms), then show the value
  from the reply.
- When the reply differs from what was sent, flash the control and show a short note such
  as "The keyboard kept 45".
- Show the default somewhere discreet, with a per-setting reset.
