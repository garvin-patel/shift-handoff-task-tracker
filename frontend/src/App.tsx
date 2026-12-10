import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, RequireAuth } from "./auth";
import Layout from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import Handoff from "./pages/Handoff";
import HandoffReport from "./pages/HandoffReport";
import Insights from "./pages/Insights";
import ForgotPassword from "./pages/ForgotPassword";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Routines from "./pages/Routines";
import Signup from "./pages/Signup";
import TaskDetail from "./pages/TaskDetail";
import Tasks from "./pages/Tasks";
import Team from "./pages/Team";

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/handoffs/:id/report" element={<RequireAuth><HandoffReport /></RequireAuth>} />
            <Route element={<RequireAuth><Layout /></RequireAuth>}>
              <Route path="/" element={<Tasks />} />
              <Route path="/tasks/:id" element={<TaskDetail />} />
              <Route path="/handoff" element={<Handoff />} />
              <Route path="/routines" element={<Routines />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/team" element={<Team />} />
            </Route>
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
