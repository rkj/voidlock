import type { FirebaseApp } from "firebase/app";
import { initializeApp } from "firebase/app";
import type { Firestore } from "firebase/firestore";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import type { Auth } from "firebase/auth";
import { getAuth } from "firebase/auth";
import { Logger } from "@src/shared/Logger";
import { firebaseConfig, isFirebaseConfigured } from "./firebaseConfig";

/**
 * Firebase SDK bootstrap. NEVER import this module statically from app code:
 * it must only be reached via `await import("./firebase")` behind an
 * `isFirebaseConfigured` check so the SDK stays out of the main bundle
 * (voidlock-aiu1o). Use `./firebaseConfig` for the configured check.
 */

let app: FirebaseApp | undefined;
let db: Firestore | undefined;
let auth: Auth | undefined;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);

    // Initialize Firestore with modern persistent cache (v12 API)
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch (error) {
    Logger.error("Firebase initialization failed:", error);
  }
}

export { db, auth, isFirebaseConfigured };
