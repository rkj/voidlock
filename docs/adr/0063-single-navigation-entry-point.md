# ADR 0063: One Navigation Entry Point With a Screen Stack

## Status

Accepted

## Context

Screen changes were made in several places. The global Escape shortcut and some
Back buttons changed the displayed element without telling the screen object, the
campaign shell or the input dispatcher. The transition table was consulted only
after screen objects had already been swapped, history was consumed before a
transition was checked, and the browser's Back button was treated as a new forward
step. Players could skip a level or reach a screen they could not leave.

## Decision

- `NavigationOrchestrator` is the only component that moves between screens, both
  forward and back. It checks the transition before anything is closed, closes the
  screen being left, loads the data of the screen being entered and then shows it
  with its campaign shell and tab.
- `ScreenManager` holds the stack of screens the player came through. Each level
  records what is needed to show it again: its shell mode and, for the Ready Room,
  the campaign node.
- `BrowserHistorySync` mirrors that stack into the browser history, one entry per
  level, so browser Back, browser Forward and reload agree with in-app Back.
- There is one Back action. It first closes whatever is on top of the screen (a
  dialog, the keyboard help, a side drawer) and otherwise leaves the screen.
- A mission, its debrief and a finished campaign are used up: nothing goes back
  into them. Back in a mission asks to abort it, and Back on the debrief continues.
- An input context can be modal, which stops unhandled keys from reaching the
  contexts below it.

## Consequences

- A new screen needs an entry in the transition table and in the orchestrator, and
  is covered by the transition table test under `tests/renderer/navigation`.
- Stepping down the browser history is asynchronous, so the URL follows an in-app
  Back one event later.
