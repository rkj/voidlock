# src/services

This directory contains external service integrations.

## Files

- `firebase.ts`: Initializes the Firebase app, Firestore database, and Authentication. It uses environment variables for configuration and enables IndexedDB persistence for offline support. **Firebase is optional** and will be disabled if environment variables are missing (checked via `isFirebaseConfigured`).
- `CloudSyncService.ts`: Provides methods for saving, loading, and listing campaigns in Firebase Firestore. Handles anonymous authentication and optional OAuth (Google, GitHub) for account linking and cross-device sync. Integrates with Zod schemas for data validation. **Respects user preference for cloud sync and Firebase availability.** The current preference governs every operation, and `initialize()` never rejects.
- `SaveManager.ts`: Orchestrates game saves by wrapping `LocalStorageProvider` and `CloudSyncService`. Implements a local-first, async-cloud strategy to ensure responsiveness while providing cloud backups. Features version-based conflict resolution to handle data synchronization across sessions; a newer local save is never replaced by an older cloud copy. Removing the campaign also deletes the cloud copy, retrying later if needed. Exposes `CloudSyncService` for authentication management.

## Environment Variables

The following variables must be defined in the environment (e.g., via `.env` file):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
