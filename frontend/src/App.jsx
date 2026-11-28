import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import Login from "./pages/Login"
import Profile from "./pages/Profile"
import EditProfile from "./pages/EditProfile"
import AdminScanner from "./pages/AdminScanner"
import EventsDashboard from "./pages/EventsDashboard"
import ClaimInvitation from "./pages/ClaimInvitation"
import ProtectedRoute from "./components/ProtectedRoute"
import { AuthProvider } from "./context/AuthContext"


function App() {

  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/register" element={<Navigate to="/" replace />} />
          <Route path="/events" element={<ProtectedRoute><EventsDashboard /></ProtectedRoute>} />
          <Route path="/claim" element={<ProtectedRoute><ClaimInvitation /></ProtectedRoute>} />

          <Route path="/profile" element={
            <ProtectedRoute><Profile /></ProtectedRoute>} />

          <Route path="/edit-profile" element={
            <ProtectedRoute><EditProfile /></ProtectedRoute>} />

          <Route path="/scanner" element={
            <ProtectedRoute><AdminScanner /></ProtectedRoute>} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
