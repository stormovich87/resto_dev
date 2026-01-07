import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { DevModeProvider } from './contexts/DevModeContext';
import SuperAdminLogin from './pages/SuperAdminLogin';
import PartnersList from './pages/PartnersList';
import PartnerForm from './pages/PartnerForm';
import PartnerLogin from './pages/PartnerLogin';
import PartnerDashboard from './pages/partner/PartnerDashboard';
import Accesses from './pages/Accesses';
import CourierCabinet from './pages/CourierCabinet';

function App() {
  return (
    <AuthProvider>
      <DevModeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<SuperAdminLogin />} />
            <Route path="/super-admin/partners" element={<PartnersList />} />
            <Route path="/super-admin/accesses" element={<Accesses />} />
            <Route path="/admin/partners/create" element={<PartnerForm />} />
            <Route path="/admin/partners/edit/:id" element={<PartnerForm />} />

            <Route path="/courier/:slug" element={<CourierCabinet />} />
            <Route path="/courier-cabinet/:token" element={<CourierCabinet />} />

            <Route path="/:partnerPrefix/login" element={<PartnerLogin />} />
            <Route path="/:partnerPrefix/admin">
              <Route index element={<PartnerDashboard />} />
              <Route path=":cabinetSlug" element={<CourierCabinet />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </DevModeProvider>
    </AuthProvider>
  );
}

export default App;
