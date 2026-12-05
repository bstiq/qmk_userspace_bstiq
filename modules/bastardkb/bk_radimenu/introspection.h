#pragma once

/*
    Previously we defined the keycodes in keyboard space.
    We switched to module space, which means the keycodes defined start at a different range.
    For legacy reasons, we manually define the keycodes here, so that we may stay backward compatible.
*/

#define RADIAL1 0x7E21