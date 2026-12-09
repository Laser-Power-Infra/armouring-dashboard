"""Value records with their source - every number in every output carries one."""
from __future__ import annotations

from dataclasses import dataclass, field

# Source levels (costing rule 10-Nov-26). Lower = preferred.
LEVELS = {
    "L1": "this docket's own spec",
    "L2": "spec of another docket of the same utility",
    "L3": "approved GTP",
    "L4": "GTP sent to the same utility",
    "L5": "IS standard (clause / table, practical production tolerance)",
    "BOM": "production BOM (MASTER BOM ACTUAL - non-chain BOM within +-1 % / IS BOM)",
    "COST": "costing logic (CLAUDE COSTINGS / Touhid costing)",
    "CALC": "calculated from the values above (method stated)",
    "ITEM": "ERP item name / item master",
    "STD": "LPI standard wording (our GTP format)",
    "TBC": "TO CONFIRM",
}
LEVEL_ORDER = ["ITEM", "L1", "L2", "L3", "L4", "BOM", "COST", "L5", "CALC", "STD", "TBC"]
TBC = "TO CONFIRM"


@dataclass
class V:
    key: str
    value: str
    level: str
    source: str
    num: float | None = None
    unit: str = ""
    note: str = ""

    @property
    def tbc(self) -> bool:
        return self.level == "TBC"


@dataclass
class ValueSet:
    vals: dict[str, V] = field(default_factory=dict)
    alts: dict[str, list[V]] = field(default_factory=dict)

    def offer(self, v: V) -> None:
        """Keep the best-level candidate as the value; keep all others as alternatives (for the comparative)."""
        if v.value is None or str(v.value).strip() == "":
            return
        cur = self.vals.get(v.key)
        self.alts.setdefault(v.key, []).append(v)
        if cur is None or LEVEL_ORDER.index(v.level) < LEVEL_ORDER.index(cur.level):
            self.vals[v.key] = v

    def force(self, v: V) -> None:
        self.alts.setdefault(v.key, []).append(v)
        self.vals[v.key] = v

    def get(self, key: str) -> V | None:
        return self.vals.get(key)

    def n(self, key: str) -> float | None:
        v = self.vals.get(key)
        return v.num if v else None

    def tbc(self, key: str, reason: str, unit: str = "") -> V:
        v = self.vals.get(key)
        if v is None:
            v = V(key, TBC, "TBC", reason, None, unit)
            self.vals[key] = v
        return v
