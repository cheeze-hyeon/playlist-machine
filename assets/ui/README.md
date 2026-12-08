# UI pictures

Hand-drawn pastel pictures for the screens, in the style of the designer's storyboard. They were made on 2026-12-08 with OpenAI's gpt-image-2.5-flare (medium quality), each with the matching storyboard screen as the style reference, then trimmed and split here. The whole set cost under $0.20. Text that changes (button labels, song names) is drawn by the code, so the pictures have none, except the machine's sign.

| File | What it is | Used on |
| --- | --- | --- |
| `vending_machine.webp` | the machine, with nine empty album slots and an empty dispense opening | #1, #2, #3, #6-A |
| `vending_machine.json` | where the nine slots (`slots`, x, y, w, h) and the dispense opening (`dispense`) are on that picture, in its pixels | covers in the window, the album drop |
| `pill.webp` | a blank cream pill; the code tints it and stretches its middle for every button and genre tag | all |
| `panel_pink.webp` | the pink input panel | #2 |
| `card_cream.webp` | the ticket-shaped song card | #5, #7 |
| `ribbon.webp` | the ribbon over the card (오늘의 추천곡) | #7 |
| `speech_bubble.webp` | the speech bubble | #1, #6 |
| `cloud_1.webp`, `cloud_2.webp` | clouds | #1, #6-A |
| `icon_*.png` | play, pause, prev, next, shuffle, repeat, close, heart, search, plus, minus, home | cards, map |
| `cover_1-4.jpg` | painted covers for songs whose real cover is not found | everywhere a cover is shown |
| `paper.jpg` | cream paper texture | spare |

To change one, generate a new picture in the same style (give the old one or a storyboard screen as the reference), keep the background transparent, and save it under the same name. If the machine changes, measure its slots again in `vending_machine.json`.
