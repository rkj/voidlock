# Voidlock Development Process (AI-Assisted)

This document describes the workflow for developing Voidlock using Gemini CLI's native subagents.

## Agent Roles

The project uses three primary specialized subagents:

1.  **Product Manager (`@pm`)**: 
    - **Purpose**: Planning, requirements analysis, documentation (ADRs/Specs), and task creation using Beads (`br`).
    - **Usage**: Use for any new feature request or complex bug.
    - **Interaction**: You can chat directly with it: `gemini -p "@pm I want to add a fog of war system"`.
2.  **Manager / Quality Gatekeeper (`@manager`)**:
    - **Purpose**: Oversight of the implementation process. It claims tasks, delegates them to the Executor, and performs rigorous verification (visual audits, test checks) before committing.
    - **Usage**: Used in the autonomous loop or for verifying manual work.
    - **Interaction**: `gemini -p "@manager Verify task voidlock-123"`.
3.  **Executor (`@executor`)**:
    - **Purpose**: Technical implementation. Writes code, adds tests, and verifies the fix.
    - **Usage**: Typically invoked by the Manager, but can be used directly for surgical tasks.
    - **Interaction**: `gemini -p "@executor Implement task voidlock-123"`.

## Development Workflow

### 1. Planning (User ↔ @pm)
When you have a new idea or a bug report, start by talking to the PM.
```bash
gemini -p "@pm [Your Request]"
```
The PM will research the codebase, update specifications (`docs/spec/`), create Architectural Decision Records (`docs/adr/`) if necessary, and finally create atomic tasks in Beads (`br`).

### 2. Implementation (Autonomous Loop)
Once tasks are created, you can run the autonomous manager loop to work through them:
```bash
./scripts/manager.sh
```
This script runs a loop that:
1.  Invokes `@manager`.
2.  The Manager picks a `ready` task.
3.  The Manager delegates to `@executor`.
4.  The Executor implements and tests.
5.  The Manager verifies the output using Chrome DevTools and screenshots.
6.  The Manager commits using `jj` and closes the task.

### 3. Manual Intervention
You can always manually claim and work on tasks using `br` and `jj`. See [AGENTS.md](AGENTS.md) for a full command reference.

## Key Tools & Frameworks
- **Issue Tracking**: Beads (`br`)
- **Version Control**: Jujutsu (`jj`)
- **Testing**: Vitest (Unit/Integration), Puppeteer (E2E)
- **Architecture**: See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/adr/](docs/adr/).
- **Detailed Dev Guide**: See [docs/dev_guide.md](docs/dev_guide.md).
