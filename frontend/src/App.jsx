import React, { useState, useEffect } from "react";
import UploadDashboard from "./components/UploadDashboard";
import SearchEngine from "./components/SearchEngine";
import ProfileFlashcard from "./components/ProfileFlashcard";
import AttendancePage from "./components/AttendancePage";
import Dashboard from "./components/Dashboard";

export default function App() {
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  // Pure history listener routing state machine
  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener("popstate", handleLocationChange);
    return () => window.removeEventListener("popstate", handleLocationChange);
  }, []);

  const navigateTo = (path) => {
    window.history.pushState({}, "", path);
    setCurrentPath(path);
  };

  const handleUploadSuccess = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleStudentSelect = (student) => {
    setSelectedStudent(student);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex font-sans selection:bg-blue-600 selection:text-white">

      {/* DEEP NAVY LEFT NAVIGATION SIDEBAR SHELL */}
      <aside className="w-64 fixed inset-y-0 left-0 bg-[#0B132B] text-slate-300 border-r border-slate-800 flex flex-col z-40">
        
        {/* SIDEBAR CORPORATE HEADER */}
        <div className="p-6 border-b border-slate-800 flex items-center gap-3 cursor-pointer" onClick={() => navigateTo("/")}>
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-sky-400 flex items-center justify-center font-bold text-white shadow-md text-lg">
            PCU
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">
              PCU ERP
            </h1>
            <p className="text-[10px] text-slate-400">Student Portal</p>
          </div>
        </div>

        {/* SIDEBAR NAVIGATION BUTTON LIST */}
        <nav className="flex-1 p-4 space-y-2 text-xs font-bold">
          <button
            onClick={() => navigateTo("/")}
            className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-lg transition-all ${
              currentPath === "/"
                ? "bg-blue-600 text-white font-semibold shadow-md"
                : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
            }`}
          >
            <span className="text-sm">🔍</span> Dashboard Finder
          </button>

          <button
            onClick={() => navigateTo("/attendance")}
            className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-lg transition-all ${
              currentPath === "/attendance"
                ? "bg-blue-600 text-white font-semibold shadow-md"
                : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
            }`}
          >
            <span className="text-sm">📅</span> Attendance Console
          </button>

          <button
            onClick={() => navigateTo("/dashboard")}
            className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-lg transition-all ${
              currentPath === "/dashboard"
                ? "bg-blue-600 text-white font-semibold shadow-md"
                : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
            }`}
          >
            <span className="text-sm">📊</span> Operations Analytics
          </button>

          <button
            onClick={() => navigateTo("/ingestion")}
            className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-lg transition-all ${
              currentPath === "/ingestion"
                ? "bg-blue-600 text-white font-semibold shadow-md"
                : "text-slate-400 hover:bg-slate-800/50 hover:text-white"
            }`}
          >
            <span className="text-sm">📥</span> Data Ingestion Gateway
          </button>
        </nav>

        {/* SIDEBAR FOOTER METRICS */}
        <div className="p-6 border-t border-slate-800 text-[10px] text-slate-500 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            API Connected
          </div>
        </div>
      </aside>

      {/* MAIN RIGHT CONTAINER CANVAS */}
      <div className="flex-1 flex flex-col pl-64 min-h-screen bg-[#F8FAFC]">
        
        {/* HEADER CONTROLS */}
        <header className="bg-white border-b border-slate-200 py-5 px-8 sticky top-0 z-30 shadow-sm flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-800 flex items-center gap-2">
              Student Management Portal
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Search, attendance and analytics dashboard</p>
          </div>
        </header>

        {/* MAIN ROUTER SWITCH VIEWS */}
        <main className="flex-1 w-full p-6 sm:p-8">

          {currentPath === "/attendance" ? (
            /* ISOLATED ATTENDANCE MANAGEMENT ARCHITECTURE VIEW */
            <AttendancePage />
          ) : currentPath === "/dashboard" ? (
            /* DYNAMIC OPERATIONS DASHBOARD VIEW */
            <Dashboard />
          ) : currentPath === "/ingestion" ? (
            /* DATA INGESTION GATEWAY ROUTE */
            <UploadDashboard onUploadSuccess={handleUploadSuccess} />
          ) : (
            /* HOMEPAGE VIEW: DYNAMIC FLEXIBLE WORKSPACE MIGRATION CORE */
            <div className="w-full relative min-h-[70vh]">
              
              {/* Inline link to clear system routing back to baseline finder status */}
              {selectedStudent && (
                <div className={`mb-4 transition-all duration-300 ${selectedStudent ? "pr-96" : ""}`}>
                  <button
                    onClick={() => setSelectedStudent(null)}
                    className="text-xs font-mono tracking-wider uppercase text-slate-500 hover:text-blue-600 transition-colors flex items-center gap-1"
                  >
                    ← Back to Main Ingestion Gateway
                  </button>
                </div>
              )}

              {/* Render Finder Panel (Will float right automatically via its internal hook if selectedStudent exists) */}
              <SearchEngine
                onStudentSelect={handleStudentSelect}
                selectedStudent={selectedStudent}
                refreshTrigger={refreshTrigger}
              />

              {/* PROFILE DISPLAY WRAPPER: Shrinks structural margin bounds cleanly to leave room for the right-hand panel */}
              {selectedStudent && (
                <div className="transition-all duration-300 pr-96 mt-4 animate-fade-in">
                  <ProfileFlashcard
                    student={selectedStudent}
                    onNavigateToAttendance={() => navigateTo("/attendance")}
                  />
                </div>
              )}

            </div>
          )}

        </main>

        {/* FOOTER */}
        <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500 bg-white">
          <p>© 2026 Enterprise Student Lifecycle ERP System. Decoupled Architecture, Built from Scratch with FastAPI & React.</p>
        </footer>
      </div>
    </div>
  );
}