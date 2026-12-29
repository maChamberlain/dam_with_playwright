# Plan 010: give disk space back

Status: agreed.

## Why
Nothing in the store is ever removed from disk. What is left behind:
- old files of the attachment index, 150 to 200 KB for each save of an attachment
- the old bytes of files whose contents were replaced
- the bytes of files that were deleted for good

## What was tried
A throwaway store with 200 files of 50 KB, each with an attachment and replaced once: 44 MB, of
which about 10 MB was in use.

| When | Result |
|---|---|
| While the app runs | Nothing was given back. Oak keeps two older generations, and would not compact again straight away |
| At startup, before requests | 44 MB became 12 MB, in about 2 seconds. Every file, attachment and search still worked |

Both steps are needed, in this order: compact the node store, which forgets old revisions, then
remove binaries that nothing refers to. The second alone removed nothing. Part of the space is only
given back when the store is opened again.

## Slice
23. Clean up at startup, before the first request.
    - At most once a day, so that restarts during development stay quick. The time of the last one
      is kept beside the store.
    - Binaries are removed whatever their age. Oak's usual wait of 24 hours protects uploads in
      progress, and at startup there are none. The store's lock keeps a second server out.
    - If compacting fails, no binaries are removed. The app logs why and starts anyway.
    - The log says how much space was given back and how long it took.
    - `dam.cleanup.enabled=false` turns it off. Stores in memory are never cleaned.
    - No new dependency, and nothing new on the page or in the API.

## Tests, written first (Java, as none of this can be seen through the API)
- Space is given back after attachments are saved often, contents replaced and the trash emptied.
- Files, details, attachments, thumbnails and search are the same after a clean-up and a restart.
- What is in the trash is kept, and can be restored with its bytes.
- It does not run twice in a day, nor when it is turned off.
- When compacting fails, nothing is removed and the app starts.

## Before the first run on the real store
Copy backend/data with the server stopped, and run the clean-up on the copy first. What is removed
cannot be brought back.

## Left out
Cleaning while the app runs (a server that is never restarted would keep growing), a button for it,
emptying the trash by age, and writing the index less often.

## Not known
How long it takes on a store of many gigabytes. Measure before using it on one, as the app cannot
be used until it is done.

## Done when
Backend and Playwright tests pass, and a copy of the real store was cleaned and checked.
