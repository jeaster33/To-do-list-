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
  firebase: {
    apiKey: "AIzaSyBmn2BHJUJ5_zPKnf7AkemNkK9WzRb14U4",
    authDomain: "to-do-list-uzma.firebaseapp.com",
    projectId: "to-do-list-uzma",
    storageBucket: "to-do-list-uzma.firebasestorage.app",
    messagingSenderId: "1010152598940",
    appId: "1:1010152598940:web:885d0f347afd3972f2ac59",
    measurementId: "G-12BDGBZT6R"
  }
};
