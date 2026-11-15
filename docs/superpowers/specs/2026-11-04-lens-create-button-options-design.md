# Lens Create Button Options

## Goal

Create a standalone visual comparison page for the Lens creation entry points.
The page is a design review surface only; it does not change extension behavior.

## Direction

Use the LinusBio adaptation already established in the extension: near-white
paper surfaces, black text, blue hairline rules, restrained coral accents, low
radius values, and quiet geometric Lens marks. The page compares two workflows:

- A text-selection entry that sits beside a selected passage.
- A persistent page-edge entry that stays quiet until hovered, focused, or opened.

Each workflow has three candidates:

- Paper Tag: a compact bordered paper control.
- Ink Bracket / Edge Tab: the quietest, most reduced variants.
- Selection Capsule / Paper Bloom: the most explicit or expressive variants.

## Interaction Contract

Every candidate must expose visible hover and keyboard focus states. Persistent
entries also expose an expanded state through a click interaction. Reduced-motion
users receive the same states without transitions or bloom movement.

## Boundaries

The specimen uses plain HTML, CSS, and small inline JavaScript. It does not
import extension runtime code, alter the current CreateButton or Orb components,
or introduce new product semantics.

## Recommendation

Use Selection Capsule for the selected-text entry. Its compact blue capsule is
the clearest invitation at the moment of intent, while removing the geometric
mark keeps the control focused on the action. The selected copy is “Add a
Lens”, which is direct, consistent with the product vocabulary, and readable
on small screens. Keep Quiet Orb / Edge Tab as the leading persistent-entry
directions for a later decision.
