# Live-state rebuild: dated clarification CL10 (15 Dec 2026, relay #28)

The round designer (Anthropic) found from its own $0 check of the instrument at 0925368 that CL9's word 'seals' left one
state unsettled (an event whose content changes between the two reads with its id, kind, time and revision unchanged).
The curator (xz, 15 Dec 2026, DL-0127) chose option (b) of three. It applies to the registered text at
daf278aaee3080b1438412525816c4ca01eb8a08 with CL1-CL9. No value is set here.

CL10 (live-state rebuild). In CL9, 'seals' are validated as follows: each event's seal is checked when the events view is read for the derivation (CL4), and the snapshot packet is checked for the same event ids, kinds, times and revisions and the problem's revision and seal; in addition, after the derived file is sealed and inside the snapshot minute, the instrument reads the events view again and requires the same event ids with the same seals, otherwise INCONCLUSIVE u
