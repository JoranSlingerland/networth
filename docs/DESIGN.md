# Design

Networth is Delft porcelain: cobalt ink on a cool white glaze. The tokens live in `apps/web/src/index.css`; this file says how to use them.

## Colour

| Token          | Light     | Dark      | Use                                                                         |
| -------------- | --------- | --------- | --------------------------------------------------------------------------- |
| `background`   | `#f6f8fc` | `#0e1430` | Page                                                                        |
| `foreground`   | `#142057` | `#e6eaf8` | Text: cobalt-black, never grey-black                                        |
| `primary`      | `#2f55d4` | `#6f8df0` | Actions, the net worth line                                                 |
| `now`          | `#c2510a` | `#ff8a3d` | Only the current month and the action to enter it. Nothing else uses orange |
| `gain`, `loss` | green/red |           | Direction of a change, always with an arrow and a sign                      |

Chart series follow the account type, never the rank: savings cobalt, investments aqua, property ochre, car magenta. The set passes the dataviz palette validator in both modes (adjacent CVD and normal-vision separation). Ochre is below 3:1 on the light surface, so every chart has a table view.

## Type

Instrument Sans (variable, with a width axis), self-hosted. Large money figures use the `figure` utility: condensed to 78%, tabular, tight. Headings use `condensed` (85%). All numbers are tabular.

UI copy is English; money and percentages use Dutch notation (`€ 1.234`, `4,8%`) with a real minus sign (`−€ 830`).

## Layout

- The overview opens with one thing: the net worth line across the full width, the current figure set large at its end, an orange dot on the latest month. It is the only motion on the page.
- Sections are separated by space and a heading, not by cards. Borders are used for rows in lists and tables.
- Desktop: a left rail. Mobile: a bottom tab bar with the five main pages; settings sit in the top bar.

## Charts

Thin marks (2px lines, bars at most 24px, rounded at the data end only), hairline grid, a legend for two or more series, a tooltip on hover, and a table view behind the icon in each chart's corner. Reference lines are dashed and in the muted text colour. No dual axes.

## Copy

Sentence case. Buttons say what happens ("Save December", "Create invite link"). Errors say what to type ("Use an amount like 1.234,56"). No all-caps labels, no arrows appended to links.
