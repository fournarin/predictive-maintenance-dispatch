# Forecasts on healthy machines after a start

Written by `scripts/measure_false_forecasts.py`
([ADR-155](../adr/0155-a-forecast-needs-ninety-minutes-of-readings.md)). Each cell is the
share of 40 starts in which a channel that never drifts was forecast to
cross its threshold within the first 2 hours. Synthetic
noise, as the demo scenario sets it; a plant's sensors may be better or worse.

| Channel | 0 min | 15 min | 30 min | 45 min | 60 min | 90 min |
|---|---:|---:|---:|---:|---:|---:|
| `motor_temp_c` | 25% | 12% | 0% | 0% | 0% | 0% |
| `servo_current_a` | 28% | 22% | 5% | 0% | 0% | 0% |
| `fan_rpm` | 45% | 25% | 5% | 0% | 0% | 0% |
| `cycle_time_s` | 62% | 55% | 45% | 38% | 25% | 10% |
