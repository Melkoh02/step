# Step

A to-do list that can grow into a project, at [step.melkoh.dev](https://step.melkoh.dev). The sibling of [Snip](https://github.com/Melkoh02/video-editor), [Snap](https://github.com/Melkoh02/snap) and [Swap](https://github.com/Melkoh02/swap), with the same look.

It starts as one empty list. Everything else shows up when you use it.

## What it does

- Reads what you type: `Pay rent tomorrow !! #home` sets the date, priority and tag. Paste several lines to add them all
- Shows a list as a list, board, table or calendar
- Splits a task into steps, and turns it into a goal with tasks of its own when it gets bigger
- Lists with their own colour and columns, plus Today and All tasks across all of them
- Notes, where any line can become a task
- Every tile fills up as the work gets done, the same in each view
- Undo for everything
- On a phone: swipe right to finish, left to change the date, hold a tile for its status, hold a task to move it
- Works without a connection, and installs as an app

| Key | |
| --- | --- |
| `N` | Add a task |
| `/` or `Ctrl K` | Search |
| `1` to `4` | List, board, table, calendar |
| `Ctrl Z` | Undo |
| `Esc` | Close |

## Where tasks are kept

On your device. You can save them to a file and open that anywhere.

With an account they also sync between devices. The later edit wins. A note written on two devices at once is kept as two notes. Signing out takes the tasks off the device; deleting the account leaves them there.

## Development

```sh
npm install
npm run dev
```

`npm run lint`, `npm test` and `npm run build` are the checks to pass before a commit. `npm run test:firebase` tests the database rules and needs Java 25.

For accounts, run `npm run emulators` and start the app with `VITE_EMULATOR=1`. Without that, the app uses the real project, `melkoh-step`.

| Folder | What is in it |
| --- | --- |
| `src/data.ts`, `read.ts`, `days.ts` | What a task is, and reading one from text |
| `src/store.ts`, `actions.ts` | What is on screen, and everything that changes it |
| `src/keep.ts` | Keeps the screen, the device and other tabs the same |
| `src/sync` | Storage on the device, syncing and the account |
| `src/ui` | The interface |
| `src/app-menu` | The menu with all the apps, behind the logo. A copy: the original is in [melkoh.dev](https://github.com/Melkoh02/melkoh.dev/tree/master/app-menu) |
| `firestore.rules`, `firebase` | Who may read and write what, and its tests |

## Deploying

By hand, from the release tag on `main`, once CI has passed on the commit being released:

```sh
npm run build
npx firebase-tools@16.0.1 deploy --only hosting,firestore:rules
```

This sends the page and the database rules to the Firebase project in `.firebaserc`. It needs `firebase login`. GitHub Actions only runs the checks.
