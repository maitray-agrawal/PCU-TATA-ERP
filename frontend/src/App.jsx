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
    <div className="min-h-screen bg-dark-bg text-slate-100 flex flex-col font-sans selection:bg-brand-500 selection:text-white">

      {/* TOP HEADER CONTROLS */}
      <header className="glass-panel border-b border-dark-border py-4 px-6 sticky top-0 z-50 shadow-glass">
        <div className="max-w-7xl mx-auto flex items-center justify-between">

          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigateTo("/")}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-sky-400 flex items-center justify-center font-bold text-white shadow-md text-lg">
              PCU
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-100 flex items-center gap-2">
                PCU-Tata
                <span className="text-[10px] bg-brand-950/60 border border-brand-500/30 text-brand-400 font-bold px-2 py-0.5 rounded">
                  Student Management System
                </span>
              </h1>
              <p className="text-[10px] text-slate-400">Student Lifecycle & Operational Ingestion Engine</p>
            </div>
          </div>

          {/* NAVIGATION BAR ROUTERS */}
          <nav className="hidden md:flex items-center gap-4 text-xs font-bold text-slate-300">
            <button
              onClick={() => navigateTo("/")}
              className={`px-3 py-2 rounded-lg transition-all ${currentPath === "/"
                ? "bg-slate-800 text-brand-400 border border-dark-border"
                : "hover:text-slate-100"
                }`}
            >
              Portal Search
            </button>

            <button
              onClick={() => navigateTo("/attendance")}
              className={`px-3 py-2 rounded-lg transition-all ${currentPath === "/attendance"
                ? "bg-slate-800 text-sky-400 border border-dark-border"
                : "hover:text-slate-100"
                }`}
            >
              Attendance Console
            </button>

            <button
              onClick={() => navigateTo("/dashboard")}
              className={`px-3 py-2 rounded-lg transition-all ${currentPath === "/dashboard"
                ? "bg-slate-800 text-amber-400 border border-dark-border"
                : "hover:text-slate-100"
                }`}
            >
              Operations Dashboard
            </button>

            <button
              onClick={() => navigateTo("/ingestion")}
              className={`px-3 py-2 rounded-lg transition-all ${currentPath === "/ingestion"
                ? "bg-slate-800 text-rose-400 border border-dark-border"
                : "hover:text-slate-100"
                }`}
            >
              Data Ingestion Gateway
            </button>
          </nav>

          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              API Connected
            </span>
          </div>

        </div>
      </header>

      {/* MAIN ROUTER SWITCH VIEWS */}
      <main className="flex-1 w-full mx-auto p-4 sm:p-6 lg:p-8">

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
                  className="text-xs font-mono tracking-wider uppercase text-slate-400 hover:text-brand-400 transition-colors flex items-center gap-1"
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
      <footer className="border-t border-dark-border/40 py-6 text-center text-xs text-slate-500 mt-12 bg-dark-bg/60">
        <p>© 2026 Enterprise Student Lifecycle ERP System. Decoupled Architecture, Built from Scratch with FastAPI & React.</p>
      </footer>
    </div>
  );
}