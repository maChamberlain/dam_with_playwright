# Plan 008: tests for gaps in the front end

19. Add 15 tests found by a review of the front end, and fix what they show.
    - To fix: files picked during an upload are lost; a rename loses unsaved details; one failed
      refresh hides the list and the details; a renamed file can vanish to another page without a
      word; a lost connection while saving shows the browser's own error; closing the details loses
      the keyboard's place; a size just under 1 MB reads "1024 KB".
    - Already right, now tested: an upload finishes in the folder it was started in; a slow answer
      for an earlier folder is ignored; typing outlasts a refresh; an edited file leaves a search it
      no longer matches; special characters in names; a folder deleted elsewhere; paging through
      search results; the question before a large delete.

Left out: the browser's Back button and links to a folder, as the open folder is not in the address.

## Done when
UI and Playwright tests, build and lint pass.
