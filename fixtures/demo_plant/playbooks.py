"""The demo's approved repair steps, each a sentence of the page it cites (ADR-156).

The shipped system drafts these from the manuals and an engineer approves them;
the draft takes a model, a vector store and half a minute a symptom, so a demo
that waited for it would open on a floor with no steps. These are what an
engineer would have approved: **the English is the manual's own words**, which a
test checks against the page, and the Thai is a reading of it with the same
figures, which `PlaybookStore.approve` checks.

Two symptoms are left without steps on purpose. The manuals prescribe nothing
for an open interlock (SYM-002) or a slow cycle (SYM-031), so their tickets say
so (principle 5), and they are on the engineer's gap list.
"""

from __future__ import annotations

from typing import NamedTuple

from pdm.contracts import (
    DocumentId,
    FieldKind,
    IsolationPoint,
    MachineModel,
    PlaybookStep,
    SkillId,
    StepCondition,
    StepField,
    StepKind,
    StepOutcome,
    SymptomCode,
)


class Procedure(NamedTuple):
    symptom_code: SymptomCode
    machine_model: MachineModel
    steps: tuple[PlaybookStep, ...]
    thai: tuple[str, ...]
    tools: tuple[str, ...]
    tools_thai: tuple[str, ...]
    skill: SkillId
    minutes: int


R2000 = MachineModel("R-2000iC")
M710 = MachineModel("M-710iC")
RUN_CHECK = StepField(kind=FieldKind.PASS_FAIL)


class _Manual:
    """Builds steps that cite one document."""

    def __init__(self, document: DocumentId, breaker: IsolationPoint, bus_minutes: int) -> None:
        self.document = document
        self.breaker = breaker
        self.bus_minutes = bus_minutes

    def step(self, page: int, text: str, **marks: object) -> PlaybookStep:
        return PlaybookStep.model_validate(
            {"text": text, "source_doc": self.document, "page": page, "confidence": 1.0, **marks}
        )

    def lockout(self, points: str) -> tuple[PlaybookStep, ...]:
        """Page 2 of either manual: stop, isolate, wait, verify."""
        return (
            self.step(2, "Press the emergency stop on the cell control panel."),
            self.step(
                2,
                f"Open breaker {self.breaker.point_id} at the cell distribution box and apply a "
                "personal lock and tag.",
                kind=StepKind.ISOLATION,
                hazards=("W012",),
                isolation_points=(self.breaker,),
            ),
            self.step(
                2,
                f"Wait {self.bus_minutes} minutes for the DC bus to discharge before removing any "
                "cover.",
                kind=StepKind.HAZARD,
                hazards=("W012",),
                wait_minutes=self.bus_minutes,
            ),
            self.step(
                2,
                f"Verify zero energy at {points} before proceeding.",
                kind=StepKind.VERIFY,
                hazards=("W012",),
                isolation_points=(self.breaker,),
            ),
        )

    def lockout_thai(self, points: str) -> tuple[str, ...]:
        cp = self.breaker.point_id
        return (
            "กดปุ่มหยุดฉุกเฉินที่แผงควบคุมเซลล์",
            f"ปิดเบรกเกอร์ {cp} ที่ตู้จ่ายไฟของเซลล์ (OFF) แล้วใส่กุญแจและป้ายชื่อของตัวเอง",
            f"รอ {self.bus_minutes} นาทีให้ไฟค้างใน DC bus คายหมดก่อนเปิดฝาครอบ",
            f"วัดที่ {points} ให้แน่ใจว่าไม่มีไฟก่อนทำต่อ",
        )

    def restore(self, page: int, text: str) -> PlaybookStep:
        return self.step(page, text, kind=StepKind.RESTORE, isolation_points=(self.breaker,))


def procedures(r2000: DocumentId, m710: DocumentId) -> tuple[Procedure, ...]:
    """Every approved procedure, citing the two manuals by the ids the library gave them."""
    big = _Manual(
        r2000,
        IsolationPoint(point_id="CP-3", label="เบรกเกอร์ CP-3 ที่ตู้จ่ายไฟของเซลล์", energy="electrical"),
        5,
    )
    small = _Manual(
        m710,
        IsolationPoint(point_id="CP-7", label="เบรกเกอร์ CP-7 ที่ตู้จ่ายไฟของเซลล์", energy="electrical"),
        3,
    )
    big_points, small_points = "test points TP-1 and TP-2", "test point TP-1"

    belt = Procedure(
        SymptomCode("SYM-014"),
        R2000,
        (
            *big.lockout(big_points),
            big.step(
                4, "Remove the belt guard. The guard is held by four M6 bolts torqued to 10 Nm."
            ),
            big.step(
                4,
                "Measure belt deflection at the midpoint of the longest span. Deflection must be "
                "4 to 6 mm under 20 N of applied force.",
                field=StepField(
                    kind=FieldKind.NUMBER, unit="mm", min=4, max=6, source_text="4 to 6 mm"
                ),
            ),
            big.step(
                4,
                "If deflection is outside that range, slacken the motor mount bolts and reset "
                "tension. Retighten the motor mount bolts to 42 Nm.",
                when=StepCondition(
                    step=6,
                    when=StepOutcome.OUT_OF_SPEC,
                    source_text="If deflection is outside that range",
                ),
            ),
            big.step(4, "Inspect the fan shroud for accumulated debris and clear it."),
            big.restore(4, "Refit the guard, remove locks"),
            big.step(
                4,
                "run the axis for 20 minutes. Confirm the housing temperature settles below 70 "
                "degrees Celsius.",
                field=RUN_CHECK,
            ),
        ),
        (
            *big.lockout_thai("จุดวัด TP-1 และ TP-2"),
            "คลายโบลต์ M6 สี่ตัว (ของเดิมขันไว้ 10 Nm) แล้วถอดฝาครอบสายพาน",
            "วัดระยะหย่อนของสายพานที่กึ่งกลางช่วงยาวสุด ต้องได้ 4 ถึง 6 mm เมื่อกดด้วยแรง 20 N",
            "ถ้าระยะหย่อนอยู่นอกช่วงนี้ คลายโบลต์ยึดมอเตอร์ ตั้งความตึงใหม่ แล้วขันกลับที่ 42 Nm",
            "ตรวจครอบพัดลม ถ้ามีเศษฝุ่นสะสมให้เอาออก",
            "ใส่ฝาครอบกลับ แล้วปลดกุญแจ",
            "เดินแกน 20 นาที แล้วดูว่าอุณหภูมิเสื้อมอเตอร์นิ่งต่ำกว่า 70 องศา",
        ),
        ("torque wrench 5-60 Nm", "belt tension gauge", "10 mm socket"),
        ("ประแจปอนด์ 5-60 Nm", "เกจวัดความตึงสายพาน", "ลูกบ็อกซ์ 10 mm"),
        SkillId("robot_mechanical"),
        45,
    )
    axis = Procedure(
        SymptomCode("SYM-021"),
        R2000,
        (
            *big.lockout(big_points),
            big.step(
                7,
                "With the brake released, check axis 1 for free movement by hand through its full "
                "travel.",
                field=RUN_CHECK,
            ),
            big.step(
                7,
                "Remove the gearbox inspection plug and check grease condition. Metallic content "
                "indicates gear wear and the gearbox must be scheduled for replacement rather "
                "than regreased.",
            ),
            big.step(7, "If grease is clean, regrease with 90 g of the specified compound."),
            big.step(7, "Refit the inspection plug and torque it to 12 Nm."),
            big.restore(4, "remove locks"),
            big.step(
                7,
                "Run the axis unloaded for 10 minutes and confirm current returns below 9 A.",
                field=RUN_CHECK,
            ),
        ),
        (
            *big.lockout_thai("จุดวัด TP-1 และ TP-2"),
            "ปลดเบรก แล้วใช้มือขยับแกน 1 ให้สุดระยะ ต้องลื่นตลอดช่วง",
            "ถอดปลั๊กช่องตรวจเกียร์ ดูสภาพจาระบี ถ้ามีเศษโลหะแปลว่าเฟืองสึก ต้องนัดเปลี่ยนชุดเกียร์ ห้ามแค่อัดจาระบี",
            "ถ้าจาระบีสะอาด อัดจาระบีตามชนิดที่กำหนด 90 g",
            "ใส่ปลั๊กช่องตรวจกลับ ขันที่ 12 Nm",
            "ถอดกุญแจและป้ายชื่อของตัวเองออก",
            "เดินแกนเปล่า 10 นาที แล้วดูว่ากระแสกลับมาต่ำกว่า 9 A",
        ),
        ("grease gun", "torque wrench 5-60 Nm", "inspection mirror"),
        ("กระบอกอัดจาระบี", "ประแจปอนด์ 5-60 Nm", "กระจกส่องตรวจ"),
        SkillId("robot_mechanical"),
        60,
    )
    fan = Procedure(
        SymptomCode("SYM-047"),
        M710,
        (
            *small.lockout(small_points),
            small.step(
                5,
                "Wait for the cabinet to cool. Surfaces inside remain hot for several minutes "
                "after the drive is disabled.",
                kind=StepKind.HAZARD,
                hazards=("W017",),
            ),
            small.step(5, "Disconnect the fan connector at terminal block X4."),
            small.step(
                5,
                "Remove the four fan mounting screws torqued to 3 Nm and withdraw the fan "
                "assembly.",
            ),
            small.step(
                5, "Fit the replacement, torque the mounting screws to 3 Nm, and reconnect X4."
            ),
            small.restore(5, "Restore power"),
            small.step(5, "confirm the fan reaches 1500 rpm within 30 seconds.", field=RUN_CHECK),
        ),
        (
            *small.lockout_thai("จุดวัด TP-1"),
            "รอให้ตู้เย็นลงก่อน ผิวด้านในยังร้อนอยู่หลายนาทีหลังตัดไดรฟ์",
            "ถอดขั้วต่อพัดลมที่เทอร์มินัลบล็อก X4",
            "คลายสกรูที่ยึดพัดลมทั้งสี่ตัว (ของเดิมขันไว้ 3 Nm) แล้วดึงชุดพัดลมออก",
            "ใส่พัดลมตัวใหม่ ขันสกรูยึดที่ 3 Nm แล้วต่อขั้ว X4 กลับ",
            "ปลดกุญแจแล้วจ่ายไฟกลับ",
            "ดูว่าพัดลมหมุนถึง 1500 rpm ภายใน 30 วินาที",
        ),
        ("3 mm hex driver", "torque screwdriver 1-5 Nm"),
        ("ไขควงหกเหลี่ยม 3 mm", "ไขควงปอนด์ 1-5 Nm"),
        SkillId("electrical"),
        25,
    )
    replace_belt = Procedure(
        SymptomCode("PM-toothed-belt"),
        R2000,
        (
            *big.lockout(big_points),
            big.step(
                4, "Remove the belt guard. The guard is held by four M6 bolts torqued to 10 Nm."
            ),
            big.step(5, "the belt is removed over the idler"),
            big.step(5, "The motor mount bolts are torqued to 42 Nm on reassembly."),
            big.step(5, "The idler bolt is torqued to 18 Nm"),
            big.restore(4, "Refit the guard, remove locks"),
        ),
        (
            *big.lockout_thai("จุดวัด TP-1 และ TP-2"),
            "คลายโบลต์ M6 สี่ตัว (ของเดิมขันไว้ 10 Nm) แล้วถอดฝาครอบสายพาน",
            "ถอดสายพานเก่าออกทางลูกรอก แล้วใส่เส้นใหม่",
            "ประกอบกลับ ขันโบลต์ยึดมอเตอร์ที่ 42 Nm",
            "ขันโบลต์ลูกรอกที่ 18 Nm ค่านี้ใช้กับลูกรอกเท่านั้น",
            "ใส่ฝาครอบกลับ แล้วปลดกุญแจ",
        ),
        ("torque wrench 5-60 Nm", "belt tension gauge", "10 mm socket"),
        ("ประแจปอนด์ 5-60 Nm", "เกจวัดความตึงสายพาน", "ลูกบ็อกซ์ 10 mm"),
        SkillId("robot_mechanical"),
        60,
    )
    return belt, axis, fan, replace_belt


def waiting_for_review(m710: DocumentId) -> Procedure:
    """A draft on the engineer's desk: the monthly filter clean, which has no steps yet.

    Filed the way the drafter files one: the page's words, no Thai, and nothing
    marked as isolating energy. Which steps do is the engineer's to say, never
    read from the text (ADR-135), and is what the review screen is for.
    """
    manual = _Manual(
        m710,
        IsolationPoint(point_id="CP-7", label="เบรกเกอร์ CP-7 ที่ตู้จ่ายไฟของเซลล์", energy="electrical"),
        3,
    )
    return Procedure(
        SymptomCode("PM-cabinet-filter"),
        M710,
        (
            *(manual.step(one.page, one.text) for one in manual.lockout("test point TP-1")),
            manual.step(6, "The cabinet intake filter is cleaned monthly."),
            manual.step(
                6,
                "filter condition cannot be inferred from the fan speed reading and must be "
                "inspected directly.",
            ),
        ),
        (),
        (),
        (),
        SkillId("electrical"),
        20,
    )
