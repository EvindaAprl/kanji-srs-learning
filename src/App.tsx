/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';
import AdminSeed from './components/AdminSeed';
import Dashboard from './components/Dashboard';
import LandingPage from './components/LandingPage';
import Lessons from './components/Lessons';
import Quiz from './components/Quiz';
import Reviews from './components/Reviews';
import LeechDrill from './components/LeechDrill';
import CurriculumLibrary from './components/CurriculumLibrary';
import MaintenanceBanner from './components/MaintenanceBanner';
import MaintenanceScreen from './components/MaintenanceScreen';
import {
  DEFAULT_MAINTENANCE_CONFIG,
  MaintenanceConfig,
  subscribeMaintenanceConfig
} from './utils/maintenance';

export const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || 'evinda241@gmail.com';

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#090B10] flex items-center justify-center">
      <div className="animate-spin rounded-full h-9 w-9 border-t-2 border-b-2 border-blue-500"></div>
    </div>
  );
}

function ProtectedRoute({
  user,
  authReady,
  children
}: {
  user: User | null;
  authReady: boolean;
  children: ReactNode;
}) {
  if (!authReady) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AdminRoute({
  user,
  authReady,
  children
}: {
  user: User | null;
  authReady: boolean;
  children: ReactNode;
}) {
  if (!authReady) return <AuthLoadingScreen />;
  const isAdmin = Boolean(
    user &&
    user.email &&
    user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  if (!isAdmin) {
    return <Navigate to={user ? '/dashboard' : '/'} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [maintenanceConfig, setMaintenanceConfig] = useState<MaintenanceConfig>(
    DEFAULT_MAINTENANCE_CONFIG
  );
  const wasLockedByMaintenanceRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    return subscribeMaintenanceConfig(config => {
      setMaintenanceConfig(config);
    });
  }, []);

  const isVerifiedAdmin = Boolean(
    user &&
    user.email &&
    user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
    user.emailVerified
  );

  const isPublicMaintenanceLocked =
    authReady && maintenanceConfig.mode === 'active' && !isVerifiedAdmin;

  useEffect(() => {
    if (isPublicMaintenanceLocked) {
      wasLockedByMaintenanceRef.current = true;
    } else if (wasLockedByMaintenanceRef.current && maintenanceConfig.mode !== 'active') {
      wasLockedByMaintenanceRef.current = false;
      window.location.reload();
    }
  }, [isPublicMaintenanceLocked, maintenanceConfig.mode]);

  if (!authReady && maintenanceConfig.mode === 'active') {
    return <AuthLoadingScreen />;
  }

  if (isPublicMaintenanceLocked) {
    return <MaintenanceScreen config={maintenanceConfig} user={user} />;
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#0B0E17] text-white font-sans">
        <MaintenanceBanner config={maintenanceConfig} isAdmin={isVerifiedAdmin} />
        <Routes>
          <Route
            path="/"
            element={<LandingPage user={user} authReady={authReady} />}
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin-seed"
            element={
              <AdminRoute user={user} authReady={authReady}>
                <AdminSeed />
              </AdminRoute>
            }
          />
          <Route
            path="/lessons"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <Lessons />
              </ProtectedRoute>
            }
          />
          <Route
            path="/quiz"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <Quiz />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reviews"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <Reviews />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leech-drill"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <LeechDrill />
              </ProtectedRoute>
            }
          />
          <Route
            path="/curriculum"
            element={
              <ProtectedRoute user={user} authReady={authReady}>
                <CurriculumLibrary />
              </ProtectedRoute>
            }
          />
          {/* Catch-all route redirects back to home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
