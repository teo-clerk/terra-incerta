"""eoatlas: an interactive Earth observatory whose own-model layers say how far to trust them.

Package map (docs/08 §3):

- :mod:`eoatlas.embeddings` — null similarity, aggregation, homogeneity, quantisation (doc 01).
- :mod:`eoatlas.abstention` — the missing-versus-wrong threshold (doc 00 §6).
- :mod:`eoatlas.orbits` — Kepler geometry, swaths, the element age gate, InSAR conversions (doc 03).
- :mod:`eoatlas.store` — equal-area grid, pyramid, correlogram, frozen split (doc 05).
- :mod:`eoatlas.search` — exact index, calibrated scores, text bridge (doc 07 §2-4).
- :mod:`eoatlas.habitat` — background sampling and the logistic head (doc 02, doc 07 §5).
- :mod:`eoatlas.change` — the null-calibrated change score (doc 07 §6).
- :mod:`eoatlas.evaluation` — metrics, block bootstrap, the Arena runner (doc 06, doc 09).
- :mod:`eoatlas.synth` — a planted-truth world on which every estimator is checked first.
- :mod:`eoatlas.registry` — the layer registry (doc 08 §4).
- :mod:`eoatlas.api` — the public API (doc 08 §5, §8).
"""

__version__ = "0.1.0"
