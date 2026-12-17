import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { useAuth } from './context/AuthContext'
import Dashboard from './pages/Dashboard'
import Parking from './pages/Parking'
import Bookings from './pages/Bookings'
import Admin from './pages/Admin'
import Login from './pages/Login'
import EntryVerify from './pages/EntryVerify'
export default function App() {
  const { user } = useAuth()
  return <Routes><Route path="/login" element={user ? <Navigate to="/"/> : <Login/>}/><Route path="/entry/:entryCode" element={<EntryVerify/>}/><Route element={<ProtectedRoute><Layout/></ProtectedRoute>}><Route index element={<Dashboard/>}/><Route path="parking" element={<Parking/>}/><Route path="bookings" element={<Bookings/>}/><Route path="admin" element={<ProtectedRoute admin><Admin/></ProtectedRoute>}/></Route><Route path="*" element={<Navigate to="/"/>}/></Routes>
}
