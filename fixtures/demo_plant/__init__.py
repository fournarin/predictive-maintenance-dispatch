"""The demo plant: who works there, what its manuals prescribe, and its days (ADR-156).

Everything here is invented and none of it is measured. `docs/results/` is made
from `config/plant.yaml`, `pdm.sim` and `SyntheticSource`; nothing in this
package is read by any of them, and a test holds that.

It lives beside the corpus and outside `src/` for the reason the corpus does:
it is a demo seed, not part of the shipped system (ADR-033).
"""
