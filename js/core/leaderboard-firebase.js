const version = "12.19.0";
const cdn = `https://www.gstatic.com/firebasejs/${version}`;
let connection;

function connect(config) {
  connection ??= (async () => {
    const [appSdk, authSdk, firestore] = await Promise.all([
      import(`${cdn}/firebase-app.js`),
      import(`${cdn}/firebase-auth.js`),
      import(`${cdn}/firebase-firestore.js`),
    ]);
    const name = "lorito-leaderboard";
    const app = appSdk.getApps().find(app => app.name === name) ?? appSdk.initializeApp(config, name);
    const auth = authSdk.getAuth(app);
    await auth.authStateReady();
    const user = auth.currentUser ?? (await authSdk.signInAnonymously(auth)).user;
    return { firestore, db: firestore.getFirestore(app), uid: user.uid };
  })().catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

/** Publica la puntuación del jugador para una semana ISO. */
export async function writeScore(config, weekId, { code, name, weekly }, equipped) {
  const { firestore, db, uid } = await connect(config);
  const ref = firestore.doc(db, "scores", weekId, "players", code);
  await firestore.setDoc(ref, { name: name.slice(0, 20), weekly, equipped, uid, updatedAt: firestore.serverTimestamp() });
}

/** Lee puntuaciones de amigos en lotes de hasta treinta códigos. */
export async function readScores(config, weekId, codes) {
  const { firestore, db } = await connect(config);
  const players = firestore.collection(db, "scores", weekId, "players");
  const unique = [...new Set(codes)];
  const batches = [];
  for (let start = 0; start < unique.length; start += 30) {
    const query = firestore.query(players, firestore.where(firestore.documentId(), "in", unique.slice(start, start + 30)));
    batches.push(firestore.getDocs(query));
  }
  const snapshots = await Promise.all(batches);
  return new Map(snapshots.flatMap(snapshot => snapshot.docs.map(doc => [doc.id, doc.data()])));
}
