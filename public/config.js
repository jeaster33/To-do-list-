/* App configuration.
 *
 * Free hosting mode (GitHub Pages + Firebase Firestore):
 *   1. Create a Firebase project at https://console.firebase.google.com
 *   2. Add a Web app, copy the "firebaseConfig" object and paste it below.
 *   3. Enable Firestore (production mode) and set the rules from firestore.rules.
 *
 * Leave `firebase: null` to use the Node server (server.js) instead.
 * The Firebase web config is not a secret; it is safe to commit.
 */
window.APP_CONFIG = {
  firebase: null,
  // Example:
  // firebase: {
  //   apiKey: "AIza...",
  //   authDomain: "your-project.firebaseapp.com",
  //   projectId: "your-project",
  //   storageBucket: "your-project.appspot.com",
  //   messagingSenderId: "1234567890",
  //   appId: "1:1234567890:web:abcdef"
  // },
};
