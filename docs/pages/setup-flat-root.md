---
id: setup-flat-root
title: Setup proposes areas for a flat root
status: planned
summary: When most code sits in the root (19 modules in stickfigure-lab), setup should propose import clusters as areas, not one `root`.
area: survey
links: [areas, cold-start]
---
stickfigure-lab keeps its engine as 19 root `.py` files; setup made one `root` area, so every boundary fact read "uses only
root" and the overview said nothing about the engine's layers. Areas already take a list of files; written by hand
(rig, fight, film) the import graph showed a clean layering at once (rig uses nothing; film uses only rig).
Proposal: above ~8 root code files, cluster them by imports (rig2, physics, poses, stickanim, moves import none of the rest)
and print the clusters as a suggested `areas` block, with names left to the agent.
