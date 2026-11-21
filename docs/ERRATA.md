# Errata to docs 00–10

Every entry was found by a test in `tests/` that asserts the document's worked number against the code.
The document text is left as written; the correction lives here and in the test's docstring.

| ID | Where | The document says | Correct | Found by |
| -- | ----- | ----------------- | ------- | -------- |
| E1 | doc 03 §3 | "filling that gap with a 290 km swath takes 2798 / 290 = 9.6" | 9.65 (rounds to 9.7); the conclusion "about 10 days" stands | `tests/test_doc_numbers.py::test_sentinel2_revisit_is_derived_not_quoted` |
| E2 | doc 01 §4 | "A top-1 similarity of 0.73 is what pure noise produces in an index this size" | σ₀√(2 ln N) is only the leading term of the Gaussian extreme-value law, and a cosine in 64 dimensions has lighter-than-Gaussian tails, since (1+cos)/2 ~ Beta(31.5, 31.5). The exact median of the isotropic null maximum for N = 3.02×10⁷ is **0.62**. A Monte Carlo at N = 5×10⁴ gives 0.495 against the law's 0.58. The conclusion stands (a raw cosine is not information, and the anisotropic real null is higher still), and `eoatlas.embeddings.null_max_quantile` gives the exact number | `tests/test_estimators.py::test_noise_top1_matches_the_exact_null_maximum` |
| E3 | doc 10 B3 | (no answer given) | 0.694 by the leading-term law, as asked; 0.587 exact (E2) | `tests/test_doc_numbers.py::test_expected_null_max_b3` |
