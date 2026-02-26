# Emberfall Gate (CRPG Prototype)

A lightweight browser CRPG prototype inspired by D&D 5e / BG3 flow, with:

- Pixel-art isometric 3/4 rendering with centered camera tracking
- Click-to-move exploration
- D20 dialogue skill checks (Persuasion, Deception, Intimidation, Insight)
- Branching conversations that change world state and combat setup
- Tactical turn-based combat (initiative, movement points, attack rolls, HP/AC)
- Tutorial-style starting area with objectives, NPCs, and consequence-driven outcomes

## Run

1. Open `/Users/busterfranken/Documents/New project/index.html` in a browser.
2. No build step required.

## Controls

- Click ground: move
- Click NPC: auto-approach and talk
- During combat:
  - `Attack` then click adjacent enemy
  - Click reachable blue tiles to move
  - `Drink Potion` consumes your action
  - `End Turn` passes initiative

## Consequence Hooks

- **Captain Mira** dialogue determines gate access and whether she helps in the final ambush.
- **Elder Rowan / Nyx** dialogue determines whether Nyx becomes an ally, remains captured, and whether raiders gain strength.
