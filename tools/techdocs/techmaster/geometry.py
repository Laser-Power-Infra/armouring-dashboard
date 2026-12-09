"""Cross-section geometry: core lay-up positions and stranding layers (schematic, to scale from GTP diameters)."""
from __future__ import annotations

import math


def layer_counts(n_total: int, r_core: float, d: float, first: int | None = None) -> list[int]:
    """Concentric layers of wires of dia d around a centre of radius r_core (0 = start with one centre wire)."""
    counts = []
    left = n_total
    if r_core <= 0:
        counts.append(1)
        left -= 1
        r_in = d / 2
    else:
        r_in = r_core
    while left > 0:
        rc = r_in + d / 2
        n = int(math.floor(math.pi / math.asin(min(1.0, (d / 2) / rc)) + 1e-6))
        n = max(1, min(n, left))
        if first and not counts:
            n = min(first, left)
        counts.append(n)
        left -= n
        r_in += d
    return counts


def ring_positions(n: int, rc: float, phase: float = 0.0) -> list[tuple[float, float]]:
    if n == 1 and rc == 0:
        return [(0.0, 0.0)]
    return [(rc * math.cos(phase + 2 * math.pi * k / n), rc * math.sin(phase + 2 * math.pi * k / n)) for k in range(n)]


def strand_layout(layers: list[tuple[int, float]]) -> list[tuple[float, float, float, int]]:
    """layers: [(count, wire dia)] from the centre outwards -> [(x, y, r, layer_index)]."""
    out = []
    r_in = 0.0
    for li, (n, d) in enumerate(layers):
        if li == 0 and n == 1:
            out.append((0.0, 0.0, d / 2, 0))
            r_in = d / 2
            continue
        rc = r_in + d / 2
        ph = 0.0 if li % 2 else math.pi / max(n, 1)
        for x, y in ring_positions(n, rc, ph):
            out.append((x, y, d / 2, li))
        r_in += d
    return out


def core_layout(n_cores: int, core_d: float, reduced_d: float | None = None) -> tuple[list[tuple[float, float, float]], float]:
    """Positions of laid-up cores: returns ([(x, y, core_radius)], laid-up diameter).

    Multi-core control cables use the usual 1-6-12 / 0-5-11 / 3-9-15 patterns produced by layer_counts.
    A 3.5-core cable is drawn as 3 main cores + 1 reduced core on the same pitch circle (schematic).
    """
    if n_cores <= 1:
        return [(0.0, 0.0, core_d / 2)], core_d
    if reduced_d and n_cores == 4:
        rc = core_d / 2 / math.sin(math.pi / 4)
        pts = [(x, y, core_d / 2) for x, y in ring_positions(4, rc, math.pi / 4)]
        x, y, _ = pts[3]
        k = (rc - core_d / 2 + reduced_d / 2) / rc
        pts[3] = (x * k, y * k, reduced_d / 2)
        return pts, 2 * rc + core_d
    if n_cores <= 5:
        rc = core_d / 2 / math.sin(math.pi / n_cores) if n_cores > 1 else 0
        if n_cores == 2:
            rc = core_d / 2
        pts = [(x, y, core_d / 2) for x, y in ring_positions(n_cores, rc, math.pi / 2)]
        return pts, 2 * rc + core_d
    # larger counts: centre group then rings
    best = None
    for centre in (1, 2, 3, 4, 5):
        if centre > n_cores:
            break
        pts = []
        if centre == 1:
            pts.append((0.0, 0.0, core_d / 2))
            r_in = core_d / 2
        else:
            rc0 = core_d / 2 / math.sin(math.pi / centre) if centre > 2 else core_d / 2
            pts += [(x, y, core_d / 2) for x, y in ring_positions(centre, rc0)]
            r_in = rc0 + core_d / 2
        left = n_cores - centre
        while left > 0:
            rc = r_in + core_d / 2
            n = int(math.floor(math.pi / math.asin((core_d / 2) / rc) + 1e-6))
            n = min(n, left)
            pts += [(x, y, core_d / 2) for x, y in ring_positions(n, rc, 0.3)]
            left -= n
            r_in += core_d
        dia = 2 * r_in
        if best is None or dia < best[1] - 1e-6:
            best = (pts, dia)
    return best
