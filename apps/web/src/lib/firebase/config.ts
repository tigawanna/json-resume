export type FirebaseConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
};

/** Public Firebase web config. Not an Admin credential. */
export const firebaseConfig = {
  apiKey: "AIzaSyAZLxAZ7IOMmu6FC66-KaQICaelWikyoL4",
  authDomain: "mkulima-mdogo-92c1b.firebaseapp.com",
  projectId: "mkulima-mdogo-92c1b",
  storageBucket: "mkulima-mdogo-92c1b.firebasestorage.app",
  messagingSenderId: "557596250865",
  appId: "1:557596250865:web:8a30ba9fcd575a4feb0f50",
  measurementId: "G-7GRVCSTD23",
} satisfies FirebaseConfig;
