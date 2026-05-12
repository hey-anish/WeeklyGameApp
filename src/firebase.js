import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyClSPRCDhanRjhpLoOivzSuNce3_9zPMQI",
  authDomain: "pgtracker-a3a5d.firebaseapp.com",
  projectId: "pgtracker-a3a5d",
  storageBucket: "pgtracker-a3a5d.firebasestorage.app",
  messagingSenderId: "779263122619",
  appId: "1:779263122619:web:66c9b1cedfa6c21c86dd9e"
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);