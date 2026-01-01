const admin = require('firebase-admin');

// -----------------------------------------------------------------------
// CRITICAL: You must place your 'serviceAccountKey.json' in this folder!
// Download it from: Firebase Console > Project Settings > Service Accounts
// -----------------------------------------------------------------------
try {
    const serviceAccount = require('./serviceAccountKey.json');

    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });

    console.log("Firebase Admin Initialized Successfully");
} catch (error) {
    console.error("ERROR: Could not load 'serviceAccountKey.json'.");
    console.error("Please ensure you have downloaded the private key from Firebase Console and placed it in the server directory.");
    process.exit(1);
}

const db = admin.firestore();

module.exports = { db };
