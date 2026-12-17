import { createContext, useContext, useEffect, useState } from 'react'
import { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db, firebaseReady } from '../services/firebase'
const Context = createContext(null)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!firebaseReady) { setLoading(false); return }
    return onAuthStateChanged(auth, async account => {
      if (!account) { setUser(null); setLoading(false); return }
      try { const snapshot = await getDoc(doc(db, 'users', account.uid)); setUser({ ...account, role: snapshot.exists() ? snapshot.data().role : 'user', displayName: account.displayName || account.email?.split('@')[0] }) }
      catch { setUser({ ...account, role: 'user', displayName: account.displayName || account.email?.split('@')[0] }) }
      setLoading(false)
    })
  }, [])
  const register = async (name, email, password) => {
    if (!firebaseReady) throw new Error('Add your Firebase settings to frontend/.env to enable accounts.')
    const result = await createUserWithEmailAndPassword(auth, email, password)
    await updateProfile(result.user, { displayName: name })
    await setDoc(doc(db, 'users', result.user.uid), { uid: result.user.uid, name, email, role: 'user', createdAt: serverTimestamp() })
  }
  const login = async (email, password) => { if (!firebaseReady) throw new Error('Add your Firebase settings to frontend/.env to enable sign in.'); await signInWithEmailAndPassword(auth, email, password) }
  const logout = () => signOut(auth)
  const resetPassword = email => { if (!firebaseReady) throw new Error('Firebase is not configured yet.'); return sendPasswordResetEmail(auth, email) }
  return <Context.Provider value={{ user, loading, register, login, logout, resetPassword, firebaseReady }}>{children}</Context.Provider>
}
export const useAuth = () => useContext(Context)
