import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// TODO: Replace with your actual Firebase project configuration
// You can find this in Firebase Console -> Project Settings -> General -> Your apps
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: "groundx-9fafb.firebaseapp.com",
    projectId: "groundx-9fafb",
    storageBucket: "groundx-9fafb.firebasestorage.app",
    messagingSenderId: "1015348436444",
    appId: "1:1015348436444:web:0" // Placeholder, user needs to check
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
