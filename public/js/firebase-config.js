const firebaseConfig = {
    apiKey: "AIzaSyDVAbgSU32nq4Uvi63pKPCc5JtuGuiCcrM",
    authDomain: "sistema-opticas-digital-core.firebaseapp.com",
    projectId: "sistema-opticas-digital-core",
    storageBucket: "sistema-opticas-digital-core.firebasestorage.app",
    messagingSenderId: "171094390505",
    appId: "1:171094390505:web:145eced018ab9e36be2278",
    measurementId: "G-DJ9WB6P02D"
};
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
const storage = firebase.storage();