# DESIGN.md — KOKACB-Work 视觉设计规范

## 视觉定位

全站统一沿用原知识图谱工作台的现代设计工具审美：克制、高信息密度、深色工作台默认，并支持明亮、海洋、森林多主题跨页面同步（共享 `localStorage` 键 `vibe_theme` 与 `html[data-theme]`）。

## 核心 Token（见 `site/shared/tokens.css`）

| Token | 深色（默认） | 明亮 | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#0A0B0D` | `#F6F7F9` | 页面底色 |
| `--panel` | `#111317` | `#FFFFFF` | 主面板与卡片底 |
| `--panel-2` | `#161A21` | `#F1F3F6` | 次级面板与工具分段底 |
| `--panel-3` | `#1C2029` | `#E8EBEF` | 悬停与突出区块 |
| `--line` | `rgba(255,255,255,.08)` | `rgba(15,23,42,.09)` | 细分割线 |
| `--text` | `#E8E9EB` | `#1A2233` | 主文本 |
| `--text-2` | `#9BA1AB` | `#4A5568` | 次级文本 |
| `--accent` | `#5EE6C7` | `#0FA892` | 主题强调色（青绿） |
| `--warn` | `#F0B45A` | `#B4690E` | 警告与异常态 |
| `--danger` | `#FF5C5C` | `#D64545` | 危险操作 |

## 品牌与图标

- 主图标为 `site/favicon.svg`（源素材 `1035cb.svg`），在顶栏以纸色圆角底托起，确保在深色与浅色主题下均具备高辨识度。
- 配套提供 512px `favicon.png`、180px `apple-touch-icon.png` 与 1200×630 `og-image.png`。
- 全站图标统一采用内联线性 SVG，不使用 emoji 充当界面图标。
