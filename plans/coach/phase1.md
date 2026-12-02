What we need for now:

- new module
- hook from argos

Timers:
- on layer change
- on pointer mode change
- for now, log and record in local data, no eeprom

Records:
- key type (get row, column)
- macro trigger
- combo trigger
- for now, log and record in local data, no eeprom

Data storage, create required structures and reserve memory level space. No eeprom read/write yet
- per key total number of presses
- timers (layers, pointer modes)