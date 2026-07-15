# src/engine/tests

Test-support utilities imported by the suites under `tests/` (kept here so
they can use engine internals without export churn). Not test files
themselves — actual tests live in `tests/`, never co-located with source.

## Files

- `utils/MockFactory.ts`: Builders for mock `GameState` and friends.
- `utils/GraphUtils.ts`: Graph/walkability helpers for map assertions.
