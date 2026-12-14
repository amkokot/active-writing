# Experiments tasks

Read only relevant command sections in linked references, not every linked guide. Module instructions do not enlarge the user's permission.

For a newly authorized run expected to take about 30 seconds or longer, use the
installed [experiment monitor](../EXPERIMENT_MONITOR.md) when available. Wrap
the normal command once; console capture is enough. Do not restart existing jobs
for telemetry or open Aw to poll routine progress. The human's Experiments tab
combines registered projects, so report to the actual owning project rather than
copying status into a central notebook. Monitoring grants no compute permission.

Run trusted code only within the human's compute permission. Fresh Python cells
are the default; `run --offline --allow-python` records outputs and provenance.
Use deliberate 30/120/300-second budgets. Shared kernels require explicit setup
and replay order. Do not restart another owner's service, job or session.

Reuse saved evidence, record seeds and uncertainty, and distinguish simulations
from proofs. Keep a short current-state cell linked to full derivations. For a
careful notebook review, consider [linked research visuals](../RESEARCH_VISUALS.md):
exact rows, scatter/distributions, matrix grids, parameter frames, 2D/3D geometry
and saved animations. During scratch work use the smallest useful display.
Notebook/version moves use guarded transfer tools, never JSON replacement.

For a useful bounded local helper, read ../DESKTOP_ASSISTANCE.md. Use deterministic tools first; helper output is a proposal, never proof or authority. Hardware/model/cloud budgets must be configured and authorized separately.
