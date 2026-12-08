## Releases

Before cutting a release (`npm run release`), check `README.md` and the website, `site/index.html`
(https://redfellow.github.io/tiili/), against every user-facing change since the previous tag
(`git log --first-parent <last-tag>..origin/main`). Add what is missing and fix what is out of date in both, in a PR
to main, and cut the release only once it is merged, so the release and its pages describe the same app.

<!-- hv:begin -->
## Härvääjä

This repository is run by härvääjä, which plans, builds and reviews its work as cards on a board. Code freely; hv is
here if you want it:

- `hv board` shows the board.
- `hv capture` puts an idea, bug or chore on the board as a card.
- `hv fast-lane` sends work made outside the board to the base branch through härvääjä's checks.

Never edit a card's worktree under `harvaaja-worktrees/`: use Build again on the card, or answer its question.
<!-- hv:end -->
