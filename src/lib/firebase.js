import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth'
import firebaseConfig from '../../firebase-applet-config.json'

export const firebaseApp = initializeApp(firebaseConfig)
export const auth = getAuth(firebaseApp)
export const googleAuthProvider = new GoogleAuthProvider()

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleAuthProvider)
  const token = await result.user.getIdToken()
  return { user: result.user, token }
}

export async function signOutFirebase() {
  await signOut(auth)
}
