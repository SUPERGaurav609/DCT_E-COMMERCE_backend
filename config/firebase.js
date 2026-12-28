const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getMessaging: getFirebaseMessaging } = require('firebase-admin/messaging');

let initialized = false;

/**
 * Initializes Firebase Admin SDK once and returns the Messaging instance (or null if unconfigured).
 */
function getMessaging() {
  if (!initialized) {
    initialized = true;
    const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim().replace(/^["']|["']$/g, '');
    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim().replace(/^["']|["']$/g, '');
    const privateKey = process.env.FIREBASE_PRIVATE_KEY
      ? process.env.FIREBASE_PRIVATE_KEY.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n')
      : '';

    if (!projectId || !clientEmail || !privateKey) {
      console.warn('Firebase credentials missing in backend/.env; FCM push disabled.');
      return null;
    }

    try {
      if (getApps().length === 0) {
        initializeApp({
          credential: cert({
            projectId,
            clientEmail,
            privateKey,
          }),
        });
      }
      console.log(`Firebase Admin initialized for project: ${projectId}`);
    } catch (error) {
      console.error(`Firebase initialization error: ${error.message}`);
      return null;
    }
  }

  return getApps().length > 0 ? getFirebaseMessaging() : null;
}

module.exports = {
  getMessaging,
};
