# Plan 012: the page rescales with the window

27. Use the whole window at every size, without a reload.
    - Above 1280 px wide, text, spacing, buttons and pictures grow with the window, up to one and a half
      times. Below it they keep their size, as smaller text would be hard to read.
    - It stops growing at 2880 px, and is in the middle of a wider window (user's request: a maximum).
    - Up to there the page fills the width. The columns for folders and details grow and shrink with it.
    - Fewer columns on a narrower window, as before. Nothing scrolls sideways.
    - Someone's own text size in the browser, and its zoom, still work.

CSS only.

## Done when
Playwright tests pass from 320 to 3840 px wide, and screenshots are checked by eye.
