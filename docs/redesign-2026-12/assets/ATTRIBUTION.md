# Photographs and their licences

These photographs are real equipment photographed elsewhere. They stand in for
the plant's machines in the demo, which has no photographs of its own (plant
material is under NDA). The app must show them with the word "ภาพตัวอย่าง" and
the credit below. They are licensed separately from the rest of this
repository: the licence named here applies to each file, and a share-alike
licence applies to modified versions of that file (crops included).

| File | What it shows | Author | Licence | Source |
|---|---|---|---|---|
| `photos/fanuc-welding-robot.jpg` | FANUC arc-welding robot | Phasmatisnox | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:FANUC_welding_robot_reaching.jpg) |
| `photos/fanuc-handling-robot.jpg` | FANUC handling robot with controller | Mixabest | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:FANUC_INTELLIGENT_ROBOT_017.jpg) |
| `photos/control-cabinet.jpg` | Control cabinet with PLC and door fans | Elmschrat | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:BMA_Automation_Allen_Bradley_PLC_4.JPG) |

The mockups additionally use a belt conveyor photo
(`../mockups/img/conveyor-sq.jpg`) by RICHI Manufacture,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0),
[source](https://commons.wikimedia.org/wiki/File:Horizontal_Belt_Conveyor.jpg).
The plant config has no conveyor, so the app should not need it.

Suggested use in the demo (by model, overridable per machine):
`R-2000iC` → welding robot; `M-710iC` → handling robot; controller cabinets in
playbooks about cabinet fans → control cabinet.

Fonts in `../mockups/fonts/` are IBM Plex, SIL Open Font License 1.1
(`LICENSE-OFL.txt`). The app itself loads IBM Plex through `next/font`.
