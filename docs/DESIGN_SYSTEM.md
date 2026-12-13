# PromptDiet Design System

## Color Tokens

Defined as semantic CSS variables in [tokens.css](../frontend/src/styles/tokens.css) and mapped in [tailwind.config.js](../frontend/tailwind.config.js).

### Dark Mode (`html.dark`)
| Token | CSS Variable | Hex |
|---|---|---|
| Background | `--bg-primary` | `#101210` |
| Secondary background | `--bg-secondary` | `#151815` |
| Surface | `--surface` | `#1C201A` |
| Elevated surface | `--surface-elevated` | `#242923` |
| Primary accent | `--accent` | `#C6F36B` |
| Accent hover | `--accent-hover` | `#D7FF8B` |
| Primary text | `--text-primary` | `#F1F4ED` |
| Secondary text | `--text-secondary` | `#A3ADA0` |
| Muted text | `--text-muted` | `#969D92` |
| Border | `--border` | `#30382D` |
| Success | `--success` | `#83C995` |
| Warning | `--warning` | `#EBCB82` |
| Error | `--error` | `#E9A48D` |
| Info | `--info` | `#9CB7D8` |

### Light Mode (`:root`, `html.light`)
| Token | CSS Variable | Hex |
|---|---|---|
| Background | `--bg-primary` | `#F5F6F2` |
| Secondary surface | `--bg-secondary` | `#EDF0E9` |
| Surface | `--surface` | `#FFFFFF` |
| Primary text | `--text-primary` | `#1B2118` |
| Secondary text | `--text-secondary` | `#596255` |
| Muted text | `--text-muted` | `#5E695B` |
| Primary accent | `--accent` | `#416B21` |
| Border | `--border` | `#DCE2D7` |
| Success | `--success` | `#327445` |
| Warning | `--warning` | `#946A13` |
| Error | `--error` | `#B84737` |
| Info | `--info` | `#365F8C` |

## Typography
- **Display / Headings:** `Geist`
- **Interface / Body:** `Inter`
- **Code / Prompts / Logs / Metrics:** `JetBrains Mono` with `.tabular-nums` (`font-variant-numeric: tabular-nums`)

## Spacing & Radii
- Base grid: `4px` (`4, 8, 12, 16, 24, 32, 40, 48, 64, 96`)
- Radii: `control: 6px`, `btn: 8px`, `panel: 10px`, `card: 12px`, `modal: 16px`
- Surface treatments: `.pd-glass` for sticky nav/dialogs, `.pd-liquid-control` for segmented controls & theme switcher, `.pd-inset` for recessed editor wells.
