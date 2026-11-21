r"""The inference memory ledger (doc 07 §8).

Under ``torch.inference_mode()`` with bf16 weights no gradients or optimizer state are held and activations
are not retained across layers, so the peak is approximately

.. math:: M_{peak} \approx M_{ctx} + 2P + B\,\max_\ell a_\ell .

Write it **before** the first extraction, then measure ``torch.cuda.max_memory_allocated()`` and record both.
The training ledger lives in ``ESA-PROJECTS/tools/vram/memory_estimator.py``; this is its inference case.
"""

from __future__ import annotations

from dataclasses import dataclass

MB = 1e6
GB = 1e9


@dataclass(frozen=True)
class InferenceLedger:
    context_bytes: float
    parameter_count: int
    batch: int
    max_activation_bytes_per_sample: float
    bytes_per_parameter: int = 2

    @property
    def weights_bytes(self) -> float:
        return self.bytes_per_parameter * self.parameter_count

    @property
    def activations_bytes(self) -> float:
        return self.batch * self.max_activation_bytes_per_sample

    @property
    def peak_bytes(self) -> float:
        return self.context_bytes + self.weights_bytes + self.activations_bytes

    def agrees_with(self, measured_bytes: float, tolerance: float = 0.15) -> bool:
        """The acceptance test of P8-M4: predicted and measured peak within ``tolerance``."""
        return abs(self.peak_bytes - measured_bytes) <= tolerance * measured_bytes


def vit_mlp_activation_bytes(tokens: int, width: int, mlp_ratio: int = 4, bytes_per_element: int = 2) -> float:
    """The widest per-sample tensor of a ViT block: the MLP hidden state, ``tokens × ratio·width``."""
    return tokens * mlp_ratio * width * bytes_per_element
