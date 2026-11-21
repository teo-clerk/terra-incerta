# 08.03 — Orbits, Swaths and the Physics of Each Live Layer: An Ephemeris, Not an Animation

> **Track**: Project 08 · **Est. time**: 5 h · **Difficulty**: 3 · **Milestone**: `P8-M3`
>
> **Prerequisites**: [`02_species_distribution_modelling_from_orbit.md`](02_species_distribution_modelling_from_orbit.md);
> `00_FOUNDATIONS/01_orbits_and_mission_geometry.md` and `00_FOUNDATIONS/04_sar_physics_from_first_principles.md`,
> where Keplerian elements, sun-synchronous orbits and interferometric phase are **assumed** and
> not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Compute the orbital period, ground-track speed and swath area rate of Sentinel-2 and
>    Sentinel-1 from Kepler's third law.
> 2. Derive the revisit of one Sentinel-2 satellite from ground-track spacing and swath width.
> 3. Derive the element age limit beyond which a drawn footprint misleads, from a measured
>    error growth and a tolerance stated as a fraction of the swath.
> 4. Convert interferometric phase to line-of-sight displacement and line-of-sight to vertical,
>    and state when the conversion is invalid.
> 5. Classify every live layer as observation, retrieval or forecast, and state its latency.
>
> **Deliverable**: the satellite layer and its age gate of `P8-M3.2`–`P8-M3.3`, and the origin
> and date labels of `P8-M3.4`.

---

## 1. The claim, and why it is not enough

A globe with satellites moving across it is a common sight. Usually it is an animation: a
plausible orbit, drawn from elements of unknown age, with a swath centred on the ground track.
On this page it is an ephemeris — a statement about where a real satellite is now, and which
ground it is imaging — and an ephemeris can be wrong in ways that are measurable. This document
derives what to draw, and when to stop drawing it.

**Reference numbers** `(verify each against the mission handbook)`.

| Quantity                          | Symbol  | Value                                      |
| --------------------------------- | ------- | ------------------------------------------ |
| Earth gravitational parameter     | $\mu$   | 398 600.4418 km³ s⁻²                       |
| Earth equatorial radius           | $R$     | 6378.137 km                                |
| Sentinel-2 mean altitude          | $h_2$   | 786 km                                     |
| Sentinel-2 MSI swath              | $W_2$   | 290 km                                     |
| Sentinel-1 mean altitude          | $h_1$   | 693 km                                     |
| Sentinel-1 IW swath               | $W_1$   | 250 km                                     |
| Sentinel-1 radar wavelength       | $\lambda$ | 5.55 cm (C-band)                         |

## 2. The period from Kepler

For a circular orbit of radius $a = R + h$,

$$\boxed{\;T = 2\pi\sqrt{\frac{a^3}{\mu}}\;}.$$

**Sentinel-2.** $a = 6378.137 + 786 = 7164.1$ km, $a^3 = 3.677\times10^{11}$ km³,

$$T = 2\pi\sqrt{\frac{3.677\times10^{11}}{398\,600.4}}\ \mathrm{s} = 2\pi \times 960.4\ \mathrm{s}
= 6035\ \mathrm{s} = 100.6\ \mathrm{min}.$$

That is $86\,400/6035 = 14.32$ orbits per day, consistent with a repeat of 143 orbits in 10
days.

**Sentinel-1.** $a = 7071.1$ km, $a^3 = 3.536\times10^{11}$ km³, $T = 2\pi \times 941.8$ s
$= 5918$ s $= 98.6$ min, or $14.60$ orbits per day — consistent with 175 orbits in 12 days.

## 3. Ground speed, swath area rate and revisit

Orbital speed is $v = \sqrt{\mu/a}$; projected to the ground (ignoring Earth rotation),
$v_g = v\,R/a$. For Sentinel-2,

$$v = \sqrt{\frac{398\,600.4}{7164.1}} = 7.459\ \mathrm{km\,s^{-1}},
\qquad v_g = 7.459 \times \frac{6378.1}{7164.1} = 6.641\ \mathrm{km\,s^{-1}} .$$

The swath area rate is $W_2 v_g = 290 \times 6.641 = 1926$ km² s⁻¹. Italy's
$3.02\times10^{5}$ km² is $3.02\times10^{5}/1926 = 157$ s of swath.

**Sentinel-2 could image all of Italy in under three minutes of swath time.** It does not do so
daily because consecutive ground tracks are far apart. At the equator the spacing is
$2\pi R / 14.32 = 40\,075 / 14.32 = 2798$ km, and filling that gap with a 290 km swath takes
$2798 / 290 = 9.6$, so about **10 days** for one satellite — the revisit, derived.

## 4. SGP4 error and the element age limit

Public orbital elements are propagated with SGP4, whose error grows with the age of the
elements, predominantly **along track** `(verify; you measure it in P8-M3.2)`. Model the
position error as $e(t) \approx e_0 + \dot e\,t$ for element age $t$, with $e_0$ and $\dot e$
fitted to your comparison against a precise orbit product.

Choose a tolerance as a fraction $\varepsilon$ of the swath: the footprint may be misplaced by
at most $\varepsilon W$. The age limit is then

$$\boxed{\;t^{*} = \frac{\varepsilon W - e_0}{\dot e}\;}.$$

With $\varepsilon = 0.1$: $\varepsilon W_2 = 29$ km for Sentinel-2 and $\varepsilon W_1 = 25$ km
for Sentinel-1. An along-track error is equivalent to a timing error $\Delta t = e / v_g$: a
25 km along-track error is $25/6.64 = 3.8$ s.

**A footprint that is 30 km wrong is a satellite drawn four seconds early or late.** It looks
correct, and it tells a visitor that their town was imaged when it was not. Beyond $t^{*}$ the
UI stops drawing the footprint and says why (`R3`).

**The Sentinel-1 swath is not centred on the ground track.** The radar looks to one side, and
the IW swath spans incidence angles of roughly 29° to 46° `(verify)`, so the swath lies wholly
to one side of nadir. Its edges must be computed with spherical geometry from the look angles;
a flat-Earth $h\tan\theta$ estimate overstates the swath width substantially (Exercise 3).

## 5. Observation, retrieval, forecast

Every layer on the globe is one of three kinds of quantity, and the label says which.

| Layer                                | Kind          | Why                                                                                         |
| ------------------------------------ | ------------- | ------------------------------------------------------------------------------------------- |
| Sentinel-2 L2A view                  | Observation   | Measured radiance, corrected to surface reflectance by a model of the atmosphere             |
| Sentinel-5P tropospheric NO₂ column  | Retrieval     | Inferred from radiance through an air mass factor that depends on assumed profiles (Project 04) |
| EGMS velocity                        | Retrieval     | Inferred from InSAR phase time series relative to a reference                                |
| CAMS dust and smoke                  | Forecast      | A numerical model's prediction, assimilating observations, valid at a future time            |
| AlphaEarth embedding, your layers    | Model output  | A learned summary, and estimators fitted on it                                               |

> **Interview trap.** "The page shows where the Saharan dust is." It shows where a model
> predicts it will be at the valid time. Display the forecast issue time and the valid time,
> both, every time.

## 6. Ground motion: from phase to millimetres

Interferometric phase relates to a change in line-of-sight range $\Delta r$ by

$$\Delta\phi = \frac{4\pi}{\lambda}\,\Delta r
\qquad\Longrightarrow\qquad
\Delta r_{2\pi} = \frac{\lambda}{2} = \frac{5.55}{2}\ \mathrm{cm} = 2.78\ \mathrm{cm}$$

per fringe. A subsidence rate of 3 mm per year over six years is 18 mm, or $18/27.8 = 0.65$ of
a fringe — below one fringe, which is why time-series methods and not single interferograms
carry the EGMS product.

Line of sight is not vertical. For a purely vertical displacement $d_U$ at incidence $\theta$,
$d_{\mathrm{LOS}} = d_U\cos\theta$. At $\theta = 39°$: $10\ \mathrm{mm} \times 0.777 = 7.8$ mm.
**A line-of-sight velocity labelled as vertical understates subsidence and confuses horizontal
motion for vertical.** Only a product that combines ascending and descending geometries — the
EGMS Ortho level `[NC]` — may be labelled vertical; the Basic level is line of sight, relative
to a local reference, and must say so.

## 7. Latency, and what "live" may mean

Each layer has its own delay between acquisition and availability: hours for near-real-time
atmospheric and fire products, a year for EGMS updates and for annual embeddings `(verify each
in SOURCES.md)`. The page never writes "live" without the data date beside it. A layer whose
newest data is older than its declared refresh interval displays as stale.

---

## 8. Exercises

1. **Your fleet.** Compute $T$, orbits per day and $v_g$ for Sentinel-3 and Sentinel-5P from
   their handbook altitudes. Compare with the published repeat cycles.
2. **The age limit, measured.** From your `P8-M3.2` comparison, fit $e_0$ and $\dot e$ and compute
   $t^{*}$ for both Sentinel-1 and Sentinel-2. State which satellite's footprint is withdrawn
   first and why.
3. **The side-looking swath.** Using spherical geometry, compute the ground distance from nadir
   to the near and far edges of the IW swath for look angles you derive from the stated
   incidence angles. Compare the width with the flat-Earth estimate and with $W_1$.
4. **Two geometries.** Write the two-equation system that recovers vertical and east–west motion
   from ascending and descending line-of-sight velocities, and state the motion component it
   cannot recover.
5. **The interview question.** In under two minutes, out loud, without notes: _"Your page says
   the ground under this building is sinking 4 mm a year. What exactly was measured?"_ Your
   answer must contain line of sight, the reference point and the product level.

---

## 9. Where to look things up

- **Vallado et al. (2006), "Revisiting Spacetrack Report #3"** — look up the SGP4 reference
  implementation and test vectors, before `P8-M3.2` trusts any library.
- **CelesTrak documentation on general perturbations elements** — look up the element formats
  and their epochs, which set $t$ in §4.
- **Sentinel-1 and Sentinel-2 user handbooks** (ESA) — look up the altitudes, swaths and
  incidence ranges of the reference table, before you draw a footprint.
- **The Sentinel-1 precise orbit product description** (Copernicus) — look up its accuracy and
  latency, because it is the truth `P8-M3.2` compares against.
- **EGMS product user manual** — look up the Basic, Calibrated and Ortho definitions and the
  reference-point convention, before §6 labels anything.

---

**Next**: [`04_data_access_licences_and_attribution.md`](04_data_access_licences_and_attribution.md)
